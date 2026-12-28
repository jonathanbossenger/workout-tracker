export type DayName = "Push" | "Pull" | "Legs";

export const DAYS: DayName[] = ["Push", "Pull", "Legs"];
export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export type WorkoutSettings = {
  pushDay: Weekday;
  pullDay: Weekday;
  legsDay: Weekday;
  pushExercises: WorkoutExerciseSetting[];
  pullExercises: WorkoutExerciseSetting[];
  legsExercises: WorkoutExerciseSetting[];
};

export type WorkoutExerciseSetting = {
  name: string;
  enabled: boolean;
};

export function defaultExerciseSettings(day: DayName): WorkoutExerciseSetting[] {
  return TEMPLATES[day].map((exercise) => ({
    name: exercise.name,
    enabled: !exercise.alt,
  }));
}

export function defaultWorkoutSettings(): WorkoutSettings {
  return {
    pushDay: "Monday",
    pullDay: "Wednesday",
    legsDay: "Friday",
    pushExercises: defaultExerciseSettings("Push"),
    pullExercises: defaultExerciseSettings("Pull"),
    legsExercises: defaultExerciseSettings("Legs"),
  };
}

export function workoutDayForDate(date: string, settings: WorkoutSettings): DayName | null {
  const parsed = new Date(`${date}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return null;

  const configured = [
    { day: "Push" as const, weekday: settings.pushDay },
    { day: "Pull" as const, weekday: settings.pullDay },
    { day: "Legs" as const, weekday: settings.legsDay },
  ];
  const currentWeekday = parsed.getDay();
  for (let offset = 0; offset <= 2; offset += 1) {
    const weekday = WEEKDAYS[(currentWeekday - offset + WEEKDAYS.length) % WEEKDAYS.length];
    const match = configured.find((entry) => entry.weekday === weekday);
    if (match) return match.day;
  }
  return null;
}

// Starting template per day (originally imported from the old spreadsheet): exercise, weight, planned reps per set.
export type TemplateExercise = { name: string; weight: number; reps: number[]; alt?: boolean };

export const TEMPLATES: Record<DayName, TemplateExercise[]> = {
  Push: [
    { name: "Incline Dumbbell Press", weight: 26, reps: [12, 11] },
    { name: "Dumbbell Fly", weight: 14, reps: [11, 10] },
    { name: "Dumbbell Shoulder Press", weight: 16, reps: [11, 10] },
    { name: "Lateral Raise", weight: 10, reps: [11, 10] },
    { name: "EZ Bar Skull Crusher", weight: 40, reps: [10, 9] },
    { name: "Dumbbell Overhead Extension", weight: 10, reps: [10] },
    { name: "Cable Fly", weight: 25, reps: [9, 8], alt: true },
    { name: "Bench Press", weight: 80, reps: [8, 6], alt: true },
    { name: "Assisted Dips", weight: 42, reps: [12, 10, 10], alt: true },
    { name: "Cable Pull Down", weight: 7.5, reps: [10], alt: true },
    { name: "Cable Lateral Raise", weight: 7.5, reps: [11], alt: true },
  ],
  Pull: [
    { name: "Lat Pulldown", weight: 80, reps: [10, 9] },
    { name: "Dumbbell Row", weight: 26, reps: [11] },
    { name: "Reverse Dumbbell Fly", weight: 10, reps: [12, 11] },
    { name: "Dumbbell Shrug", weight: 30, reps: [11] },
    { name: "Seated Incline Curl", weight: 14, reps: [10] },
    { name: "Pull-up", weight: 0, reps: [7, 6], alt: true },
    { name: "Reverse Cable Fly", weight: 7.5, reps: [11, 10], alt: true },
    { name: "Incline Lat Pullover", weight: 25, reps: [10, 9], alt: true },
  ],
  Legs: [
    { name: "Seated Leg Curl", weight: 60, reps: [12, 11] },
    { name: "Barbell Squat", weight: 80, reps: [8, 7] },
    { name: "Romanian Deadlift", weight: 80, reps: [10, 9] },
    { name: "Leg Extension", weight: 55, reps: [10, 9] },
    { name: "Calf Extension", weight: 14, reps: [30] },
  ],
};

export type Workout = {
  id: string;
  day: string;
  date: string;
  notes: string;
  ownerId: string;
  createdAt: string;
};

export type SetRow = {
  id: string;
  workoutId: string;
  exercise: string;
  setNo: string;
  weight: string;
  reps: string;
  date: string;
  ownerId: string;
};

export type SetInput = { weight: number; reps: number };
export type ExerciseInput = { name: string; sets: SetInput[] };

export function cleanName(value: string): string {
  return value.trim().replace(/\s+/g, " ").slice(0, 80);
}

export function todayISO(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// Epley estimated one-rep max.
export function est1RM(weight: number, reps: number): number {
  return reps <= 1 ? weight : weight * (1 + reps / 30);
}
