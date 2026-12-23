import { queryClient } from "../../../shared/query/queryClient";
import { TODAY_ATTENDANCE_KEY, attendanceApi, type LocalAttendance } from "./attendanceApi";

export { TODAY_ATTENDANCE_KEY };

/**
 * Today's attendance, shared by the home screen, the attendance (punch) sheet and DutyTrackerSync (P1-8).
 * Callers that ask at the same time share ONE request; an answer younger than TODAY_SHARE_MS is reused.
 * Punch-in / punch-out put their result straight into this cache (attendanceApi.checkIn / checkOut), so a fresh
 * punch is never hidden behind an older answer.
 */
export const TODAY_SHARE_MS = 15_000;

/** The query options used by every reader (one attempt, like the direct calls before). */
export const todayAttendanceQuery = {
  queryKey: TODAY_ATTENDANCE_KEY,
  queryFn: (): Promise<LocalAttendance | null> => attendanceApi.getToday(),
  staleTime: TODAY_SHARE_MS,
  retry: false,
} as const;

/**
 * Read today's attendance through the shared cache. `fresh: true` always asks the server (still joining a request
 * already on its way): used when the app returns to the foreground and after a punch.
 */
export function fetchTodayAttendance(opts: { fresh?: boolean } = {}): Promise<LocalAttendance | null> {
  return queryClient.fetchQuery({ ...todayAttendanceQuery, staleTime: opts.fresh ? 0 : TODAY_SHARE_MS });
}
