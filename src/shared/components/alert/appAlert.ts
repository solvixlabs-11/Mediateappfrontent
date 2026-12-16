/**
 * Global alert API — a drop-in replacement for React Native's `Alert`.
 *
 * `AppAlert.alert(title, message?, buttons?, options?)` has the same signature
 * and button semantics as `Alert.alert`, so call sites keep their callbacks and
 * business logic untouched; only the presentation changes. The dialog is
 * rendered by <AppAlertHost/> (mounted once in App.tsx). If no host is mounted
 * (unit tests, or before the app shell renders), calls fall through to the
 * native `Alert` unchanged.
 *
 * The visual variant (success / error / warning / info / confirm / danger) is
 * inferred from the title and buttons, or can be forced with `options.type`.
 */
import { Alert } from "react-native";
import { create } from "zustand";

export type AppAlertType = "success" | "error" | "warning" | "info" | "confirm" | "danger";

export interface AppAlertButton {
  text?: string;
  onPress?: (value?: string) => void | Promise<void>;
  style?: "default" | "cancel" | "destructive";
  isPreferred?: boolean;
}

export interface AppAlertOptions {
  cancelable?: boolean;
  onDismiss?: () => void;
  /** Force a visual variant instead of inferring it. */
  type?: AppAlertType;
  [key: string]: unknown;
}

export interface AppAlertRequest {
  id: number;
  kind: "alert" | "prompt";
  type: AppAlertType;
  title: string;
  message?: string;
  buttons: AppAlertButton[];
  cancelable: boolean;
  onDismiss?: () => void;
  defaultValue?: string;
  secureTextEntry?: boolean;
}

interface AppAlertState {
  hostCount: number;
  queue: AppAlertRequest[];
  push: (req: AppAlertRequest) => void;
  shift: () => void;
  registerHost: () => () => void;
}

export const useAppAlertStore = create<AppAlertState>((set) => ({
  hostCount: 0,
  queue: [],
  push: (req) => set((s) => ({ queue: [...s.queue, req] })),
  shift: () => set((s) => ({ queue: s.queue.slice(1) })),
  registerHost: () => {
    set((s) => ({ hostCount: s.hostCount + 1 }));
    return () => set((s) => ({ hostCount: Math.max(0, s.hostCount - 1) }));
  },
}));

let nextId = 1;

const ERROR_RE =
  /\b(error|fail(ed|ure)?|could ?n[o']t|cannot|can't|unable|not saved|not sent|denied)\b/i;
const SUCCESS_RE =
  /(success|submitted|saved|approved|verified|recorded|enrolled|registered|completed|sent|applied|requested|captured|created|updated|done|pre-filled|🎉|✅)/i;
const WARNING_RE =
  /(required|invalid|validation|missing|needed|warning|unavailable|not assigned|not uploaded|criteria|choose|complete the|unsaved|🔒)/i;

/** Pick the visual variant for an alert from its title and buttons. */
export function inferAlertType(title: string, buttons: AppAlertButton[]): AppAlertType {
  if (buttons.some((b) => b.style === "destructive")) return "danger";
  if (buttons.length > 1) return "confirm";
  const t = title ?? "";
  if (ERROR_RE.test(t)) return "error";
  if (WARNING_RE.test(t)) return "warning";
  if (SUCCESS_RE.test(t)) return "success";
  return "info";
}

const hasHost = () => useAppAlertStore.getState().hostCount > 0;

function alert(
  title: string,
  message?: string,
  buttons?: AppAlertButton[],
  options?: AppAlertOptions,
): void {
  if (!hasHost()) {
    // eslint-disable-next-line prefer-rest-params
    (Alert.alert as (...a: unknown[]) => void)(...(Array.from(arguments) as unknown[]));
    return;
  }
  const list = buttons && buttons.length > 0 ? buttons : [{ text: "OK" }];
  useAppAlertStore.getState().push({
    id: nextId++,
    kind: "alert",
    type: options?.type ?? inferAlertType(title, list),
    title: String(title ?? ""),
    message: message == null ? undefined : String(message),
    buttons: list,
    cancelable: options?.cancelable ?? false,
    onDismiss: options?.onDismiss,
  });
}

/**
 * Text-input prompt (same signature as `Alert.prompt`). Unlike the native one,
 * this also works on Android.
 */
function prompt(
  title: string,
  message?: string,
  callbackOrButtons?: ((text: string) => void) | AppAlertButton[],
  type?: "default" | "plain-text" | "secure-text" | "login-password",
  defaultValue?: string,
): void {
  if (!hasHost()) {
    Alert.prompt?.(title, message, callbackOrButtons as never, type as never, defaultValue);
    return;
  }
  const buttons: AppAlertButton[] =
    typeof callbackOrButtons === "function"
      ? [
          { text: "Cancel", style: "cancel" },
          { text: "OK", onPress: (v) => callbackOrButtons(v ?? "") },
        ]
      : callbackOrButtons && callbackOrButtons.length > 0
        ? callbackOrButtons
        : [{ text: "Cancel", style: "cancel" }, { text: "OK" }];
  useAppAlertStore.getState().push({
    id: nextId++,
    kind: "prompt",
    type: "info",
    title: String(title ?? ""),
    message: message == null ? undefined : String(message),
    buttons,
    cancelable: false,
    defaultValue,
    secureTextEntry: type === "secure-text",
  });
}

export const AppAlert = { alert, prompt };
