import { apiClient } from "../../../api/client";
import { components } from "../../../api/schema";
import { onPunchIn, onPunchOut, syncDutyTracker } from "../tracker/attendanceTracker";
import {
  flushPunches,
  hasPendingPunches,
  isNetworkError,
  localToday,
  queuePunch,
  rememberToday,
  type LocalAttendance,
} from "../offline/offlinePunch";

export type { LocalAttendance } from "../offline/offlinePunch";
export { isPendingSync } from "../offline/offlinePunch";

export type AttendanceDto = components["schemas"]["AttendanceResponse"];
export type AttendanceCheckInRequest = components["schemas"]["AttendanceCheckInRequest"];
export type AttendanceCheckOutRequest = components["schemas"]["AttendanceCheckOutRequest"];

/**
 * Punches work without network: on a network failure the punch is saved on the phone and sent later
 * (see offline/offlinePunch.ts). The returned record then has `pending_sync: true`.
 */
export const attendanceApi = {
  getToday: async (): Promise<LocalAttendance | null> => {
    // Send waiting punches first, so the server's answer already includes them.
    if (await hasPendingPunches()) await flushPunches().catch(() => undefined);
    try {
      const res = await apiClient.get<AttendanceDto | null>("/api/v1/attendance/today");
      void rememberToday(res.data);
      // A punch that still could not be sent is not in the server's answer: show the phone's view instead.
      const local = (await hasPendingPunches()) ? await localToday() : undefined;
      const record = local ?? res.data;
      // Keep the "On duty" indicator in step (fire-and-forget, never blocks the caller).
      void syncDutyTracker(record);
      return record;
    } catch (err) {
      if (!isNetworkError(err)) throw err;
      const local = await localToday().catch(() => undefined);
      if (local === undefined) throw err; // the phone knows nothing about today: keep the old behaviour
      void syncDutyTracker(local);
      return local;
    }
  },

  checkIn: async (data: AttendanceCheckInRequest): Promise<LocalAttendance> => {
    try {
      const res = await apiClient.post<AttendanceDto>("/api/v1/attendance/check-in", data);
      void rememberToday(res.data);
      void onPunchIn(res.data);
      return res.data;
    } catch (err) {
      if (!isNetworkError(err)) throw err;
      await queuePunch("ATTENDANCE_IN", data);
      const local = (await localToday()) as LocalAttendance;
      void onPunchIn(local);
      return local;
    }
  },

  checkOut: async (data: AttendanceCheckOutRequest): Promise<LocalAttendance> => {
    try {
      const res = await apiClient.post<AttendanceDto>("/api/v1/attendance/check-out", data);
      void rememberToday(res.data);
      // Only a successful punch-out stops the indicator; a failed request leaves it running.
      void onPunchOut();
      return res.data;
    } catch (err) {
      if (!isNetworkError(err)) throw err;
      await queuePunch("ATTENDANCE_OUT", data);
      const local = (await localToday()) as LocalAttendance;
      void onPunchOut();
      return local;
    }
  },

  getHistory: async (params?: {
    start_date?: string;
    end_date?: string;
    user_id?: number;
    limit?: number;
  }): Promise<AttendanceDto[]> => {
    const res = await apiClient.get<AttendanceDto[]>("/api/v1/attendance/history", { params });
    return res.data;
  },
};

