import { QueryObserver } from "@tanstack/react-query";
import { queryClient } from "../../../shared/query/queryClient";
import {
  FALLBACK_POLL_MS, NOTIFICATIONS_LIST_KEY, NOTIFICATION_SUMMARY_KEY, applyAllRead, applyLiveEvent, reconnectLiveNotifications,
  startLiveNotifications, stopLiveNotifications,
} from "../realtime/liveNotifications";
import type { SocketLike } from "../realtime/notificationSocket";
import { useAuthStore } from "../../auth/store";
import { secureStorage } from "../../../shared/services/secureStore";

const mockOrder: string[] = [];
jest.mock("../../auth/api/authApi", () => ({
  authApi: { logout: jest.fn(async () => void mockOrder.push("logout request")) },
}));
jest.mock("../../attendance/tracker/attendanceTracker", () => ({ onPunchOut: jest.fn(async () => undefined) }));

const flush = async () => {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
};

function connect() {
  const sockets: SocketLike[] = [];
  const start = () =>
    startLiveNotifications({
      url: "ws://test",
      getToken: async () => "token",
      recover: async () => undefined,
      createSocket: () => {
        const socket: SocketLike = {
          onopen: null, onmessage: null, onclose: null, onerror: null,
          send: () => undefined, close: () => void mockOrder.push("disconnected"),
        };
        sockets.push(socket);
        return socket;
      },
    });
  start();
  const say = (message: unknown) => sockets[sockets.length - 1].onmessage?.({ data: JSON.stringify(message) } as never);
  return { sockets, start, say };
}

/** A screen that shows the badge. */
function watchSummary(queryFn: () => Promise<{ unread_count: number; total_count: number }>) {
  return new QueryObserver(queryClient, { queryKey: NOTIFICATION_SUMMARY_KEY, queryFn, staleTime: 30_000 }).subscribe(() => undefined);
}

beforeEach(() => {
  jest.useFakeTimers();
  mockOrder.length = 0;
});
afterEach(() => {
  stopLiveNotifications();
  queryClient.clear();
  jest.useRealTimers();
});

const unread = () => queryClient.getQueryData<{ unread_count: number }>(NOTIFICATION_SUMMARY_KEY)?.unread_count;

it("mark all as read clears the badge and every unread dot at once", () => {
  queryClient.setQueryData(NOTIFICATION_SUMMARY_KEY, { unread_count: 60, total_count: 70 });
  queryClient.setQueryData(NOTIFICATIONS_LIST_KEY, [{ id: 1, is_read: false }, { id: 2, is_read: true }]);
  applyAllRead();
  expect(queryClient.getQueryData(NOTIFICATION_SUMMARY_KEY)).toEqual({ unread_count: 0, total_count: 70 });
  expect(queryClient.getQueryData(NOTIFICATIONS_LIST_KEY)).toEqual([{ id: 1, is_read: true }, { id: 2, is_read: true }]);
});

it("shows the new count at once and re-reads an open list", async () => {
  queryClient.setQueryData(NOTIFICATION_SUMMARY_KEY, { unread_count: 1, total_count: 7 });
  queryClient.setQueryData(NOTIFICATIONS_LIST_KEY, []);
  const live = connect();
  await flush();
  live.say({ event: "ready", unread_count: 1 });
  live.say({ event: "created", id: 3, type: "TASK", unread_count: 2 });
  expect(queryClient.getQueryData(NOTIFICATION_SUMMARY_KEY)).toEqual({ unread_count: 2, total_count: 7 });
  expect(queryClient.getQueryState(NOTIFICATIONS_LIST_KEY)?.isInvalidated).toBe(true);
});

it("does not let an older answer still under way replace a newer count", async () => {
  const answers: ((value: { unread_count: number; total_count: number }) => void)[] = [];
  const stop = watchSummary(() => new Promise((resolve) => answers.push(resolve)));
  await flush();
  applyLiveEvent({ event: "created", id: 1, type: "TASK", unread_count: 4 });
  await flush();
  expect(answers).toHaveLength(2); // asked again
  answers[0]({ unread_count: 3, total_count: 3 });
  await flush();
  expect(unread()).toBe(4);
  answers[1]({ unread_count: 4, total_count: 4 });
  await flush();
  expect(unread()).toBe(4);
  stop();
});

it("polls the badge only while there is no live connection", async () => {
  const queryFn = jest.fn(async () => ({ unread_count: 0, total_count: 0 }));
  const stop = watchSummary(queryFn);
  const live = connect();
  await flush();
  expect(queryFn).toHaveBeenCalledTimes(1);
  live.sockets[0].onclose?.({ code: 1006 } as never);
  jest.advanceTimersByTime(FALLBACK_POLL_MS);
  await flush();
  expect(queryFn).toHaveBeenCalledTimes(2);
  live.say({ event: "ready", unread_count: 0 });
  await flush();
  const calls = queryFn.mock.calls.length;
  for (let i = 0; i < 3; i += 1) {
    jest.advanceTimersByTime(FALLBACK_POLL_MS);
    live.say({ event: "ping" });
    await flush();
  }
  expect(queryFn).toHaveBeenCalledTimes(calls);
  stopLiveNotifications(); // in the background nothing runs at all
  jest.advanceTimersByTime(FALLBACK_POLL_MS * 5);
  await flush();
  expect(queryFn).toHaveBeenCalledTimes(calls);
  stop();
});

it("opens one connection however often it is started, and none after stop", async () => {
  const live = connect();
  live.start();
  await flush();
  expect(live.sockets).toHaveLength(1);
  stopLiveNotifications();
  reconnectLiveNotifications();
  await flush();
  expect(live.sockets).toHaveLength(1);
});

it("signing out disconnects before the logout request", async () => {
  jest.spyOn(secureStorage, "getRefreshToken").mockResolvedValue("refresh");
  connect();
  await flush();
  await useAuthStore.getState().logout();
  expect(mockOrder).toEqual(["disconnected", "logout request"]);
});
