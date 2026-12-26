"use client";

import { useMutation, useQuery } from "@spacefast/zero/client";
import { Badge, Button, Card, EmptyState } from "@spacefast/zero/kit";
import type { SetRow, Workout } from "../shared/workout";

export default function HistoryPage() {
  const workouts = useQuery<Workout[]>("workouts");
  const sets = useQuery<SetRow[]>("sets") ?? [];
  const del = useMutation<[string], void>("deleteWorkout");

  if (workouts === undefined) return <Card title="History">Loading…</Card>;
  if (workouts.length === 0) {
    return (
      <Card title="History">
        <EmptyState title="No workouts yet" description="Log your first session on the Log page." />
      </Card>
    );
  }

  const sorted = [...workouts].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));

  return (
    <div class="flex flex-col gap-4">
      {sorted.map((w) => {
        const mine = sets.filter((s) => s.workoutId === w.id);
        const byExercise = new Map<string, SetRow[]>();
        for (const s of mine) byExercise.set(s.exercise, [...(byExercise.get(s.exercise) ?? []), s]);
        const volume = mine.reduce((t, s) => t + Number(s.weight) * Number(s.reps), 0);
        return (
          <Card
            key={w.id}
            title={`${w.day} · ${w.date}`}
            subtitle={w.notes || undefined}
            footer={
              <div class="flex items-center justify-between">
                <Badge tone="accent">{Math.round(volume).toLocaleString()} kg volume</Badge>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    if (confirm("Delete this workout?")) void del(w.id);
                  }}
                >
                  Delete
                </Button>
              </div>
            }
          >
            <ul class="divide-y divide-line text-sm">
              {[...byExercise.entries()].map(([name, rows]) => (
                <li key={name} class="flex flex-col gap-0.5 py-2.5">
                  <span class="text-ink">{name}</span>
                  <span class="text-ink-muted">
                    {rows
                      .sort((a, b) => Number(a.setNo) - Number(b.setNo))
                      .map((s) => `${s.weight}×${s.reps}`)
                      .join(", ")}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        );
      })}
    </div>
  );
}
