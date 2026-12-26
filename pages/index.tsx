"use client";

import { useMutation, useQuery } from "@spacefast/zero/client";
import { Badge, Button, Card, Checkbox, Input, Select } from "@spacefast/zero/kit";
import { useEffect, useState } from "preact/hooks";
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
type Field = "weight" | "reps";
type FieldErrors = Record<string, string>;
type DraftStatus = "preparing" | "restored" | "saved" | "unavailable";
type Draft = {
  rows: Row[];
  newName: string;
  newExerciseAlt: boolean;
};

const draftStorageKey = (day: DayName, date: string) => `workout-tracker:draft:${day}:${date}`;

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
  const [draftStatus, setDraftStatus] = useState<DraftStatus>("preparing");
  const [draftReadyKey, setDraftReadyKey] = useState("");
  const loaded = workouts !== undefined && sets !== undefined;
  const currentDraftKey = draftStorageKey(day, date);

  // Rebuild only on day/date change or first load, so live updates don't clobber edits.
  useEffect(() => {
    if (!loaded) return;
    const draft = readDraft(currentDraftKey);
    setRows(draft?.rows ?? buildRows(day, workouts!, sets!));
    setNewName(draft?.newName ?? "");
    setNewExerciseAlt(draft?.newExerciseAlt ?? false);
    setDraftReadyKey(currentDraftKey);
    setDraftStatus(draft ? "restored" : "saved");
  }, [day, date, loaded]);

  useEffect(() => {
    if (!loaded || draftReadyKey !== currentDraftKey || typeof window === "undefined") return;
    try {
      window.localStorage.setItem(
        currentDraftKey,
        JSON.stringify({ rows, newName, newExerciseAlt } satisfies Draft)
      );
      setDraftStatus("saved");
    } catch {
      setDraftStatus("unavailable");
    }
  }, [rows, newName, newExerciseAlt, currentDraftKey, draftReadyKey, loaded]);

  const settings = useQuery<WorkoutSettings>("settings");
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
    setRows((all) => [...all, { name, alt: newExerciseAlt, enabled: true, sets: [{ weight: "0", reps: "10" }] }]);
    setNewName("");
    setNewExerciseAlt(false);
  }

  const setField = (i: number, j: number, field: "weight" | "reps", v: string) =>
    update(i, (x) => ({ ...x, sets: x.sets.map((y, k) => (k === j ? { ...y, [field]: v } : y)) }));

  return (
    <Card title="Log workout">
      <form onSubmit={(event: Event) => { event.preventDefault(); void save(); }}>
      <div class="grid grid-cols-5 gap-2">
      <label class="col-span-2 flex flex-col gap-1 text-xs font-medium text-ink-muted">
        Workout day
        <Select
          name="day"
          required
          value={day}
          onChange={(e: Event) => setDay((e.currentTarget as HTMLSelectElement).value as DayName)}
        >
          {DAYS.map((d) => (
            <option key={d} value={d}>{d}</option>
          ))}
        </Select>
      </label>
      <label class="col-span-3 flex flex-col gap-1 text-xs font-medium text-ink-muted">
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
      <p class="mt-2 text-xs text-ink-muted" role="status" aria-live="polite">
        {draftStatus === "unavailable"
          ? "Local draft backup is unavailable. Save this workout before leaving the page."
          : draftStatus === "restored"
            ? "Draft restored from this device. Save workout to add it to your history."
            : "Draft saved locally as you edit. Save workout adds it to your history."}
      </p>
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
                      <label class="sr-only" for={`${fieldKey(i, j, "weight")}-input`}>
                        {r.name}, set {j + 1}, weight in kilograms
                      </label>
                      <Input
                        id={`${fieldKey(i, j, "weight")}-input`}
                        type="number"
                        step="0.5"
                        min="0"
                        max="9999.5"
                        inputMode="decimal"
                        aria-invalid={Boolean(errors[fieldKey(i, j, "weight")])}
                        aria-describedby={errors[fieldKey(i, j, "weight")] ? `${fieldKey(i, j, "weight")}-error` : undefined}
                        value={s.weight}
                        onFocus={(e: Event) => (e.currentTarget as HTMLInputElement).select()}
                        onBlur={() => validateFieldValue(i, j, "weight", s.weight)}
                        onInput={(e: Event) => {
                          const value = (e.currentTarget as HTMLInputElement).value;
                          setField(i, j, "weight", value);
                          if (errors[fieldKey(i, j, "weight")]) validateFieldValue(i, j, "weight", value);
                        }}
                      />
                      {errors[fieldKey(i, j, "weight")] ? (
                        <p id={`${fieldKey(i, j, "weight")}-error`} class="mt-1 text-xs text-danger">
                          {errors[fieldKey(i, j, "weight")]}
                        </p>
                      ) : null}
                    </div>
                    <span class="shrink-0 text-xs text-ink-muted">kg ×</span>
                    <div class="min-w-0 flex-1">
                      <label class="sr-only" for={`${fieldKey(i, j, "reps")}-input`}>
                        {r.name}, set {j + 1}, reps
                      </label>
                      <Input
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
                          setField(i, j, "reps", value);
                          if (errors[fieldKey(i, j, "reps")]) validateFieldValue(i, j, "reps", value);
                        }}
                      />
                      {errors[fieldKey(i, j, "reps")] ? (
                        <p id={`${fieldKey(i, j, "reps")}-error`} class="mt-1 text-xs text-danger">
                          {errors[fieldKey(i, j, "reps")]}
                        </p>
                      ) : null}
                    </div>
                    <span class="shrink-0 text-xs text-ink-muted">reps</span>
                    <Button
                      variant="danger"
                      size="icon"
                      icon="x"
                      type="button"
                      class="size-12 shrink-0 bg-danger/80 p-0 text-white hover:bg-danger/90"
                      aria-label={`Remove set ${j + 1} from ${r.name}`}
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
                  type="button"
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
                  variant="ghost"
                  size="sm"
                  type="button"
                  onClick={() => setRows((all) => all.filter((_, idx) => idx !== i))}
                >
                  Remove exercise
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
        <div class="mx-auto flex w-full max-w-2xl justify-end">
          <Button
            variant="primary"
            type="submit"
            disabled={!loaded || saving}
          >
            {saving ? "Saving..." : "Save workout"}
          </Button>
        </div>
      </div>
      </form>
    </Card>
  );
}
