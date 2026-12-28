import type { ComponentChildren } from "preact";
import { navigate, SignInWithGoogle, signOut, useAuth, useMutation, useQuery } from "@spacefast/zero/client";
import { Avatar, Badge, Button, Dialog, Icon, Menu, MenuItem, MenuSeparator, Select, Spinner, Tabs, TabsContent, TabsList, TabsTrigger } from "@spacefast/zero/kit";
import { useEffect, useState } from "preact/hooks";
import { DAYS, defaultWorkoutSettings, WEEKDAYS, type DayName, type WorkoutExerciseSetting, type WorkoutSettings } from "../shared/workout";

function ConfigureDialog({
  open,
  onClose,
  settings,
}: {
  open: boolean;
  onClose: () => void;
  settings: WorkoutSettings | undefined;
}) {
  const saveSettings = useMutation<[string, string, string, string, string, string], void>("saveSettings");
  const [draft, setDraft] = useState<WorkoutSettings>(defaultWorkoutSettings());
  const [activeDay, setActiveDay] = useState<DayName>("Push");

  useEffect(() => {
    if (settings) {
      setDraft(settings);
      setActiveDay("Push");
    }
  }, [open, settings]);

  async function save() {
    await saveSettings(
      draft.pushDay,
      draft.pullDay,
      draft.legsDay,
      JSON.stringify(draft.pushExercises),
      JSON.stringify(draft.pullExercises),
      JSON.stringify(draft.legsExercises),
    );
    onClose();
  }

  const dayField = (day: DayName): "pushDay" | "pullDay" | "legsDay" =>
    day === "Push" ? "pushDay" : day === "Pull" ? "pullDay" : "legsDay";
  const exerciseField = (day: DayName): "pushExercises" | "pullExercises" | "legsExercises" =>
    day === "Push" ? "pushExercises" : day === "Pull" ? "pullExercises" : "legsExercises";
  const updateExercises = (day: DayName, update: (items: WorkoutExerciseSetting[]) => WorkoutExerciseSetting[]) => {
    const key = exerciseField(day);
    setDraft((current) => ({ ...current, [key]: update(current[key]) }));
  };
  const moveExercise = (day: DayName, index: number, direction: -1 | 1) => {
    updateExercises(day, (items) => {
      const nextIndex = index + direction;
      if (nextIndex < 0 || nextIndex >= items.length) return items;
      const next = [...items];
      [next[index], next[nextIndex]] = [next[nextIndex], next[index]];
      return next;
    });
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Configure workouts"
      description="Set each workout day, choose default exercises, and arrange their order."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={() => void save()}>Save</Button>
        </>
      }
    >
      <Tabs value={activeDay} onValueChange={(value) => setActiveDay(value as DayName)}>
        <TabsList>
          {DAYS.map((day) => (
            <TabsTrigger key={day} value={day} current={activeDay} onSelect={(value) => setActiveDay(value as DayName)}>
              {day}
            </TabsTrigger>
          ))}
        </TabsList>
        {DAYS.map((day) => {
          const dayKey = dayField(day);
          const exerciseKey = exerciseField(day);
          return (
            <TabsContent key={day} value={day} current={activeDay}>
              <div class="mt-4 flex flex-col gap-4">
                <label class="flex items-center justify-between gap-3 text-sm font-medium text-ink">
                  Workout day
                  <Select
                    class="w-40"
                    value={draft[dayKey]}
                    onChange={(e: Event) =>
                      setDraft((current) => ({ ...current, [dayKey]: (e.currentTarget as HTMLSelectElement).value }))
                    }
                  >
                    {WEEKDAYS.map((weekday) => <option key={weekday} value={weekday}>{weekday}</option>)}
                  </Select>
                </label>
                <div>
                  <p class="text-sm font-medium text-ink">Default exercises</p>
                  <p class="mt-1 text-xs text-ink-muted">Checked exercises are defaults; unchecked exercises stay available as alternatives.</p>
                </div>
                <div class="flex flex-col gap-2">
                  {draft[exerciseKey].map((exercise, index) => (
                    <div key={exercise.name} class="flex items-center gap-2 rounded-lg border border-line p-2">
                      <input
                        class="size-5 shrink-0"
                        type="checkbox"
                        checked={exercise.enabled}
                        aria-label={`Include ${exercise.name}`}
                        onChange={() =>
                          updateExercises(day, (items) =>
                            items.map((item) => item.name === exercise.name ? { ...item, enabled: !item.enabled } : item)
                          )
                        }
                      />
                      <span class="min-w-0 flex-1 text-sm text-ink">{exercise.name}</span>
                      {!exercise.enabled ? (
                        <Badge tone="neutral">alt</Badge>
                      ) : null}
                      <div class="flex shrink-0 gap-1">
                        <Button
                          size="icon"
                          type="button"
                          variant="ghost"
                          aria-label={`Move ${exercise.name} up`}
                          disabled={index === 0}
                          onClick={() => moveExercise(day, index, -1)}
                        >
                          <Icon name="chevron-up" />
                        </Button>
                        <Button
                          size="icon"
                          type="button"
                          variant="ghost"
                          aria-label={`Move ${exercise.name} down`}
                          disabled={index === draft[exerciseKey].length - 1}
                          onClick={() => moveExercise(day, index, 1)}
                        >
                          <Icon name="chevron-down" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </TabsContent>
          );
        })}
      </Tabs>
    </Dialog>
  );
}

function AuthControls() {
  const auth = useAuth();
  const settings = useQuery<WorkoutSettings>("settings");
  const [configureOpen, setConfigureOpen] = useState(false);
  const isLocalDev =
    typeof window !== "undefined" &&
    (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1");
  if (auth.isLoading) return <Spinner size="sm" />;
  if (auth.isGuest && !isLocalDev) return <SignInWithGoogle />;
  return (
    <>
      <Menu
        align="end"
        label={
          <>
            <Avatar name={auth.displayName || "Local user"} size="md" />
            <span class="sr-only">Open profile menu</span>
          </>
        }
      >
        <MenuItem onSelect={() => navigate("/")}>Log</MenuItem>
        <MenuItem onSelect={() => navigate("/history")}>History</MenuItem>
        <MenuItem onSelect={() => navigate("/progress")}>Progress</MenuItem>
        <MenuSeparator />
        <MenuItem onSelect={() => setConfigureOpen(true)}>Configure</MenuItem>
        <MenuSeparator />
        <MenuItem onSelect={() => void signOut()}>Sign out</MenuItem>
      </Menu>
      <ConfigureDialog open={configureOpen} onClose={() => setConfigureOpen(false)} settings={settings} />
    </>
  );
}

export function Layout({ children }: { children: ComponentChildren }) {
  return (
    <div class="mx-auto flex min-h-dvh w-full max-w-2xl flex-col">
      <header class="flex items-center justify-between gap-3 px-4 pt-4">
        <span class="text-base font-semibold text-ink">Workout Tracker</span>
        <AuthControls />
      </header>
      <main class="flex flex-1 flex-col gap-3 px-2 pb-6 pt-2 sm:gap-4 sm:px-4 sm:pt-3">{children}</main>
    </div>
  );
}
