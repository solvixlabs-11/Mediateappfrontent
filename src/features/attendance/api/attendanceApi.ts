import { apiClient } from "../../../api/client";
import { components } from "../../../api/schema";
import { onPunchIn, onPunchOut, syncDutyTracker } from "../tracker/attendanceTracker";

export type AttendanceDto = components["schemas"]["AttendanceResponse"];
export type AttendanceCheckInRequest = components["schemas"]["AttendanceCheckInRequest"];
export type AttendanceCheckOutRequest = components["schemas"]["AttendanceCheckOutRequest"];

export const attendanceApi = {
  getToday: async (): Promise<AttendanceDto | null> => {
    const res = await apiClient.get<AttendanceDto | null>("/api/v1/attendance/today");
    // Keep the "On duty" indicator in step with the server (fire-and-forget, never blocks the caller).
    void syncDutyTracker(res.data);
    return res.data;
  },

  checkIn: async (data: AttendanceCheckInRequest): Promise<AttendanceDto> => {
    const res = await apiClient.post<AttendanceDto>("/api/v1/attendance/check-in", data);
    void onPunchIn(res.data);
    return res.data;
  },

  checkOut: async (data: AttendanceCheckOutRequest): Promise<AttendanceDto> => {
    const res = await apiClient.post<AttendanceDto>("/api/v1/attendance/check-out", data);
    // Only a successful punch-out stops the indicator; a failed request leaves it running.
    void onPunchOut();
    return res.data;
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

