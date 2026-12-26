"use client";

import { useMutation, useQuery } from "@spacefast/zero/client";
import { Badge, Button, Card, Checkbox, Input, Select } from "@spacefast/zero/kit";
import { useEffect, useState } from "preact/hooks";
import { useWorkoutActions } from "../client/index";
import {
  DAYS,
  TEMPLATES,
  cleanName,
  todayISO,
  workoutDayForDate,
  type DayName,
  type ExerciseInput,
  type SetRow,
  type Workout,
  type WorkoutSettings,
} from "../shared/workout";

type Row = { name: string; enabled: boolean; alt: boolean; sets: { weight: string; reps: string }[] };

// Start from the last logged session for this day, falling back to the spreadsheet template.
function buildRows(day: DayName, workouts: Workout[], sets: SetRow[]): Row[] {
  const last = [...workouts]
    .filter((w) => w.day === day)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))[0];
  const lastSets = last ? sets.filter((s) => s.workoutId === last.id) : [];
  const rows: Row[] = TEMPLATES[day].map((t) => {
    const prev = lastSets
      .filter((s) => s.exercise === t.name)
      .sort((a, b) => Number(a.setNo) - Number(b.setNo));
    return {
      name: t.name,
      alt: !!t.alt,
      enabled: last ? prev.length > 0 : !t.alt,
      sets: prev.length
        ? prev.map((s) => ({ weight: s.weight, reps: s.reps }))
        : t.reps.map((r) => ({ weight: String(t.weight), reps: String(r) })),
    };
  });
  const known = new Set(rows.map((r) => r.name));
  for (const name of new Set(lastSets.map((s) => s.exercise))) {
    if (known.has(name)) continue;
    const prev = lastSets
      .filter((s) => s.exercise === name)
      .sort((a, b) => Number(a.setNo) - Number(b.setNo));
    rows.push({ name, alt: false, enabled: true, sets: prev.map((s) => ({ weight: s.weight, reps: s.reps })) });
  }
  return rows;
}

export default function LogPage() {
  const { setSaveAction } = useWorkoutActions();
  const workouts = useQuery<Workout[]>("workouts");
  const sets = useQuery<SetRow[]>("sets");
  const logWorkout = useMutation<[string, string, string, ExerciseInput[]], void>("logWorkout");
  const [day, setDay] = useState<DayName>("Push");
  const [date, setDate] = useState(todayISO());
  const [rows, setRows] = useState<Row[]>([]);
  const [newName, setNewName] = useState("");
  const [newExerciseAlt, setNewExerciseAlt] = useState(false);
  const [saved, setSaved] = useState(false);
  const loaded = workouts !== undefined && sets !== undefined;

  // Rebuild only on day change or first load, so live updates don't clobber edits.
  useEffect(() => {
    if (loaded) setRows(buildRows(day, workouts!, sets!));
  }, [day, loaded]);

  const settings = useQuery<WorkoutSettings>("settings");
  useEffect(() => {
    if (!settings) return;
    const configuredDay = workoutDayForDate(date, settings);
    if (configuredDay) setDay(configuredDay);
  }, [date, settings]);

  const update = (i: number, fn: (r: Row) => Row) =>
    setRows((all) => all.map((r, idx) => (idx === i ? fn(r) : r)));

  async function save() {
    const exercises = rows
      .filter((r) => r.enabled)
      .map((r) => ({
        name: r.name,
        sets: r.sets.map((s) => ({ weight: Number(s.weight) || 0, reps: Number(s.reps) || 0 })),
      }));
    if (!exercises.some((e) => e.sets.some((s) => s.reps > 0))) return;
    await logWorkout(day, date, "", exercises);
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  }

  useEffect(() => {
    setSaveAction({ onSave: () => void save(), disabled: !loaded });
    return () => setSaveAction(null);
  }, [date, day, loaded, rows, setSaveAction]);

  function addCustom() {
    const name = cleanName(newName);
    if (!name) return;
    setRows((all) => [...all, { name, alt: newExerciseAlt, enabled: true, sets: [{ weight: "0", reps: "10" }] }]);
    setNewName("");
    setNewExerciseAlt(false);
  }

  const setField = (i: number, j: number, field: "weight" | "reps", v: string) =>
    update(i, (x) => ({ ...x, sets: x.sets.map((y, k) => (k === j ? { ...y, [field]: v } : y)) }));

  return (
    <Card>
      <div class="grid grid-cols-5 gap-2">
        <Select
          class="col-span-2"
          aria-label="Day"
          value={day}
          onChange={(e: Event) => setDay((e.currentTarget as HTMLSelectElement).value as DayName)}
        >
          {DAYS.map((d) => (
            <option key={d} value={d}>{d}</option>
          ))}
        </Select>
        <Input
          class="col-span-3"
          type="date"
          aria-label="Date"
          value={date}
          onInput={(e: Event) => setDate((e.currentTarget as HTMLInputElement).value)}
        />
      </div>
      <div class="mt-4 flex flex-col gap-3">
        {rows.map((r, i) => (
          <div key={r.name} class="rounded-lg border border-line p-3">
            <label class="flex min-h-11 items-center gap-3 text-base font-medium text-ink">
              <input
                class="size-5"
                type="checkbox"
                checked={r.enabled}
                onChange={() => update(i, (x) => ({ ...x, enabled: !x.enabled }))}
              />
              {r.name}
              {r.alt ? <Badge tone="neutral">alt</Badge> : null}
            </label>
            {r.enabled ? (
              <div class="mt-2 flex flex-col gap-2">
                {r.sets.map((s, j) => (
                  <div key={j} class="flex items-center gap-1.5">
                    <div class="min-w-0 flex-1">
                      <Input
                        type="number"
                        step="0.5"
                        inputMode="decimal"
                        aria-label="Weight"
                        value={s.weight}
                        onFocus={(e: Event) => (e.currentTarget as HTMLInputElement).select()}
                        onInput={(e: Event) => setField(i, j, "weight", (e.currentTarget as HTMLInputElement).value)}
                      />
                    </div>
                    <span class="shrink-0 text-xs text-ink-muted">kg ×</span>
                    <div class="min-w-0 flex-1">
                      <Input
                        type="number"
                        inputMode="numeric"
                        aria-label="Reps"
                        value={s.reps}
                        onFocus={(e: Event) => (e.currentTarget as HTMLInputElement).select()}
                        onInput={(e: Event) => setField(i, j, "reps", (e.currentTarget as HTMLInputElement).value)}
                      />
                    </div>
                    <span class="shrink-0 text-xs text-ink-muted">reps</span>
                    <Button
                      variant="danger"
                      size="icon"
                      icon="x"
                      class="size-4 bg-danger/80 p-0 text-white hover:bg-danger/90"
                      style={{ width: "1rem", height: "1rem" }}
                      aria-label="Remove set"
                      onClick={() => update(i, (x) => ({ ...x, sets: x.sets.filter((_, k) => k !== j) }))}
                    />
                  </div>
                ))}
              </div>
            ) : null}
            <div class="mt-2 flex items-center justify-between gap-2 border-t border-line pt-2">
              {r.enabled ? (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() =>
                    update(i, (x) => {
                      const last = x.sets[x.sets.length - 1] ?? { weight: "0", reps: "10" };
                      return { ...x, sets: [...x.sets, { ...last }] };
                    })
                  }
                >
                  + Add set
                </Button>
              ) : <span />}
              <div class="flex gap-2">
                <Button
                  variant="danger"
                  size="icon"
                  icon="check"
                  class="size-8 bg-success text-white hover:bg-success/90"
                  aria-label="Save workout"
                  onClick={() => void save()}
                />
                <Button
                  variant="danger"
                  size="icon"
                  icon="x"
                  class="size-8"
                  aria-label={`Remove ${r.name}`}
                  onClick={() => setRows((all) => all.filter((_, idx) => idx !== i))}
                />
              </div>
            </div>
          </div>
        ))}
      </div>

      <div class="mt-4 flex flex-col gap-2">
        <div class="flex gap-2">
          <Input
            class="min-w-0 flex-1"
            placeholder="Add another exercise"
            aria-label="New exercise"
            value={newName}
            onInput={(e: Event) => setNewName((e.currentTarget as HTMLInputElement).value)}
          />
          <Button variant="secondary" onClick={addCustom}>Add</Button>
        </div>
        <Checkbox
          label="Alt option"
          checked={newExerciseAlt}
          onChange={() => setNewExerciseAlt((value) => !value)}
        />
      </div>

      {saved ? <div class="mt-4"><Badge tone="success">Saved</Badge></div> : null}
    </Card>
  );
}
