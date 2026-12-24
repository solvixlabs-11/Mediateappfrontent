/**
 * The live connection to `/api/v1/ws/notifications`. The same file is used by the web portal and the mobile app
 * (keep both copies equal), so it imports nothing from either.
 *
 * It carries only an id, a type and the unread count; the content is always read through the normal API. A lost
 * message is harmless: every (re)connection starts with a full refresh, and the apps poll while disconnected.
 */

/** Everything the server sends about notifications. */
export type LiveEvent =
  | { event: "ready"; unread_count: number }
  | { event: "created"; id: number; type: string; unread_count: number }
  | { event: "read" | "removed"; id: number | null; unread_count: number };

/** The part of the standard WebSocket that is used (browser and React Native). */
export interface SocketLike {
  onopen: ((event: never) => void) | null;
  onmessage: ((event: never) => void) | null;
  onclose: ((event: never) => void) | null;
  onerror: ((event: never) => void) | null;
  send(data: string): void;
  close(code?: number): void;
}

export interface NotificationSocketOptions {
  url: string;
  /** The current access token. It is sent as the first message, never as part of the address. */
  getToken: () => string | null | Promise<string | null>;
  /**
   * The server no longer accepts the token. Make any normal API call: the API client then renews the token, or signs
   * the user out when the session is really over. Must reject when it did not succeed.
   */
  recover: () => Promise<unknown>;
  onEvent: (event: LiveEvent) => void;
  onConnectedChange: (connected: boolean) => void;
  createSocket?: (url: string) => SocketLike;
}

/** Not signed in any more: token expired, logged out elsewhere, device or account blocked. */
const CLOSE_NOT_SIGNED_IN = 4401;
/** This person already has the maximum number of open connections. */
const CLOSE_TOO_MANY = 4429;

const CONNECT_TIMEOUT_MS = 15_000; // to open and be accepted
const SILENCE_TIMEOUT_MS = 75_000; // the server sends something at least every 30 seconds
const FIRST_RETRY_MS = 1_000;
const MAX_RETRY_MS = 60_000;
const STABLE_MS = 30_000; // a connection that lasted this long starts again with short waits

/** `http(s)://host/base` to `ws(s)://host/base/api/v1/ws/notifications`. */
export function liveUpdatesUrl(apiBaseUrl: string): string {
  return `${apiBaseUrl.replace(/^http/i, "ws").replace(/\/+$/, "")}/api/v1/ws/notifications`;
}

function parse(data: unknown): LiveEvent | { event: "ping" } | null {
  try {
    const message = JSON.parse(String(data));
    if (message?.event === "ping") return message;
    return typeof message?.event === "string" && typeof message.unread_count === "number" ? message : null;
  } catch {
    return null;
  }
}

export class NotificationSocket {
  private readonly options: NotificationSocketOptions;
  private running = false;
  /** Changes whenever the current attempt or connection is over: late answers of an older one are ignored. */
  private turn = 0;
  private socket: SocketLike | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private watchdog: ReturnType<typeof setTimeout> | undefined;
  private failures = 0;
  private connectedAt: number | null = null;
  private tokenRefused = false;
  private sentToken: string | null = null;

  constructor(options: NotificationSocketOptions) {
    this.options = options;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    void this.connect();
  }

  /** Close for good and forget the token (sign-out, app in the background). `start()` may be called again. */
  stop(): void {
    this.running = false;
    this.failures = 0;
    this.tokenRefused = false;
    this.drop();
  }

  /** The network is back: the old connection is dead and waiting longer makes no sense. */
  reconnect(): void {
    if (!this.running) return;
    this.drop();
    void this.connect();
  }

  private async connect(): Promise<void> {
    const turn = ++this.turn;
    const isCurrent = () => turn === this.turn;
    try {
      if (this.tokenRefused) {
        await this.options.recover();
        if (!isCurrent()) return;
        this.tokenRefused = false;
      }
      const token = await this.options.getToken();
      if (!isCurrent()) return;
      if (!token) {
        this.tokenRefused = true;
        this.retry();
        return;
      }
      const create = this.options.createSocket ?? ((url: string) => new WebSocket(url) as unknown as SocketLike);
      const socket = create(this.options.url);
      this.socket = socket;
      this.expectMessageWithin(CONNECT_TIMEOUT_MS);
      socket.onopen = () => {
        if (isCurrent()) this.authenticate(token);
      };
      socket.onmessage = (event: { data?: unknown }) => {
        if (isCurrent()) this.receive(event.data);
      };
      socket.onclose = (event: { code?: number }) => {
        if (isCurrent()) this.closed(event.code);
      };
      socket.onerror = () => undefined; // always followed by onclose
    } catch {
      if (isCurrent()) this.retry(); // offline, or the address is not allowed
    }
  }

  private authenticate(token: string): void {
    this.sentToken = token;
    try {
      this.socket?.send(JSON.stringify({ type: "auth", token }));
    } catch {
      this.closed();
    }
  }

  private receive(data: unknown): void {
    this.expectMessageWithin(SILENCE_TIMEOUT_MS);
    const message = parse(data);
    if (!message) return;
    if (message.event === "ping") {
      void this.sendRenewedToken();
      return;
    }
    if (message.event === "ready") {
      this.connectedAt = Date.now();
      this.options.onConnectedChange(true);
    }
    this.options.onEvent(message);
  }

  /** The API client renews the access token from time to time; the server must know the new one to stay connected. */
  private async sendRenewedToken(): Promise<void> {
    const turn = this.turn;
    const token = await Promise.resolve(this.options.getToken()).catch(() => null);
    if (turn === this.turn && token && token !== this.sentToken) this.authenticate(token);
  }

  private closed(code?: number): void {
    if (this.connectedAt !== null && Date.now() - this.connectedAt >= STABLE_MS) this.failures = 0;
    this.tokenRefused = code === CLOSE_NOT_SIGNED_IN;
    this.drop();
    this.retry(code === CLOSE_TOO_MANY ? MAX_RETRY_MS : undefined);
  }

  /** Wait 1, 2, 4 ... 60 seconds, shortened at random so that not everybody returns at once after a restart. */
  private retry(wait?: number): void {
    const limit = Math.min(MAX_RETRY_MS, FIRST_RETRY_MS * 2 ** this.failures);
    this.failures = Math.min(this.failures + 1, 10);
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => void this.connect(), wait ?? limit * (0.5 + Math.random() / 2));
  }

  private expectMessageWithin(ms: number): void {
    clearTimeout(this.watchdog);
    this.watchdog = setTimeout(() => this.closed(), ms);
  }

  private drop(): void {
    this.turn += 1;
    clearTimeout(this.retryTimer);
    clearTimeout(this.watchdog);
    const socket = this.socket;
    const wasConnected = this.connectedAt !== null;
    this.socket = null;
    this.connectedAt = null;
    this.sentToken = null;
    if (socket) {
      // onerror stays: closing a socket that is still opening reports an error in some browsers
      socket.onopen = socket.onmessage = socket.onclose = null;
      try {
        socket.close(1000);
      } catch {
        // already closed
      }
    }
    if (wasConnected) this.options.onConnectedChange(false);
  }
}
