import { capsule, endpoint, mutation, query, string, table, text } from "@spacefast/zero/server";

import { cleanName, WEEKDAYS, type ExerciseInput, type Weekday } from "../shared/workout";

const num = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n < 10000 ? n : null;
};

const isWeekday = (value: string): value is Weekday => WEEKDAYS.includes(value as Weekday);

export default capsule({
  name: "Workout Tracker",
  schema: {
    workouts: table({
      day: string(),
      date: string(),
      notes: string().default(""),
      ownerId: string(),
    }).index("by_owner", ["ownerId"]).index("by_owner_date", ["ownerId", "date"]),
    sets: table({
      workoutId: string(),
      exercise: string(),
      setNo: string(),
      weight: string(),
      reps: string(),
      date: string(),
      ownerId: string(),
    }).index("by_owner", ["ownerId"]),
    settings: table({
      pushDay: string(),
      pullDay: string(),
      legsDay: string(),
      ownerId: string(),
    }).index("by_owner", ["ownerId"]),
  },
  queries: {
    workouts: query(async (ctx) =>
      ctx.db.workouts
        .withIndex("by_owner", (range) => range.eq("ownerId", ctx.auth.userId))
        .order("desc")
        .collect()
    ),
    sets: query(async (ctx) =>
      ctx.db.sets
        .withIndex("by_owner", (range) => range.eq("ownerId", ctx.auth.userId))
        .collect()
    ),
    settings: query(async (ctx) => {
      const rows = await ctx.db.settings
        .withIndex("by_owner", (range) => range.eq("ownerId", ctx.auth.userId))
        .take(1);
      return rows[0] ?? { pushDay: "Monday", pullDay: "Wednesday", legsDay: "Friday" };
    }),
  },
  mutations: {
    logWorkout: mutation(
      async (ctx, day: string, date: string, notes: string, exercises: ExerciseInput[]) => {
        const ownerId = ctx.auth.userId;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Enter a valid workout date.");
        const existing = await ctx.db.workouts
          .withIndex("by_owner_date", (range) => range.eq("ownerId", ownerId).eq("date", date))
          .collect();
        const rows: { exercise: string; setNo: string; weight: string; reps: string }[] = [];
        for (const ex of exercises ?? []) {
          const exercise = cleanName(String(ex.name ?? ""));
          if (!exercise) throw new Error("Each exercise needs a name.");
          (ex.sets ?? []).forEach((s, i) => {
            const weight = num(s.weight);
            const reps = num(s.reps);
            if (weight === null || reps === null || !Number.isInteger(reps) || reps <= 0) {
              throw new Error("Weights must be non-negative numbers and reps must be whole numbers greater than zero.");
            }
            rows.push({ exercise, setNo: String(i + 1), weight: String(weight), reps: String(reps) });
          });
        }
        if (rows.length === 0) throw new Error("Add at least one set before saving.");
        const existingWorkout = existing[0];
        const workout = existingWorkout
          ? await ctx.db.workouts.update(existingWorkout.id, {
              day: cleanName(day),
              date,
              notes: String(notes ?? "").slice(0, 500),
              ownerId,
            })
          : await ctx.db.workouts.insert({
              day: cleanName(day),
              date,
              notes: String(notes ?? "").slice(0, 500),
              ownerId,
            });
        if (!workout) return;
        if (existingWorkout) {
          const existingSets = await ctx.db.sets
            .withIndex("by_owner", (range) => range.eq("ownerId", ownerId))
            .collect();
          for (const set of existingSets) {
            if (existing.some((candidate) => candidate.id === set.workoutId)) await ctx.db.sets.delete(set.id);
          }
          for (const duplicate of existing.slice(1)) await ctx.db.workouts.delete(duplicate.id);
        }
        for (const r of rows) {
          await ctx.db.sets.insert({ ...r, workoutId: workout.id, date, ownerId });
        }
      }
    ),
    saveSettings: mutation(async (ctx, pushDay: string, pullDay: string, legsDay: string) => {
      if (!isWeekday(pushDay) || !isWeekday(pullDay) || !isWeekday(legsDay)) return;
      const ownerId = ctx.auth.userId;
      const existing = await ctx.db.settings
        .withIndex("by_owner", (range) => range.eq("ownerId", ownerId))
        .take(1);
      const values = { pushDay, pullDay, legsDay, ownerId };
      if (existing[0]) {
        await ctx.db.settings.update(existing[0].id, values);
      } else {
        await ctx.db.settings.insert(values);
      }
    }),
    deleteWorkout: mutation(async (ctx, id: string) => {
      // Re-check ownership before deleting user-owned rows.
      const workout = await ctx.db.workouts.get(id);
      if (!workout || workout.ownerId !== ctx.auth.userId) return;
      const all = await ctx.db.sets
        .withIndex("by_owner", (range) => range.eq("ownerId", ctx.auth.userId))
        .collect();
      for (const s of all) {
        if (s.workoutId === id) await ctx.db.sets.delete(s.id);
      }
      await ctx.db.workouts.delete(id);
    }),
  },
  endpoints: {
    status: endpoint({ method: "GET", path: "/api/status" }, () => text("ok")),
  },
});
