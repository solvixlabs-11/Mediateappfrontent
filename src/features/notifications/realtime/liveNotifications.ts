import { queryClient } from "../../../shared/query/queryClient";
import { NotificationSocket, type LiveEvent, type NotificationSocketOptions } from "./notificationSocket";

/*
 * Keeps the bell and the notification list current. Does not import the API client: the auth store uses this file
 * (to disconnect before signing out) and the API client uses the auth store.
 */

/** The one cached unread count, shared by every bell in the app. */
export const NOTIFICATION_SUMMARY_KEY = ["notifications", "summary"] as const;
export const NOTIFICATIONS_LIST_KEY = ["notifications", "list"] as const;

/** Badge polling while there is no live connection. */
export const FALLBACK_POLL_MS = 60_000;

/** Show the new unread count at once and re-read an open list through the normal API. */
export function applyLiveEvent({ unread_count }: LiveEvent): void {
  const known = queryClient.getQueryData(NOTIFICATION_SUMMARY_KEY) !== undefined;
  // An answer still under way may be older than this event: ask again instead of letting it win.
  const mustAskAgain = !known || queryClient.isFetching({ queryKey: NOTIFICATION_SUMMARY_KEY }) > 0;
  queryClient.setQueryData<{ total_count: number; unread_count: number }>(NOTIFICATION_SUMMARY_KEY, (previous) => ({
    total_count: previous?.total_count ?? 0,
    unread_count,
  }));
  if (mustAskAgain) void queryClient.invalidateQueries({ queryKey: NOTIFICATION_SUMMARY_KEY });
  void queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_LIST_KEY });
}

/** The server marked everything read: clear the badge and the unread dots at once, then re-read what is on screen. */
export function applyAllRead(): void {
  queryClient.setQueryData<{ total_count: number; unread_count: number }>(NOTIFICATION_SUMMARY_KEY, (previous) =>
    previous && { ...previous, unread_count: 0 },
  );
  queryClient.setQueryData<{ is_read: boolean }[]>(NOTIFICATIONS_LIST_KEY, (previous) =>
    previous?.map((n) => (n.is_read ? n : { ...n, is_read: true })),
  );
  void queryClient.invalidateQueries({ queryKey: NOTIFICATION_SUMMARY_KEY });
  void queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_LIST_KEY });
}

let socket: NotificationSocket | null = null;
let poll: ReturnType<typeof setInterval> | undefined;

type Access = Pick<NotificationSocketOptions, "url" | "getToken" | "recover" | "createSocket">;

/** Connect (app signed in and in the foreground). Does nothing when already started. */
export function startLiveNotifications(access: Access): void {
  if (socket) return;
  let connected = false;
  socket = new NotificationSocket({
    ...access,
    onEvent: applyLiveEvent,
    onConnectedChange: (now) => {
      connected = now;
    },
  });
  socket.start();
  poll = setInterval(() => {
    if (!connected) void queryClient.refetchQueries({ queryKey: NOTIFICATION_SUMMARY_KEY, type: "active" });
  }, FALLBACK_POLL_MS);
}

/**
 * Disconnect (app in the background, sign-out). Signing out calls this BEFORE the logout request: the server ends the
 * session, and that must not look like an expired token.
 */
export function stopLiveNotifications(): void {
  clearInterval(poll);
  socket?.stop();
  socket = null;
}

/** The phone is online again. */
export function reconnectLiveNotifications(): void {
  socket?.reconnect();
}
