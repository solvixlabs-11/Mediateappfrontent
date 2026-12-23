import { useEffect } from "react";
import { AppState } from "react-native";
import { fetchTodayAttendance } from "../api/todayAttendance";
import { dutyTrackerAvailable } from "./attendanceTracker";

/**
 * Re-syncs the "On duty" indicator with the server when the app starts and returns to the foreground
 * (attendanceApi.getToday() updates the indicator as a side effect). Repairs the state after a reboot,
 * an app update, a missed punch-out on another screen, or a new day. Renders nothing.
 * Reads through the shared "today" cache: always a fresh answer, but one request when the home screen asks at
 * the same moment (app start).
 */
export function DutyTrackerSync(): null {
  useEffect(() => {
    if (!dutyTrackerAvailable()) return;
    const sync = () => {
      fetchTodayAttendance({ fresh: true }).catch(() => undefined); // offline: keep the current state
    };
    sync();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") sync();
    });
    return () => sub.remove();
  }, []);
  return null;
}
