/**
 * "On duty" indicator: an Android foreground service with an ongoing notification showing the punch-in time
 * and a live elapsed-time counter (rendered by the system, so no periodic work and no location use).
 *
 * The server's attendance record is the single source of truth:
 *  - started after a successful punch-in,
 *  - stopped after a successful punch-out (or logout),
 *  - re-synced whenever today's attendance is fetched (app start, refresh), which also repairs the state
 *    after a reboot, an app update, or a punch-out on another screen.
 * Every call is best-effort: the indicator must never break or delay attendance itself.
 */
import { NativeModules, Platform } from "react-native";
import { parseUtcDate } from "../../../shared/utils/date";
import { ensurePermission } from "../../../shared/permissions/permissions";

export interface DutyRecord {
  check_in_time?: string | null;
  check_out_time?: string | null;
}

export interface TrackerStatus {
  available: boolean;
  running: boolean;
  active: boolean;
  punchInMs: number;
  notificationsEnabled: boolean;
}

interface NativeTracker {
  start(punchInMs: number, title: string | null, subtitle: string | null): Promise<boolean>;
  stop(): Promise<boolean>;
  getStatus(): Promise<Omit<TrackerStatus, "available">>;
}

const native: NativeTracker | undefined =
  Platform.OS === "android" ? (NativeModules?.AttendanceTracker as NativeTracker | undefined) : undefined;

export const dutyTrackerAvailable = (): boolean => Boolean(native);

export const DUTY_TITLE = "You're on duty";

/** Attendance is "active" between a punch-in and a punch-out. */
export function isDutyActive(record: DutyRecord | null | undefined): boolean {
  return Boolean(record?.check_in_time) && !record?.check_out_time;
}

export function punchInMillis(record: DutyRecord | null | undefined): number | null {
  return parseUtcDate(record?.check_in_time ?? null)?.getTime() ?? null;
}

// The last state pushed to the native side, to avoid redundant native calls on every refresh.
let lastSynced: string | null = null;
// Whether notifications were visible when the indicator was last posted. Android does not show a running
// foreground service's notification retroactively when the permission is granted later, so a change here
// means the notification must be posted again.
let lastNotificationsEnabled: boolean | null = null;

async function start(record: DutyRecord): Promise<void> {
  const ms = punchInMillis(record);
  if (!native || ms == null) return;
  const key = `on:${ms}`;
  if (lastSynced === key) {
    // Already started in this session; repost only if the service was killed or notifications were
    // switched on/off since the last post.
    const s = await native.getStatus().catch(() => null);
    if (s?.running && s.notificationsEnabled === lastNotificationsEnabled) return;
  }
  await native.start(ms, DUTY_TITLE, null);
  lastSynced = key;
  lastNotificationsEnabled = (await native.getStatus().catch(() => null))?.notificationsEnabled ?? null;
}

/**
 * Post the indicator again if duty is active (e.g. right after the user allowed notifications).
 * Uses the punch-in time saved by the native service, so no network call is needed.
 */
export async function refreshDutyNotification(): Promise<void> {
  if (!native) return;
  try {
    const s = await native.getStatus();
    if (!s.active || !s.punchInMs) return;
    await native.start(s.punchInMs, DUTY_TITLE, null);
    lastSynced = `on:${s.punchInMs}`;
    lastNotificationsEnabled = (await native.getStatus().catch(() => null))?.notificationsEnabled ?? null;
  } catch (e) {
    console.warn("[duty-tracker] refresh failed", e);
  }
}

async function stop(): Promise<void> {
  if (!native) return;
  if (lastSynced === "off") return;
  await native.stop();
  lastSynced = "off";
}

/** After a successful punch-in: ask for notification permission (explained once, at this moment) and start. */
export async function onPunchIn(record: DutyRecord): Promise<void> {
  if (!native || !isDutyActive(record)) return;
  try {
    await ensurePermission("notifications", {
      reason: "You are punched in.",
    });
  } catch {
    // The service still runs without the permission; only its notification is hidden.
  }
  try {
    lastSynced = null;
    await start(record);
  } catch (e) {
    console.warn("[duty-tracker] start failed", e);
  }
}

/** After a successful punch-out (or logout): stop the service and remove the notification. */
export async function onPunchOut(): Promise<void> {
  try {
    lastSynced = null;
    await stop();
  } catch (e) {
    console.warn("[duty-tracker] stop failed", e);
  }
}

/** Make the indicator match the server's view of today's attendance. Never prompts the user. */
export async function syncDutyTracker(record: DutyRecord | null | undefined): Promise<void> {
  try {
    if (isDutyActive(record)) await start(record as DutyRecord);
    else await stop();
  } catch (e) {
    console.warn("[duty-tracker] sync failed", e);
  }
}

export async function getDutyTrackerStatus(): Promise<TrackerStatus> {
  if (!native) return { available: false, running: false, active: false, punchInMs: 0, notificationsEnabled: false };
  try {
    return { ...(await native.getStatus()), available: true };
  } catch {
    return { available: true, running: false, active: false, punchInMs: 0, notificationsEnabled: false };
  }
}

/** Test hook. */
export function __resetDutyTrackerForTests(): void {
  lastSynced = null;
  lastNotificationsEnabled = null;
}
