/**
 * Offline punch-in / punch-out.
 *
 * When the server cannot be reached, a punch is saved in the phone's outbox (SQLite) and sent later, in order,
 * the next time attendance is loaded (`attendanceApi.getToday`, which runs on app start and on return to the
 * foreground). The server decides the real time of the punch: it takes "server time minus how long the punch
 * waited", measured with the phone's boot clock that the user cannot change. If the phone restarted meanwhile,
 * the wait comes from the phone's own clock and the server flags the punch for review.
 *
 * While a punch waits, the app shows the phone's view of today (`localToday`) with `pending_sync: true`.
 */
import { apiClient } from "../../../api/client";
import type { components } from "../../../api/schema";
import { localKv } from "../../../shared/services/localKv";
import { outboxService, type OutboxItem } from "../../../shared/services/outbox";
import { getDeviceClock, type DeviceClock } from "../../../shared/security/deviceSecurity";
import { useAuthStore } from "../../auth/store";

type AttendanceDto = components["schemas"]["AttendanceResponse"];

/** A server record, or the phone's view of it while a punch is waiting to be sent. */
export type LocalAttendance = AttendanceDto & { pending_sync?: boolean };

export type PunchKind = "ATTENDANCE_IN" | "ATTENDANCE_OUT";

export const OFFLINE_SAVED_MESSAGE =
  "No internet connection. Your punch is saved on this phone with the time you made it, and will be sent automatically when you are back online.";

const ENDPOINT: Record<PunchKind, string> = {
  ATTENDANCE_IN: "/api/v1/attendance/check-in",
  ATTENDANCE_OUT: "/api/v1/attendance/check-out",
};
const TODAY_KEY = "attendance_today";

interface QueuedPayload {
  request: Record<string, unknown>;
  day: string; // phone-local date the punch was made
  at: string; // ISO time the punch was made (phone clock, shown while waiting)
  wallMs: number;
  clock: DeviceClock | null;
  /** User who made the punch. Absent on punches saved by older app versions (treated as the current user's). */
  ownerId?: number;
}

interface RememberedDay {
  day: string;
  record: AttendanceDto | null;
  ownerId?: number;
}

/**
 * The signed-in user (or the one whose MPIN screen is showing). Saved punches and the remembered day belong to
 * the user who made them: after a logout and another user's sign-in on the same phone, they must never be sent
 * or shown under the new user's account.
 */
function currentUserId(): number | undefined {
  const s = useAuthStore.getState();
  return s.user?.id ?? s.lockedProfile?.id ?? undefined;
}

/** Legacy entries without an owner count as the current user's (the behaviour before owners were recorded). */
function ownedByCurrentUser(ownerId: number | undefined): boolean {
  return ownerId === undefined || ownerId === currentUserId();
}

export function isPendingSync(record: LocalAttendance | null | undefined): boolean {
  return Boolean(record?.pending_sync);
}

/** True when the request never got an answer from the server (no network, server down, timeout). */
export function isNetworkError(err: unknown): boolean {
  const e = err as { response?: unknown; message?: string; code?: string; isAxiosError?: boolean } | null;
  if (!e || e.response) return false;
  return (
    e.isAxiosError === true ||
    e.message === "Network Error" ||
    e.code === "ERR_NETWORK" ||
    e.code === "ECONNABORTED" ||
    e.code === "ETIMEDOUT"
  );
}

export function localDay(date: Date = new Date()): string {
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${m}-${d}`;
}

function newUuid(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

/** Remember the server's answer for today, so the app can show it without network. */
export async function rememberToday(record: AttendanceDto | null | undefined): Promise<void> {
  try {
    const day = record?.date ?? localDay();
    if (day !== localDay()) return; // only today's record is useful offline
    await localKv.set(TODAY_KEY, { day, record: record ?? null, ownerId: currentUserId() } satisfies RememberedDay);
  } catch {
    // best effort
  }
}

/** Save a punch that could not be sent. */
export async function queuePunch(kind: PunchKind, request: object): Promise<void> {
  const now = new Date();
  const payload: QueuedPayload = {
    request: { ...(request as Record<string, unknown>) },
    day: localDay(now),
    at: now.toISOString(),
    wallMs: now.getTime(),
    clock: await getDeviceClock(),
    ownerId: currentUserId(),
  };
  await outboxService.add({
    client_uuid: newUuid(),
    action_type: kind,
    endpoint: ENDPOINT[kind],
    method: "POST",
    payload,
  });
}

/** The current user's waiting punches. Another user's stay saved, untouched, until that user signs in again. */
async function pendingPunches(): Promise<OutboxItem[]> {
  const items = await outboxService.getPending();
  return items.filter(
    (i) =>
      (i.action_type === "ATTENDANCE_IN" || i.action_type === "ATTENDANCE_OUT") &&
      ownedByCurrentUser(parse(i)?.ownerId)
  );
}

export async function hasPendingPunches(): Promise<boolean> {
  try {
    return (await pendingPunches()).length > 0;
  } catch {
    return false;
  }
}

function parse(item: OutboxItem): QueuedPayload | null {
  try {
    return item.payload ? (JSON.parse(item.payload) as QueuedPayload) : null;
  } catch {
    return null;
  }
}

/** How long the punch waited, from the boot clock when the phone did not restart, else from the phone clock. */
async function offlineInfo(p: QueuedPayload): Promise<{ queued_ms: number; clock_trusted: boolean }> {
  const now = await getDeviceClock();
  if (p.clock && now && p.clock.bootCount === now.bootCount && now.elapsedMs >= p.clock.elapsedMs) {
    return { queued_ms: Math.round(now.elapsedMs - p.clock.elapsedMs), clock_trusted: true };
  }
  return { queued_ms: Math.max(0, Date.now() - p.wallMs), clock_trusted: false };
}

let flushing: Promise<void> | null = null;

/** Send waiting punches in order. Stops at the first network failure; a refused punch is kept but not resent. */
export function flushPunches(): Promise<void> {
  if (!flushing) {
    flushing = (async () => {
      for (const item of await pendingPunches()) {
        const p = parse(item);
        if (!p) {
          await outboxService.markRejected(item.id, "Unreadable saved punch");
          continue;
        }
        try {
          const body = { ...p.request, client_uuid: item.client_uuid, offline: await offlineInfo(p) };
          const res = await apiClient.post<AttendanceDto>(item.endpoint, body);
          await outboxService.markApplied(item.id);
          await rememberToday(res.data);
        } catch (err) {
          if (isNetworkError(err)) {
            await outboxService.markFailed(item.id, "network");
            return; // still offline: keep the order, try again later
          }
          const response = (err as { response?: { status?: number; headers?: Record<string, string> } }).response;
          const status = response?.status ?? 0;
          if (response?.headers?.["x-error-code"] === "PREVIOUS_PUNCH_OUT_PENDING") {
            // Yesterday must be punched out first (the app asks for it); keep this punch-in and retry after.
            await outboxService.markFailed(item.id, "previous punch-out pending");
            return;
          }
          if (status >= 500) {
            await outboxService.markFailed(item.id, `server ${status}`);
            return;
          }
          if (status === 409 && item.action_type === "ATTENDANCE_IN") {
            // The server already has today's punch-in (e.g. the first try did arrive): nothing left to send.
            await outboxService.markApplied(item.id);
            continue;
          }
          const detail = (err as { response?: { data?: { detail?: unknown } } }).response?.data?.detail;
          await outboxService.markRejected(item.id, typeof detail === "string" ? detail : `refused ${status}`);
        }
      }
    })().finally(() => {
      flushing = null;
    });
  }
  return flushing;
}

/**
 * The phone's view of today: the last server answer plus punches still waiting.
 * `undefined` when the phone knows nothing about today; `null` when it knows there is no attendance yet.
 */
export async function localToday(): Promise<LocalAttendance | null | undefined> {
  const today = localDay();
  const remembered = await localKv.get<RememberedDay>(TODAY_KEY);
  let record: LocalAttendance | null | undefined =
    remembered?.day === today && ownedByCurrentUser(remembered.ownerId) ? remembered.record : undefined;
  for (const item of await pendingPunches()) {
    const p = parse(item);
    if (!p || p.day !== today) continue;
    const base: LocalAttendance =
      record ??
      ({
        id: 0,
        user_id: 0,
        date: today,
        status: "PRESENT",
        check_in_mock_flag: false,
        check_out_mock_flag: false,
      } as unknown as LocalAttendance);
    record =
      item.action_type === "ATTENDANCE_IN"
        ? { ...base, check_in_time: base.check_in_time ?? p.at, pending_sync: true }
        : { ...base, check_out_time: p.at, pending_sync: true };
  }
  return record;
}
