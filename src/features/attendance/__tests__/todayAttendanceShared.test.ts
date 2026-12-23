// P1-8: today's attendance is one shared query (home, punch sheet, DutyTrackerSync).
const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock("../../../api/client", () => ({
  apiClient: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a) },
}));
jest.mock("../tracker/attendanceTracker", () => ({
  onPunchIn: jest.fn(async () => undefined),
  onPunchOut: jest.fn(async () => undefined),
  syncDutyTracker: jest.fn(async () => undefined),
}));
jest.mock("../offline/offlinePunch", () => ({
  flushPunches: jest.fn(async () => undefined),
  hasPendingPunches: jest.fn(async () => false),
  isNetworkError: jest.fn(() => false),
  localToday: jest.fn(async () => undefined),
  queuePunch: jest.fn(async () => undefined),
  rememberToday: jest.fn(async () => undefined),
  isPendingSync: jest.fn(() => false),
}));

import { attendanceApi } from "../api/attendanceApi";
import { TODAY_ATTENDANCE_KEY, TODAY_SHARE_MS, fetchTodayAttendance } from "../api/todayAttendance";
import { queryClient } from "../../../shared/query/queryClient";

const IN = { id: 1, date: "2026-12-23", check_in_time: "2026-12-23T03:30:00Z", check_out_time: null };
const OUT = { ...IN, check_out_time: "2026-12-23T12:30:00Z" };

let resolveGet: ((v: unknown) => void) | null = null;
beforeEach(() => {
  queryClient.clear();
  mockGet.mockReset();
  mockPost.mockReset();
  mockGet.mockImplementation(() => new Promise((r) => (resolveGet = r)));
});

const todayCalls = () => mockGet.mock.calls.filter(([url]) => url === "/api/v1/attendance/today").length;

it("home + DutyTrackerSync at app start: ONE request, both get the answer", async () => {
  const home = fetchTodayAttendance();
  const tracker = fetchTodayAttendance({ fresh: true }); // joins the request already on its way
  await Promise.resolve();
  resolveGet?.({ data: IN });
  await expect(home).resolves.toEqual(IN);
  await expect(tracker).resolves.toEqual(IN);
  expect(todayCalls()).toBe(1);
});

it("the punch sheet opened right after: served from the shared answer", async () => {
  mockGet.mockResolvedValue({ data: IN });
  await fetchTodayAttendance();
  await expect(fetchTodayAttendance()).resolves.toEqual(IN);
  expect(todayCalls()).toBe(1);
});

it("fresh (foreground return, pull-to-refresh) always asks the server", async () => {
  mockGet.mockResolvedValue({ data: IN });
  await fetchTodayAttendance();
  await fetchTodayAttendance({ fresh: true });
  expect(todayCalls()).toBe(2);
});

it("older than the share window: asks again", async () => {
  mockGet.mockResolvedValue({ data: IN });
  const realNow = Date.now;
  await fetchTodayAttendance();
  Date.now = () => realNow() + TODAY_SHARE_MS + 1;
  try {
    await fetchTodayAttendance();
  } finally {
    Date.now = realNow;
  }
  expect(todayCalls()).toBe(2);
});

it("a punch-out is visible at once to every reader (never hidden behind the older answer)", async () => {
  mockGet.mockResolvedValue({ data: IN });
  await fetchTodayAttendance();
  mockPost.mockResolvedValue({ data: OUT });
  await attendanceApi.checkOut({ latitude: 1, longitude: 2 } as never);
  expect(queryClient.getQueryData(TODAY_ATTENDANCE_KEY)).toEqual(OUT);
  await expect(fetchTodayAttendance()).resolves.toEqual(OUT);
  expect(todayCalls()).toBe(1);
});

it("a punch-in is visible at once as well", async () => {
  mockPost.mockResolvedValue({ data: IN });
  await attendanceApi.checkIn({ latitude: 1, longitude: 2 } as never);
  await expect(fetchTodayAttendance()).resolves.toEqual(IN);
  expect(todayCalls()).toBe(0);
});

it("a failed read is not remembered: the next reader asks again (one attempt each, no silent retries)", async () => {
  mockGet.mockRejectedValueOnce(new Error("500"));
  await expect(fetchTodayAttendance()).rejects.toThrow("500");
  expect(todayCalls()).toBe(1);
  mockGet.mockResolvedValue({ data: IN });
  await expect(fetchTodayAttendance()).resolves.toEqual(IN);
  expect(todayCalls()).toBe(2);
});
