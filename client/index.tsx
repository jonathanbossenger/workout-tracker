import { createContext, type ComponentChildren } from "preact";
import { navigate, SignInWithGoogle, signOut, useAuth, useMutation, useQuery } from "@spacefast/zero/client";
import { Avatar, Button, Dialog, Menu, MenuItem, MenuSeparator, Select, Spinner } from "@spacefast/zero/kit";
import { useCallback, useContext, useEffect, useState } from "preact/hooks";
import { WEEKDAYS, type WorkoutSettings } from "../shared/workout";

type SaveAction = { onSave: () => void; disabled: boolean };
type WorkoutActions = {
  saveAction: SaveAction | null;
  setSaveAction: (action: SaveAction | null) => void;
};

const WorkoutActionsContext = createContext<WorkoutActions | null>(null);

export function useWorkoutActions() {
  const actions = useContext(WorkoutActionsContext);
  if (!actions) throw new Error("useWorkoutActions must be used inside Layout");
  return actions;
}

const DEFAULT_SETTINGS: WorkoutSettings = {
  pushDay: "Monday",
  pullDay: "Wednesday",
  legsDay: "Friday",
};

function ConfigureDialog({
  open,
  onClose,
  settings,
}: {
  open: boolean;
  onClose: () => void;
  settings: WorkoutSettings | undefined;
}) {
  const saveSettings = useMutation<[string, string, string], void>("saveSettings");
  const [draft, setDraft] = useState<WorkoutSettings>(DEFAULT_SETTINGS);

  useEffect(() => {
    if (settings) setDraft(settings);
  }, [open, settings]);

  async function save() {
    await saveSettings(draft.pushDay, draft.pullDay, draft.legsDay);
    onClose();
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Configure workout days"
      description="Choose the weekday for each workout type."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={() => void save()}>Save</Button>
        </>
      }
    >
      <div class="flex flex-col gap-3">
        {([
          ["Push", "pushDay"],
          ["Pull", "pullDay"],
          ["Legs", "legsDay"],
        ] as const).map(([label, key]) => (
          <label class="flex items-center justify-between gap-3 text-sm font-medium text-ink" key={key}>
            {label}
            <Select
              class="w-40"
              value={draft[key]}
              onChange={(e: Event) =>
                setDraft((current) => ({ ...current, [key]: (e.currentTarget as HTMLSelectElement).value }))
              }
            >
              {WEEKDAYS.map((weekday) => <option key={weekday} value={weekday}>{weekday}</option>)}
            </Select>
          </label>
        ))}
      </div>
    </Dialog>
  );
}

function AuthControls() {
  const auth = useAuth();
  const { saveAction } = useWorkoutActions();
  const settings = useQuery<WorkoutSettings>("settings");
  const [configureOpen, setConfigureOpen] = useState(false);
  if (auth.isLoading) return <Spinner size="sm" />;
  if (auth.isGuest) return <SignInWithGoogle />;
  return (
    <>
      <Menu
        align="end"
        label={
          <>
            <Avatar name={auth.displayName} size="md" />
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
        <MenuItem disabled={!saveAction || saveAction.disabled} onSelect={() => saveAction?.onSave()}>
          Save workout
        </MenuItem>
        <MenuItem onSelect={() => void signOut()}>Sign out</MenuItem>
      </Menu>
      <ConfigureDialog open={configureOpen} onClose={() => setConfigureOpen(false)} settings={settings} />
    </>
  );
}

export function Layout({ children }: { children: ComponentChildren }) {
  const [saveAction, setSaveAction] = useState<SaveAction | null>(null);
  const setSaveActionValue = useCallback((action: SaveAction | null) => setSaveAction(action), []);

  return (
    <WorkoutActionsContext.Provider value={{ saveAction, setSaveAction: setSaveActionValue }}>
      <div class="mx-auto flex min-h-dvh w-full max-w-2xl flex-col">
        <header class="flex items-center justify-between gap-3 px-4 pt-4">
          <span class="text-base font-semibold text-ink">Workout Tracker</span>
          <AuthControls />
        </header>
        <main class="flex flex-1 flex-col gap-4 px-3 pb-6 pt-3 sm:px-4">{children}</main>
      </div>
    </WorkoutActionsContext.Provider>
  );
}
