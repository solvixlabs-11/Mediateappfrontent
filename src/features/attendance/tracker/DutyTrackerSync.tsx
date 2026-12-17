import { useEffect } from "react";
import { AppState } from "react-native";
import { attendanceApi } from "../api/attendanceApi";
import { dutyTrackerAvailable } from "./attendanceTracker";

/**
 * Re-syncs the "On duty" indicator with the server when the app starts and returns to the foreground
 * (attendanceApi.getToday() updates the indicator as a side effect). Repairs the state after a reboot,
 * an app update, a missed punch-out on another screen, or a new day. Renders nothing.
 */
export function DutyTrackerSync(): null {
  useEffect(() => {
    if (!dutyTrackerAvailable()) return;
    const sync = () => {
      attendanceApi.getToday().catch(() => undefined); // offline: keep the current state
    };
    sync();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") sync();
    });
    return () => sub.remove();
  }, []);
  return null;
}
