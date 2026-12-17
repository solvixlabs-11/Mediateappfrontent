const native = {
  start: jest.fn().mockResolvedValue(true),
  stop: jest.fn().mockResolvedValue(true),
  getStatus: jest.fn().mockResolvedValue({ running: true, active: true, punchInMs: 0, notificationsEnabled: true }),
};

jest.mock("react-native", () => ({ Platform: { OS: "android", Version: 34 }, NativeModules: { AttendanceTracker: native } }));
jest.mock("../../../../shared/permissions/permissions", () => ({ ensurePermission: jest.fn().mockResolvedValue(true) }));

import { ensurePermission } from "../../../../shared/permissions/permissions";
import {
  __resetDutyTrackerForTests,
  isDutyActive,
  onPunchIn,
  onPunchOut,
  punchInMillis,
  refreshDutyNotification,
  syncDutyTracker,
} from "../attendanceTracker";

const IN = "2026-12-16T03:45:00"; // naive UTC from the API = 09:15 IST
const IN_MS = Date.parse("2026-12-16T03:45:00Z");

describe("duty tracker", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    __resetDutyTrackerForTests();
  });

  it("treats a record as active only between punch-in and punch-out", () => {
    expect(isDutyActive(null)).toBe(false);
    expect(isDutyActive({ check_in_time: IN })).toBe(true);
    expect(isDutyActive({ check_in_time: IN, check_out_time: "2026-12-16T12:00:00" })).toBe(false);
    expect(punchInMillis({ check_in_time: IN })).toBe(IN_MS);
  });

  it("punch-in asks for notifications (with a reason) and starts with the server's punch-in time", async () => {
    await onPunchIn({ check_in_time: IN });
    expect(ensurePermission).toHaveBeenCalledWith("notifications", expect.objectContaining({ reason: expect.any(String) }));
    expect(native.start).toHaveBeenCalledWith(IN_MS, expect.any(String), null);
  });

  it("still starts when the notification permission is refused (service runs, notification hidden)", async () => {
    (ensurePermission as jest.Mock).mockResolvedValueOnce(false);
    await onPunchIn({ check_in_time: IN });
    expect(native.start).toHaveBeenCalled();
  });

  it("punch-out stops the service", async () => {
    await onPunchOut();
    expect(native.stop).toHaveBeenCalledTimes(1);
  });

  it("sync starts/stops to match the server and does not prompt", async () => {
    await syncDutyTracker({ check_in_time: IN });
    expect(native.start).toHaveBeenCalledTimes(1);
    await syncDutyTracker({ check_in_time: IN }); // same state, service running: no new native start
    expect(native.start).toHaveBeenCalledTimes(1);
    await syncDutyTracker({ check_in_time: IN, check_out_time: "2026-12-16T12:00:00" });
    expect(native.stop).toHaveBeenCalledTimes(1);
    await syncDutyTracker(null); // already off
    expect(native.stop).toHaveBeenCalledTimes(1);
    expect(ensurePermission).not.toHaveBeenCalled();
  });

  it("restarts on sync when the system killed the service", async () => {
    await syncDutyTracker({ check_in_time: IN });
    native.getStatus.mockResolvedValueOnce({ running: false, active: true, punchInMs: IN_MS, notificationsEnabled: true });
    await syncDutyTracker({ check_in_time: IN });
    expect(native.start).toHaveBeenCalledTimes(2);
  });

  it("reposts when notifications were switched on after the indicator started", async () => {
    native.getStatus.mockResolvedValueOnce({ running: true, active: true, punchInMs: IN_MS, notificationsEnabled: false }); // after start
    await syncDutyTracker({ check_in_time: IN });
    expect(native.start).toHaveBeenCalledTimes(1);
    // user allowed notifications; service still running
    native.getStatus.mockResolvedValueOnce({ running: true, active: true, punchInMs: IN_MS, notificationsEnabled: true });
    await syncDutyTracker({ check_in_time: IN });
    expect(native.start).toHaveBeenCalledTimes(2);
  });

  it("refreshDutyNotification reposts from the natively saved punch-in time", async () => {
    native.getStatus.mockResolvedValueOnce({ running: true, active: true, punchInMs: IN_MS, notificationsEnabled: true });
    await refreshDutyNotification();
    expect(native.start).toHaveBeenCalledWith(IN_MS, expect.any(String), null);
  });

  it("never throws into the attendance flow", async () => {
    native.start.mockRejectedValueOnce(new Error("boom"));
    const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
    await expect(onPunchIn({ check_in_time: IN })).resolves.toBeUndefined();
    native.stop.mockRejectedValueOnce(new Error("boom"));
    await expect(onPunchOut()).resolves.toBeUndefined();
    warn.mockRestore();
  });
});
