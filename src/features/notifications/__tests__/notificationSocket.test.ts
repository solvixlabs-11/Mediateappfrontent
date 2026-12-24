import { NotificationSocket, liveUpdatesUrl, type SocketLike } from "../realtime/notificationSocket";

const fake = jest;

class FakeSocket implements SocketLike {
  onopen: ((event: never) => void) | null = null;
  onmessage: ((event: never) => void) | null = null;
  onclose: ((event: never) => void) | null = null;
  onerror: ((event: never) => void) | null = null;
  sent: { type: string; token: string }[] = [];
  closed = false;
  readonly url: string;
  constructor(url: string) {
    this.url = url;
  }
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  close() {
    this.closed = true;
  }
  open() {
    this.onopen?.({} as never);
  }
  say(message: unknown) {
    this.onmessage?.({ data: typeof message === "string" ? message : JSON.stringify(message) } as never);
  }
  end(code = 1006) {
    this.onclose?.({ code } as never);
  }
}

const flush = async () => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};
const wait = async (ms: number) => {
  fake.advanceTimersByTime(ms);
  await flush();
};

function setup() {
  const sockets: FakeSocket[] = [];
  const state = { token: "token-1" as string | null };
  const recover = fake.fn(async (): Promise<unknown> => undefined);
  const onEvent = fake.fn();
  const connected: boolean[] = [];
  const live = new NotificationSocket({
    url: "wss://api.test/ws",
    getToken: () => state.token,
    recover,
    onEvent,
    onConnectedChange: (value) => connected.push(value),
    createSocket: (url) => {
      const socket = new FakeSocket(url);
      sockets.push(socket);
      return socket;
    },
  });
  const last = () => sockets[sockets.length - 1];
  const connect = async () => {
    live.start();
    await flush();
    last().open();
    last().say({ event: "ready", unread_count: 1 });
  };
  return { live, sockets, state, recover, onEvent, connected, last, connect };
}

describe("NotificationSocket", () => {
  beforeEach(() => {
    fake.useFakeTimers();
    fake.spyOn(Math, "random").mockReturnValue(1); // longest wait
  });
  afterEach(() => {
    fake.useRealTimers();
    fake.restoreAllMocks();
  });

  it("builds the address from the API address, without a token", () => {
    expect(liveUpdatesUrl("https://api.test/")).toBe("wss://api.test/api/v1/ws/notifications");
    expect(liveUpdatesUrl("http://10.0.2.2:8000")).toBe("ws://10.0.2.2:8000/api/v1/ws/notifications");
  });

  it("signs in with the first message and reports events", async () => {
    const t = setup();
    t.live.start();
    await flush();
    expect(t.last().url).toBe("wss://api.test/ws");
    expect(t.last().sent).toEqual([]);
    t.last().open();
    expect(t.last().sent).toEqual([{ type: "auth", token: "token-1" }]);
    expect(t.connected).toEqual([]); // only once the server accepted it
    t.last().say({ event: "ready", unread_count: 1 });
    expect(t.connected).toEqual([true]);
    t.last().say({ event: "created", id: 5, type: "LEAVE", unread_count: 2 });
    t.last().say("not json");
    t.last().say({ event: "created" });
    t.last().say({ event: "ping" });
    expect(t.onEvent.mock.calls.map(([e]) => e.event)).toEqual(["ready", "created"]);
  });

  it("sends a renewed token over the same connection", async () => {
    const t = setup();
    await t.connect();
    t.last().say({ event: "ping" });
    await flush();
    expect(t.last().sent).toHaveLength(1);
    t.state.token = "token-2";
    t.last().say({ event: "ping" });
    await flush();
    expect(t.last().sent[1]).toEqual({ type: "auth", token: "token-2" });
    expect(t.sockets).toHaveLength(1);
  });

  it("reconnects with growing waits, up to a minute", async () => {
    const t = setup();
    t.live.start();
    await flush();
    for (const seconds of [1, 2, 4, 8, 16, 32, 60, 60]) {
      const before = t.sockets.length;
      t.last().end();
      await wait(seconds * 1000 - 1);
      expect(t.sockets).toHaveLength(before);
      await wait(1);
      expect(t.sockets).toHaveLength(before + 1);
    }
  });

  it("starts again with short waits only after a stable connection", async () => {
    const t = setup();
    await t.connect();
    t.last().end();
    await wait(1000);
    t.last().say({ event: "ready", unread_count: 1 });
    t.last().end(); // at once: the next wait is longer
    await wait(1000);
    expect(t.sockets).toHaveLength(2);
    await wait(1000);
    expect(t.sockets).toHaveLength(3);
    t.last().say({ event: "ready", unread_count: 1 });
    await wait(30_000);
    t.last().end();
    await wait(1000);
    expect(t.sockets).toHaveLength(4);
    expect(t.connected).toEqual([true, false, true, false, true, false]);
  });

  it("treats a silent connection as dead", async () => {
    const t = setup();
    await t.connect();
    await wait(74_000);
    t.last().say({ event: "ping" });
    await wait(74_000);
    expect(t.connected).toEqual([true]);
    await wait(1000);
    expect(t.connected).toEqual([true, false]);
    expect(t.sockets[0].closed).toBe(true);
  });

  it("gives up on a connection that never opens", async () => {
    const t = setup();
    t.live.start();
    await flush();
    await wait(15_000);
    expect(t.sockets[0].closed).toBe(true);
    await wait(1000);
    expect(t.sockets).toHaveLength(2);
  });

  it("renews a refused token through the API before connecting again", async () => {
    const t = setup();
    await t.connect();
    t.recover.mockImplementationOnce(async () => {
      t.state.token = "token-2";
    });
    t.last().end(4401);
    await flush();
    expect(t.recover).not.toHaveBeenCalled(); // a moment later, so that a logout under way finishes first
    await wait(1000);
    expect(t.recover).toHaveBeenCalledTimes(1);
    t.last().open();
    expect(t.last().sent).toEqual([{ type: "auth", token: "token-2" }]);
  });

  it("does not connect with a refused token while it cannot be renewed", async () => {
    const t = setup();
    await t.connect();
    t.recover.mockRejectedValue(new Error("offline"));
    t.last().end(4401);
    await wait(1000);
    await wait(2000);
    expect(t.recover).toHaveBeenCalledTimes(2);
    expect(t.sockets).toHaveLength(1);
    t.recover.mockResolvedValue(undefined);
    await wait(4000);
    expect(t.sockets).toHaveLength(2);
  });

  it("does nothing more when renewing the token signed the user out", async () => {
    const t = setup();
    await t.connect();
    t.recover.mockImplementationOnce(async () => t.live.stop());
    t.last().end(4401);
    await wait(600_000);
    expect(t.recover).toHaveBeenCalledTimes(1);
    expect(t.sockets).toHaveLength(1);
  });

  it("waits a full minute when too many connections are open", async () => {
    const t = setup();
    await t.connect();
    t.last().end(4429);
    await wait(59_999);
    expect(t.sockets).toHaveLength(1);
    await wait(1);
    expect(t.sockets).toHaveLength(2);
  });

  it("stop closes everything and late answers are ignored", async () => {
    const t = setup();
    await t.connect();
    const { onmessage, onclose } = t.last();
    t.live.stop();
    expect(t.last().closed).toBe(true);
    expect(t.connected).toEqual([true, false]);
    onmessage?.({ data: '{"event":"created","id":1,"type":"X","unread_count":9}' } as never);
    onclose?.({ code: 4401 } as never);
    await wait(600_000);
    expect(t.onEvent).toHaveBeenCalledTimes(1); // only "ready"
    expect(t.recover).not.toHaveBeenCalled();
    expect(t.sockets).toHaveLength(1);
  });

  it("stop while the token is being read opens no connection", async () => {
    const t = setup();
    t.live.start();
    t.live.stop();
    await wait(600_000);
    expect(t.sockets).toHaveLength(0);
  });

  it("reconnects at once when the network is back, but not after stop", async () => {
    const t = setup();
    await t.connect();
    t.live.reconnect();
    await flush();
    expect(t.sockets).toHaveLength(2);
    expect(t.sockets[0].closed).toBe(true);
    t.live.stop();
    t.live.reconnect();
    await flush();
    expect(t.sockets).toHaveLength(2);
  });
});
