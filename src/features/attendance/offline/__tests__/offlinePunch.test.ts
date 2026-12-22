/** Offline punches: saved on the phone, shown as pending, sent in order with the boot-clock wait. */
type Item = {
  id: number;
  client_uuid: string;
  action_type: string;
  endpoint: string;
  method: string;
  payload: string | null;
  created_at: string;
  status: string;
  attempts: number;
  last_error: string | null;
};

const store: { items: Item[]; kv: Record<string, unknown> } = { items: [], kv: {} };
let clock: { elapsedMs: number; bootCount: number } | null = { elapsedMs: 1_000, bootCount: 7 };

jest.mock("../../../../shared/services/outbox", () => ({
  outboxService: {
    add: jest.fn(async (i: { client_uuid: string; action_type: string; endpoint: string; method: string; payload?: unknown }) => {
      store.items.push({
        id: store.items.length + 1, client_uuid: i.client_uuid, action_type: i.action_type, endpoint: i.endpoint,
        method: i.method, payload: JSON.stringify(i.payload), created_at: "", status: "PENDING", attempts: 0, last_error: null,
      });
    }),
    getPending: jest.fn(async () => store.items.filter((i) => i.status === "PENDING")),
    markApplied: jest.fn(async (id: number) => { store.items[id - 1].status = "APPLIED"; }),
    markFailed: jest.fn(async (id: number) => { store.items[id - 1].attempts += 1; }),
    markRejected: jest.fn(async (id: number) => { store.items[id - 1].status = "REJECTED"; }),
  },
}));
jest.mock("../../../../shared/services/localKv", () => ({
  localKv: {
    get: jest.fn(async (k: string) => store.kv[k] ?? null),
    set: jest.fn(async (k: string, v: unknown) => { store.kv[k] = v; }),
    remove: jest.fn(async (k: string) => { delete store.kv[k]; }),
  },
}));
jest.mock("../../../../shared/security/deviceSecurity", () => ({ getDeviceClock: jest.fn(async () => clock) }));
jest.mock("../../../../api/client", () => ({ apiClient: { post: jest.fn() } }));
let mockSignedInUserId: number | undefined = 7;
jest.mock("../../../auth/store", () => ({
  useAuthStore: { getState: () => ({ user: mockSignedInUserId ? { id: mockSignedInUserId } : null, lockedProfile: null }) },
}));

import { apiClient } from "../../../../api/client";
import {
  flushPunches,
  hasPendingPunches,
  isNetworkError,
  isPendingSync,
  localDay,
  localToday,
  queuePunch,
  rememberToday,
} from "../offlinePunch";

const post = apiClient.post as jest.Mock;
const netErr = Object.assign(new Error("Network Error"), { isAxiosError: true });
const httpErr = (status: number, detail = "no") => Object.assign(new Error("x"), { isAxiosError: true, response: { status, data: { detail } } });
const GPS = { latitude: 23.02, longitude: 72.57 };

describe("offline punches", () => {
  beforeEach(() => {
    store.items = [];
    store.kv = {};
    clock = { elapsedMs: 1_000, bootCount: 7 };
    mockSignedInUserId = 7;
    post.mockReset();
  });

  it("never sends or shows another user's saved punch; sends it once its owner signs in again", async () => {
    await queuePunch("ATTENDANCE_IN", GPS); // made by user 7, offline
    await rememberToday(null);
    mockSignedInUserId = 8; // user 7 logged out, user 8 signed in on the same phone
    post.mockResolvedValue({ data: { date: localDay(), check_in_time: "x" } });
    expect(await hasPendingPunches()).toBe(false);
    expect(await localToday()).toBeUndefined(); // user 7's punch and day are not shown to user 8
    await flushPunches();
    expect(post).not.toHaveBeenCalled();
    expect(store.items[0].status).toBe("PENDING"); // kept for its owner
    mockSignedInUserId = 7;
    await flushPunches();
    expect(post).toHaveBeenCalledTimes(1);
    expect(store.items[0].status).toBe("APPLIED");
  });

  it("treats punches saved by older app versions (no owner) as the current user's", async () => {
    store.items.push({
      id: 1, client_uuid: "legacy", action_type: "ATTENDANCE_IN", endpoint: "/api/v1/attendance/check-in", method: "POST",
      payload: JSON.stringify({ request: GPS, day: localDay(), at: new Date().toISOString(), wallMs: Date.now(), clock: null }),
      created_at: "", status: "PENDING", attempts: 0, last_error: null,
    });
    expect(await hasPendingPunches()).toBe(true);
  });

  it("recognises network failures but not server answers", () => {
    expect(isNetworkError(netErr)).toBe(true);
    expect(isNetworkError({ code: "ECONNABORTED" })).toBe(true);
    expect(isNetworkError(httpErr(500))).toBe(false);
    expect(isNetworkError(new Error("boom"))).toBe(false);
  });

  it("shows a queued punch-in as today's pending record", async () => {
    expect(await localToday()).toBeUndefined(); // knows nothing yet
    await rememberToday(null);
    expect(await localToday()).toBeNull(); // knows there is no attendance yet
    await queuePunch("ATTENDANCE_IN", GPS);
    const rec = await localToday();
    expect(rec?.date).toBe(localDay());
    expect(rec?.check_in_time).toBeTruthy();
    expect(isPendingSync(rec)).toBe(true);
    expect(await hasPendingPunches()).toBe(true);
  });

  it("sends punches in order with the boot-clock wait and a stable client_uuid", async () => {
    await queuePunch("ATTENDANCE_IN", GPS);
    await queuePunch("ATTENDANCE_OUT", GPS);
    clock = { elapsedMs: 61_000, bootCount: 7 };
    post.mockResolvedValue({ data: { date: localDay(), check_in_time: "x" } });
    await flushPunches();
    expect(post).toHaveBeenCalledTimes(2);
    expect(post.mock.calls[0][0]).toBe("/api/v1/attendance/check-in");
    expect(post.mock.calls[1][0]).toBe("/api/v1/attendance/check-out");
    const body = post.mock.calls[0][1];
    expect(body).toMatchObject({ ...GPS, client_uuid: store.items[0].client_uuid, offline: { queued_ms: 60_000, clock_trusted: true } });
    expect(await hasPendingPunches()).toBe(false);
  });

  it("falls back to the phone clock (untrusted) after a restart", async () => {
    await queuePunch("ATTENDANCE_IN", GPS);
    clock = { elapsedMs: 500, bootCount: 8 };
    post.mockResolvedValue({ data: null });
    await flushPunches();
    expect(post.mock.calls[0][1].offline.clock_trusted).toBe(false);
  });

  it("stops at a network failure and keeps the order for the next try", async () => {
    await queuePunch("ATTENDANCE_IN", GPS);
    await queuePunch("ATTENDANCE_OUT", GPS);
    post.mockRejectedValueOnce(netErr);
    await flushPunches();
    expect(post).toHaveBeenCalledTimes(1);
    expect(store.items.map((i) => i.status)).toEqual(["PENDING", "PENDING"]);
  });

  it("keeps a refused punch for the record but never resends it; a duplicate punch-in counts as done", async () => {
    await queuePunch("ATTENDANCE_IN", GPS);
    await queuePunch("ATTENDANCE_OUT", GPS);
    post.mockRejectedValueOnce(httpErr(409)).mockRejectedValueOnce(httpErr(422, "too old"));
    await flushPunches();
    expect(store.items.map((i) => i.status)).toEqual(["APPLIED", "REJECTED"]);
    await flushPunches();
    expect(post).toHaveBeenCalledTimes(2);
  });

  it("keeps a punch-in waiting while yesterday's punch-out is pending, then sends it", async () => {
    await queuePunch("ATTENDANCE_IN", GPS);
    const pendingYesterday = Object.assign(new Error("x"), {
      isAxiosError: true,
      response: { status: 409, headers: { "x-error-code": "PREVIOUS_PUNCH_OUT_PENDING" }, data: { detail: "pending" } },
    });
    post.mockRejectedValueOnce(pendingYesterday);
    await flushPunches();
    expect(store.items[0].status).toBe("PENDING"); // not dropped, not marked done
    post.mockResolvedValueOnce({ data: null });
    await flushPunches();
    expect(store.items[0].status).toBe("APPLIED");
  });
});
