/**
 * Runtime permissions: status, just-in-time requests with a plain-language explanation, and a shortcut
 * to the phone's settings when the user has permanently denied a permission.
 *
 * Permissions are requested only when a feature needs them (location at punch-in / visits, camera when
 * taking a visit photo, notifications at punch-in for the on-duty indicator), never all at launch.
 */
import { Linking, NativeModules, PermissionsAndroid, Platform } from "react-native";
import * as Location from "expo-location";
import { AppAlert } from "../components/alert";

export type PermissionKind = "location" | "camera" | "notifications";

/**
 * granted      allowed
 * limited      allowed, but only approximate location (precise location is needed)
 * undetermined never asked
 * denied       refused, but the app may ask again
 * blocked      refused permanently / switched off in settings: only the settings page can change it
 * unavailable  not supported on this platform or build
 */
export type PermissionState = "granted" | "limited" | "undetermined" | "denied" | "blocked" | "unavailable";

export interface PermissionInfo {
  kind: PermissionKind;
  state: PermissionState;
}

export const PERMISSION_TEXT: Record<PermissionKind, { title: string; why: string }> = {
  location: {
    title: "Location",
    why: "Used only when you punch in, punch out or record a visit, to confirm you are at the right place. Location is not tracked in the background.",
  },
  camera: {
    title: "Camera",
    why: "Used to take the photo you attach as proof of a customer visit.",
  },
  notifications: {
    title: "Notifications",
    why: "Shows an 'On duty' notification with your punch-in time while your attendance is active, so you always know you are punched in.",
  },
};

interface NativeTracker {
  areNotificationsEnabled(): Promise<boolean>;
  openNotificationSettings(): Promise<boolean>;
}
const nativeTracker: NativeTracker | undefined =
  Platform.OS === "android" ? (NativeModules?.AttendanceTracker as NativeTracker | undefined) : undefined;

// Loaded on demand so modules that only need location do not pull in the camera module.
const imagePicker = () => import("expo-image-picker");

const needsNotificationRuntimePermission = () => Platform.OS === "android" && Number(Platform.Version) >= 33;

function fromExpo(res: { granted: boolean; status: string; canAskAgain: boolean }): PermissionState {
  if (res.granted) return "granted";
  if (res.status === "undetermined") return "undetermined";
  return res.canAskAgain ? "denied" : "blocked";
}

export async function getPermissionInfo(kind: PermissionKind): Promise<PermissionInfo> {
  try {
    if (kind === "location") {
      const res = await Location.getForegroundPermissionsAsync();
      const state = fromExpo(res);
      if (state === "granted" && res.android?.accuracy === "coarse") return { kind, state: "limited" };
      return { kind, state };
    }
    if (kind === "camera") {
      return { kind, state: fromExpo(await (await imagePicker()).getCameraPermissionsAsync()) };
    }
    // notifications
    if (Platform.OS !== "android") return { kind, state: "unavailable" };
    const enabled = nativeTracker ? await nativeTracker.areNotificationsEnabled() : null;
    if (enabled === true) return { kind, state: "granted" };
    if (needsNotificationRuntimePermission()) {
      const granted = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
      // Permission granted but notifications switched off for the app: only settings can fix that.
      if (granted) return { kind, state: enabled === false ? "blocked" : "granted" };
      return { kind, state: "denied" };
    }
    // Android 12 and older have no runtime permission: off means switched off in settings.
    return { kind, state: enabled === false ? "blocked" : "granted" };
  } catch {
    return { kind, state: "unavailable" };
  }
}

/** Ask the system directly (no explanation). Returns the resulting state. */
async function systemRequest(kind: PermissionKind): Promise<PermissionState> {
  if (kind === "location") {
    const res = await Location.requestForegroundPermissionsAsync();
    const state = fromExpo(res);
    return state === "granted" && res.android?.accuracy === "coarse" ? "limited" : state;
  }
  if (kind === "camera") return fromExpo(await (await imagePicker()).requestCameraPermissionsAsync());
  if (!needsNotificationRuntimePermission()) return (await getPermissionInfo("notifications")).state;
  const res = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
  if (res === PermissionsAndroid.RESULTS.GRANTED) return (await getPermissionInfo("notifications")).state;
  return res === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN ? "blocked" : "denied";
}

/** Opens the most specific settings page for the permission. */
export async function openPermissionSettings(kind?: PermissionKind): Promise<void> {
  if (kind === "notifications" && nativeTracker) {
    if (await nativeTracker.openNotificationSettings().catch(() => false)) return;
  }
  await Linking.openSettings().catch(() => undefined);
}

function confirm(title: string, message: string, ok: string, cancel = "Not now"): Promise<boolean> {
  return new Promise((resolve) => {
    AppAlert.alert(
      title,
      message,
      [
        { text: cancel, style: "cancel", onPress: () => resolve(false) },
        { text: ok, onPress: () => resolve(true) },
      ],
      { type: "info", cancelable: false },
    );
  });
}

export interface EnsureOptions {
  /** Feature-specific sentence shown above the generic explanation, e.g. "To punch in, ...". */
  reason?: string;
  /** Show the explanation before the system dialog (default true). */
  explain?: boolean;
  /**
   * When permanently denied, offer to open the settings page (default true). Pass false when the caller
   * shows its own error message, so the user does not get two dialogs in a row.
   */
  settingsPrompt?: boolean;
}

/**
 * Make sure a permission is granted, asking the user at the moment the feature needs it.
 * Returns true when the feature may proceed. `limited` location counts as allowed (the server judges
 * accuracy), but the user is told that precise location gives better results.
 */
export async function ensurePermission(kind: PermissionKind, opts: EnsureOptions = {}): Promise<boolean> {
  const { reason, explain = true, settingsPrompt = true } = opts;
  const text = PERMISSION_TEXT[kind];
  const body = [reason, text.why].filter(Boolean).join("\n\n");
  let { state } = await getPermissionInfo(kind);
  // "unavailable" = status could not be read: let the feature try; its own call reports a real failure.
  if (state === "granted" || state === "limited" || state === "unavailable") return true;

  if (state === "undetermined" || state === "denied") {
    if (explain && !(await confirm(`Allow ${text.title}`, body, "Continue"))) return false;
    state = await systemRequest(kind);
    if (state === "granted" || state === "limited") return true;
    if (state !== "blocked") return false;
  }

  // blocked: only the settings page can change it
  if (!settingsPrompt) return false;
  if (await confirm(`${text.title} access is off`, `${body}\n\nTurn it on in your phone settings.`, "Open Settings")) {
    await openPermissionSettings(kind);
  }
  return false;
}

/** Location services (GPS) switched on at the device level. Offers Android's "turn on location" dialog. */
export async function ensureLocationServices(): Promise<boolean> {
  try {
    if (await Location.hasServicesEnabledAsync()) return true;
    if (Platform.OS === "android") {
      await Location.enableNetworkProviderAsync(); // system dialog; rejects if the user declines
      return Location.hasServicesEnabledAsync();
    }
  } catch {
    // declined or not supported
  }
  return false;
}
