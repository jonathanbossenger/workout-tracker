import type { ComponentChildren } from "preact";
import { navigate, SignInWithGoogle, signOut, useAuth, useMutation, useQuery } from "@spacefast/zero/client";
import { Avatar, Badge, Button, Dialog, Icon, Menu, MenuItem, MenuSeparator, Select, Spinner, Tabs, TabsContent } from "@spacefast/zero/kit";
import { useEffect, useRef, useState } from "preact/hooks";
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
  const [dragging, setDragging] = useState<{ day: DayName; index: number; pointerId: number; dropIndex: number }>();
  const exerciseRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [announcement, setAnnouncement] = useState("");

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
  const reorderExercise = (day: DayName, index: number, dropIndex: number) => {
    updateExercises(day, (items) => {
      if (dropIndex === index || dropIndex === index + 1) return items;
      const next = [...items];
      const [moved] = next.splice(index, 1);
      next.splice(dropIndex > index ? dropIndex - 1 : dropIndex, 0, moved);
      return next;
    });
  };
  const finishDrag = () => {
    if (!dragging) return;
    const { day, index, dropIndex } = dragging;
    if (dropIndex !== index && dropIndex !== index + 1) {
      reorderExercise(day, index, dropIndex);
      const position = dropIndex > index ? dropIndex : dropIndex + 1;
      const items = draft[exerciseField(day)];
      setAnnouncement(`${items[index].name} moved to position ${position} of ${items.length}.`);
    }
    setDragging(undefined);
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
      <div class="configure-dialog-content">
        <Tabs value={activeDay} onValueChange={(value) => setActiveDay(value as DayName)}>
        <div role="tablist" class="flex w-full items-center gap-1 rounded-lg border border-line bg-surface p-1">
          {DAYS.map((day) => (
            <button
              key={day}
              type="button"
              role="tab"
              aria-selected={activeDay === day}
              class={`min-w-0 flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                activeDay === day ? "bg-accent text-accent-foreground" : "text-ink-muted hover:text-ink"
              }`}
              onClick={() => setActiveDay(day)}
            >
              {day}
            </button>
          ))}
        </div>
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
                  <p class="mt-1 text-xs text-ink-muted">Drag the handle to reorder on touch devices, or use the arrow buttons.</p>
                </div>
                <div class="flex flex-col gap-2">
                  {draft[exerciseKey].map((exercise, index) => {
                    const isDragging = dragging?.day === day && dragging.index === index;
                    const showDropMarker =
                      dragging?.day === day &&
                      dragging.dropIndex === index &&
                      dragging.index !== index &&
                      dragging.index + 1 !== index;
                    return (
                    <div key={exercise.name}>
                      {showDropMarker ? <div class="h-1 rounded-full bg-accent" aria-hidden="true" /> : null}
                      <div
                        ref={(element) => {
                          exerciseRefs.current[`${day}:${index}`] = element;
                        }}
                        class={`flex items-center gap-2 rounded-lg border border-line p-2 transition ${
                          isDragging ? "relative z-10 scale-[1.02] bg-surface opacity-80 shadow-lg" : ""
                        }`}
                      >
                        <button
                          type="button"
                          class="touch-none select-none rounded p-1 text-ink-muted cursor-grab active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                          aria-label={`Drag to reorder ${exercise.name}`}
                          onPointerDown={(event: PointerEvent) => {
                            if (event.button !== 0) return;
                            event.preventDefault();
                            (event.currentTarget as HTMLButtonElement).setPointerCapture(event.pointerId);
                            setDragging({ day, index, pointerId: event.pointerId, dropIndex: index });
                          }}
                          onPointerMove={(event: PointerEvent) => {
                            if (
                              !dragging ||
                              dragging.day !== day ||
                              dragging.pointerId !== event.pointerId
                            ) {
                              return;
                            }
                            const items = draft[exerciseKey];
                            const dropIndex = items.findIndex((_, itemIndex) => {
                              const row = exerciseRefs.current[`${day}:${itemIndex}`];
                              return row ? event.clientY < row.getBoundingClientRect().top + row.getBoundingClientRect().height / 2 : false;
                            });
                            setDragging((current) =>
                              current && current.pointerId === event.pointerId
                                ? { ...current, dropIndex: dropIndex === -1 ? items.length : dropIndex }
                                : current
                            );
                          }}
                          onPointerUp={(event: PointerEvent) => {
                            if (dragging?.pointerId !== event.pointerId) return;
                            finishDrag();
                          }}
                          onPointerCancel={(event: PointerEvent) => {
                            if (dragging?.pointerId === event.pointerId) setDragging(undefined);
                          }}
                        >
                          <span class="grid grid-cols-2 gap-0.5" aria-hidden="true">
                            <span class="size-1 rounded-full bg-current" />
                            <span class="size-1 rounded-full bg-current" />
                            <span class="size-1 rounded-full bg-current" />
                            <span class="size-1 rounded-full bg-current" />
                            <span class="size-1 rounded-full bg-current" />
                            <span class="size-1 rounded-full bg-current" />
                          </span>
                        </button>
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
                    </div>
                    );
                  })}
                  {dragging?.day === day && dragging.dropIndex === draft[exerciseKey].length && dragging.index !== draft[exerciseKey].length - 1 ? (
                    <div class="h-1 rounded-full bg-accent" aria-hidden="true" />
                  ) : null}
                </div>
                <div class="sr-only" aria-live="polite">{announcement}</div>
              </div>
            </TabsContent>
          );
        })}
      </Tabs>
      </div>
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
    <>
      <style>{`
        dialog:has(.configure-dialog-content) {
          min-block-size: calc(100dvh - 2rem);
          max-block-size: calc(100dvh - 2rem);
        }

        dialog:has(.configure-dialog-content) > div {
          max-block-size: calc(100dvh - 2rem);
          overflow-y: auto;
        }
      `}</style>
      <div class="mx-auto flex min-h-dvh w-full max-w-2xl flex-col">
        <header class="flex items-center justify-between gap-3 px-4 pt-4">
          <span class="text-base font-semibold text-ink">Workout Tracker</span>
          <AuthControls />
        </header>
        <main class="flex flex-1 flex-col gap-3 px-2 pb-6 pt-2 sm:gap-4 sm:px-4 sm:pt-3">{children}</main>
      </div>
    </>
  );
}
