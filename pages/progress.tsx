"use client";

import { useQuery } from "@spacefast/zero/client";
import { LineChart } from "@spacefast/zero/charts";
import { Card, EmptyState, Select } from "@spacefast/zero/kit";
import { useState } from "preact/hooks";
import { est1RM, type SetRow } from "../shared/workout";

export default function ProgressPage() {
  const sets = useQuery<SetRow[]>("sets");
  const [selected, setSelected] = useState("");

  if (sets === undefined) return <Card title="Progress">Loading…</Card>;
  if (sets.length === 0) {
    return (
      <Card title="Progress">
        <EmptyState title="No data yet" description="Log a workout to see progress charts." />
      </Card>
    );
  }

  const names = [...new Set(sets.map((s) => s.exercise))].sort();
  const exercise = names.includes(selected) ? selected : names[0];

  // Best set per date for the chosen exercise.
  const byDate = new Map<string, { weight: number; e1rm: number }>();
  for (const s of sets.filter((x) => x.exercise === exercise)) {
    const w = Number(s.weight);
    const e = est1RM(w, Number(s.reps));
    const cur = byDate.get(s.date) ?? { weight: 0, e1rm: 0 };
    byDate.set(s.date, { weight: Math.max(cur.weight, w), e1rm: Math.max(cur.e1rm, e) });
  }
  const data = [...byDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, v]) => ({ date, weight: v.weight, e1rm: Math.round(v.e1rm * 10) / 10 }));

  return (
    <Card title="Exercise progress">
      <Select
        aria-label="Exercise"
        value={exercise}
        onChange={(e: Event) => setSelected((e.currentTarget as HTMLSelectElement).value)}
      >
        {names.map((n) => (
          <option key={n} value={n}>{n}</option>
        ))}
      </Select>
      <div class="mt-4">
        <LineChart
          data={data}
          x="date"
          series={[
            { key: "weight", label: "Top weight (kg)" },
            { key: "e1rm", label: "Est. 1RM (kg)" },
          ]}
        />
      </div>
    </Card>
  );
}
