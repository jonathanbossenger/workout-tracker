"use client";

import { useMutation, useQuery } from "@spacefast/zero/client";
import { Badge, Button, Card, Checkbox, Input, Tabs } from "@spacefast/zero/kit";
import { useEffect, useState } from "preact/hooks";
import {
  DAYS,
  TEMPLATES,
  cleanName,
  type WorkoutExerciseSetting,
  todayISO,
  workoutDayForDate,
  type DayName,
  type ExerciseInput,
  type SetRow,
  type Workout,
  type WorkoutSettings,
} from "../shared/workout";

type Row = { name: string; enabled: boolean; alt: boolean; sets: { weight: string; reps: string }[] };
type Field = "weight" | "reps";
type FieldErrors = Record<string, string>;
type Draft = {
  rows: Row[];
  newName: string;
  newExerciseAlt: boolean;
};

const draftStorageKey = (day: DayName, date: string, settings?: WorkoutSettings) => {
  const exerciseSettings = settings?.[
    day === "Push" ? "pushExercises" : day === "Pull" ? "pullExercises" : "legsExercises"
  ];
  const configuration = JSON.stringify(exerciseSettings ?? []);
  return `workout-tracker:draft:${day}:${date}:${configuration}`;
};
const restoredExerciseKey = (day: DayName, date: string) =>
  `workout-tracker:restored:incline-dumbbell-press:${day}:${date}`;

function readDraft(key: string): Draft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const draft = JSON.parse(raw) as Draft;
    if (
      !Array.isArray(draft.rows) ||
      !draft.rows.every((row) =>
        row &&
        typeof row.name === "string" &&
        typeof row.enabled === "boolean" &&
        typeof row.alt === "boolean" &&
        Array.isArray(row.sets) &&
        row.sets.every((set) => set && typeof set.weight === "string" && typeof set.reps === "string")
      )
    ) {
      return null;
    }
    return draft;
  } catch {
    return null;
  }
}

function fieldKey(rowIndex: number, setIndex: number, field: Field): string {
  return `${rowIndex}-${setIndex}-${field}`;
}

function fieldError(field: Field, value: string): string | null {
  if (!value.trim()) return field === "weight" ? "Enter a weight." : "Enter the number of reps.";
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || number >= 10000) {
    return field === "weight" ? "Enter a weight from 0 to 9,999.5 kg." : "Enter reps from 1 to 9,999.";
  }
  if (field === "reps" && (!Number.isInteger(number) || number === 0)) {
    return "Enter a whole number of reps greater than zero.";
  }
  return null;
}

function ensureTwoSets(sets: Row["sets"], fallbackWeight = "0"): Row["sets"] {
  const next = sets.map((set) => ({ ...set }));
  while (next.length < 2) {
    next.push({ ...(next[next.length - 1] ?? { weight: fallbackWeight, reps: "10" }) });
  }
  return next;
}

function restoreInclineDumbbellPress(rows: Row[], day: DayName): Row[] {
  const name = "Incline Dumbbell Press";
  if (day !== "Push" || rows.some((row) => row.name === name)) return rows;
  const template = TEMPLATES[day].find((exercise) => exercise.name === name);
  if (!template) return rows;
  const row: Row = {
    name: template.name,
    alt: !!template.alt,
    enabled: true,
    sets: ensureTwoSets(template.reps.map((reps) => ({ weight: String(template.weight), reps: String(reps) })), String(template.weight)),
  };
  const insertAt = TEMPLATES[day].findIndex((exercise) => exercise.name === name);
  return [...rows.slice(0, insertAt), row, ...rows.slice(insertAt)];
}

// Start from the last logged session for this day, falling back to the spreadsheet template.
function buildRows(day: DayName, workouts: Workout[], sets: SetRow[], settings?: WorkoutSettings): Row[] {
  const last = [...workouts]
    .filter((w) => w.day === day)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))[0];
  const lastSets = last ? sets.filter((s) => s.workoutId === last.id) : [];
  const configured = settings?.[day === "Push" ? "pushExercises" : day === "Pull" ? "pullExercises" : "legsExercises"];
  const configuredByName = new Map((configured ?? []).map((item: WorkoutExerciseSetting) => [item.name, item]));
  const templates = [...TEMPLATES[day]].sort((a, b) => {
    const aIndex = configured?.findIndex((item) => item.name === a.name) ?? -1;
    const bIndex = configured?.findIndex((item) => item.name === b.name) ?? -1;
    return (aIndex < 0 ? 999 : aIndex) - (bIndex < 0 ? 999 : bIndex);
  });
  const rows: Row[] = templates.map((t) => {
    const prev = lastSets
      .filter((s) => s.exercise === t.name)
      .sort((a, b) => Number(a.setNo) - Number(b.setNo));
    const initialSets = prev.length
      ? prev.map((s) => ({ weight: s.weight, reps: s.reps }))
      : t.reps.map((r) => ({ weight: String(t.weight), reps: String(r) }));
    const preference = configuredByName.get(t.name);
    return {
      name: t.name,
      alt: preference ? !preference.enabled : !!t.alt,
      enabled: preference ? preference.enabled : last ? prev.length > 0 : !t.alt,
      sets: ensureTwoSets(initialSets, String(t.weight)),
    };
  });
  const known = new Set(rows.map((r) => r.name));
  for (const name of new Set(lastSets.map((s) => s.exercise))) {
    if (known.has(name)) continue;
    const prev = lastSets
      .filter((s) => s.exercise === name)
      .sort((a, b) => Number(a.setNo) - Number(b.setNo));
    rows.push({ name, alt: false, enabled: true, sets: ensureTwoSets(prev.map((s) => ({ weight: s.weight, reps: s.reps }))) });
  }
  return rows;
}

export default function LogPage() {
  const workouts = useQuery<Workout[]>("workouts");
  const sets = useQuery<SetRow[]>("sets");
  const logWorkout = useMutation<[string, string, string, ExerciseInput[]], void>("logWorkout");
  const [day, setDay] = useState<DayName>("Push");
  const [date, setDate] = useState(todayISO());
  const [rows, setRows] = useState<Row[]>([]);
  const [newName, setNewName] = useState("");
  const [newExerciseAlt, setNewExerciseAlt] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saveError, setSaveError] = useState("");
  const [draftReadyKey, setDraftReadyKey] = useState("");
  const loaded = workouts !== undefined && sets !== undefined;
  const settings = useQuery<WorkoutSettings>("settings");
  const currentDraftKey = draftStorageKey(day, date, settings);

  // Rebuild only on day/date change or first load, so live updates don't clobber edits.
  useEffect(() => {
    if (!loaded) return;
    const draft = readDraft(currentDraftKey);
    let nextRows = draft
      ? draft.rows.map((row) => ({ ...row, sets: ensureTwoSets(row.sets) }))
      : buildRows(day, workouts!, sets!, settings);
    if (draft && typeof window !== "undefined") {
      try {
        if (!window.localStorage.getItem(restoredExerciseKey(day, date))) {
          nextRows = restoreInclineDumbbellPress(nextRows, day);
          window.localStorage.setItem(restoredExerciseKey(day, date), "1");
        }
      } catch {
        nextRows = restoreInclineDumbbellPress(nextRows, day);
      }
    }
    setRows(nextRows);
    setNewName(draft?.newName ?? "");
    setNewExerciseAlt(draft?.newExerciseAlt ?? false);
    setDraftReadyKey(currentDraftKey);
  }, [day, date, loaded, settings]);

  useEffect(() => {
    if (!loaded || draftReadyKey !== currentDraftKey || typeof window === "undefined") return;
    try {
      window.localStorage.setItem(
        currentDraftKey,
        JSON.stringify({ rows, newName, newExerciseAlt } satisfies Draft)
      );
    } catch {
      // Local draft persistence is best effort; saving the workout remains available.
    }
  }, [rows, newName, newExerciseAlt, currentDraftKey, draftReadyKey, loaded]);

  useEffect(() => {
    if (!settings) return;
    const configuredDay = workoutDayForDate(date, settings);
    if (configuredDay) setDay(configuredDay);
  }, [date, settings]);

  const update = (i: number, fn: (r: Row) => Row) =>
    setRows((all) => all.map((r, idx) => (idx === i ? fn(r) : r)));

  function validateFieldValue(i: number, j: number, field: Field, value: string) {
    const key = fieldKey(i, j, field);
    const message = fieldError(field, value);
    setErrors((current) => {
      const next = { ...current };
      if (message) next[key] = message;
      else delete next[key];
      return next;
    });
    return message;
  }

  async function save() {
    if (saving) return;
    const nextErrors: FieldErrors = {};
    let firstInvalidId = "";
    const exercises = rows
      .filter((r) => r.enabled)
      .map((r) => ({
        name: r.name,
        sets: r.sets.map((s, j) => {
          for (const field of ["weight", "reps"] as const) {
            const message = fieldError(field, s[field]);
            if (message) {
              const key = fieldKey(rows.indexOf(r), j, field);
              nextErrors[key] = message;
              if (!firstInvalidId) firstInvalidId = `${key}-input`;
            }
          }
          return { weight: Number(s.weight), reps: Number(s.reps) };
        }),
      }));
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      setSaveError("Fix the highlighted set values before saving.");
      setTimeout(() => document.getElementById(firstInvalidId)?.focus(), 0);
      return;
    }
    if (!exercises.some((e) => e.sets.some((s) => s.reps > 0))) {
      setSaveError("Add at least one set with reps greater than zero before saving.");
      return;
    }
    setSaveError("");
    setSaving(true);
    try {
      await logWorkout(day, date, "", exercises);
      try {
        window.localStorage.removeItem(currentDraftKey);
      } catch {
        // A saved workout is still successful if the browser cannot clear its local draft.
      }
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch {
      setSaveError("Could not save this workout. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  function addCustom() {
    const name = cleanName(newName);
    if (!name) return;
    setRows((all) => [
      ...all,
      { name, alt: newExerciseAlt, enabled: true, sets: [{ weight: "0", reps: "10" }, { weight: "0", reps: "10" }] },
    ]);
    setNewName("");
    setNewExerciseAlt(false);
  }

  const setReps = (i: number, j: number, v: string) =>
    update(i, (x) => ({ ...x, sets: x.sets.map((y, k) => (k === j ? { ...y, reps: v } : y)) }));

  const setWeight = (i: number, v: string) =>
    update(i, (x) => ({ ...x, sets: x.sets.map((set) => ({ ...set, weight: v })) }));

  return (
    <Card title="Log workout">
      <form
        class="-mx-3 -mt-2 sm:-mx-2"
        onSubmit={(event: Event) => { event.preventDefault(); void save(); }}
      >
      <div class="flex flex-col gap-2 sm:flex-row sm:items-end">
      <div class="min-w-0 flex-1">
        <span class="text-xs font-medium text-ink-muted">Workout</span>
        <Tabs value={day} onValueChange={(value) => setDay(value as DayName)}>
          <div role="tablist" class="flex w-full items-center gap-1 rounded-lg border border-line bg-surface p-1">
            {DAYS.map((d) => (
              <button
                key={d}
                type="button"
                role="tab"
                aria-selected={day === d}
                class={`min-w-0 flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                  day === d ? "bg-accent text-accent-foreground" : "text-ink-muted hover:text-ink"
                }`}
                onClick={() => setDay(d)}
              >
                {d}
              </button>
            ))}
          </div>
        </Tabs>
      </div>
      <label class="flex shrink-0 flex-col gap-1 text-xs font-medium text-ink-muted sm:w-40">
        Date
        <Input
          name="date"
          type="date"
          required
          value={date}
          onInput={(e: Event) => setDate((e.currentTarget as HTMLInputElement).value)}
        />
      </label>
      </div>
      <div class="mt-3 flex flex-col gap-2 sm:mt-4 sm:gap-3">
        {rows.map((r, i) => (
          <div key={r.name} class="rounded-lg border border-line p-2 sm:p-3">
            <div class="flex min-h-11 items-center gap-3">
              <label class="flex min-w-0 flex-1 items-center gap-3 text-sm font-medium text-ink">
                <input
                  class="size-5 shrink-0"
                  type="checkbox"
                  checked={r.enabled}
                  onChange={() => update(i, (x) => ({ ...x, enabled: !x.enabled }))}
                />
                <span class="min-w-0">{r.name}</span>
                {r.alt ? <Badge tone="neutral">alt</Badge> : null}
              </label>
              <div class="flex shrink-0 items-center gap-1.5">
                <Input
                  class="w-24"
                  id={`${fieldKey(i, 0, "weight")}-input`}
                  type="number"
                  step="0.5"
                  min="0"
                  max="9999.5"
                  inputMode="decimal"
                  aria-label={`${r.name}, weight in kilograms`}
                  aria-invalid={Boolean(errors[fieldKey(i, 0, "weight")])}
                  aria-describedby={errors[fieldKey(i, 0, "weight")] ? `${fieldKey(i, 0, "weight")}-error` : undefined}
                  value={r.sets[0]?.weight ?? ""}
                  onFocus={(e: Event) => (e.currentTarget as HTMLInputElement).select()}
                  onBlur={() => validateFieldValue(i, 0, "weight", r.sets[0]?.weight ?? "")}
                  onInput={(e: Event) => {
                    const value = (e.currentTarget as HTMLInputElement).value;
                    setWeight(i, value);
                    if (errors[fieldKey(i, 0, "weight")]) validateFieldValue(i, 0, "weight", value);
                  }}
                />
                <label class="text-xs text-ink-muted" for={`${fieldKey(i, 0, "weight")}-input`}>
                  kg
                </label>
              </div>
            </div>
            {errors[fieldKey(i, 0, "weight")] ? (
              <p id={`${fieldKey(i, 0, "weight")}-error`} class="mt-1 text-xs text-danger">
                {errors[fieldKey(i, 0, "weight")]}
              </p>
            ) : null}
            {r.enabled ? (
              <div class="mt-2 flex gap-2 overflow-x-auto pb-1">
                {r.sets.map((s, j) => (
                  <div key={j} class="flex shrink-0 items-center gap-1.5">
                    <span class="text-xs text-ink-muted">Set {j + 1}</span>
                    <div>
                      <label class="sr-only" for={`${fieldKey(i, j, "reps")}-input`}>
                        {r.name}, set {j + 1}, reps
                      </label>
                      <Input
                        class="w-20"
                        id={`${fieldKey(i, j, "reps")}-input`}
                        type="number"
                        min="1"
                        max="9999"
                        step="1"
                        inputMode="numeric"
                        aria-invalid={Boolean(errors[fieldKey(i, j, "reps")])}
                        aria-describedby={errors[fieldKey(i, j, "reps")] ? `${fieldKey(i, j, "reps")}-error` : undefined}
                        value={s.reps}
                        onFocus={(e: Event) => (e.currentTarget as HTMLInputElement).select()}
                        onBlur={() => validateFieldValue(i, j, "reps", s.reps)}
                        onInput={(e: Event) => {
                          const value = (e.currentTarget as HTMLInputElement).value;
                          setReps(i, j, value);
                          if (errors[fieldKey(i, j, "reps")]) validateFieldValue(i, j, "reps", value);
                        }}
                      />
                      {errors[fieldKey(i, j, "reps")] ? (
                        <p id={`${fieldKey(i, j, "reps")}-error`} class="mt-1 text-xs text-danger">
                          {errors[fieldKey(i, j, "reps")]}
                        </p>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
            <div class="mt-2 flex items-center justify-between gap-2 border-t border-line pt-2">
              {r.enabled ? (
                  <div class="flex gap-2">
                    <Button
                      variant="primary"
                      size="sm"
                      type="button"
                      class="shrink-0 whitespace-nowrap"
                      onClick={() =>
                        update(i, (x) => {
                          const last = x.sets[x.sets.length - 1] ?? { weight: "0", reps: "10" };
                          return { ...x, sets: [...x.sets, { ...last }] };
                        })
                      }
                    >
                      + Add set
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      type="button"
                      class="shrink-0 whitespace-nowrap"
                      disabled={r.sets.length <= 1}
                      onClick={() => update(i, (x) => ({ ...x, sets: x.sets.slice(0, -1) }))}
                    >
                      - Del Set
                    </Button>
                  </div>
              ) : <span />}
              <div class="flex gap-2">
                <Button
                  size="sm"
                  type="button"
                  onClick={() => setRows((all) => all.filter((_, idx) => idx !== i))}
                >
                  Remove
                </Button>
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
          <Button variant="secondary" type="button" onClick={addCustom}>Add</Button>
        </div>
        <Checkbox
          label="Alt option"
          checked={newExerciseAlt}
          onChange={() => setNewExerciseAlt((value) => !value)}
        />
      </div>

      {saveError ? <p class="mt-4 text-sm text-danger" role="alert">{saveError}</p> : null}
      {saved ? <div class="mt-4" role="status" aria-live="polite"><Badge tone="success">Workout saved</Badge></div> : null}
      <div class="h-20" aria-hidden="true" />
      <div
        class="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface px-3 pt-3 shadow-[0_-4px_16px_rgba(0,0,0,0.08)]"
        style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}
      >
        <div class="mx-auto flex w-full max-w-2xl justify-center">
          <Button
            variant="primary"
            type="submit"
            disabled={!loaded || saving}
            class="w-full justify-center bg-success font-bold text-white hover:bg-success/90 sm:w-48"
          >
            {saving ? "Saving..." : "Save workout"}
          </Button>
        </div>
      </div>
      </form>
    </Card>
  );
}
