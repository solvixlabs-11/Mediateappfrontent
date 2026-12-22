import axios, { AxiosError, AxiosResponse, InternalAxiosRequestConfig } from "axios";

// In-memory secure storage: the tests check what is kept and what is cleared.
const mockStore: { access: string | null; refresh: string | null; mpin: string | null } = {
  access: null,
  refresh: null,
  mpin: null,
};
let mockStrictReadFails = false;
jest.mock("../../shared/services/secureStore", () => ({
  secureStorage: {
    getAccessToken: jest.fn(async () => mockStore.access),
    setAccessToken: jest.fn(async (t: string) => {
      mockStore.access = t;
    }),
    getRefreshToken: jest.fn(async () => mockStore.refresh),
    getRefreshTokenStrict: jest.fn(async () => {
      if (mockStrictReadFails) throw new Error("KeyStore unavailable");
      return mockStore.refresh;
    }),
    setRefreshToken: jest.fn(async (t: string) => {
      mockStore.refresh = t;
    }),
    clearMpin: jest.fn(async () => {
      mockStore.mpin = null;
    }),
  },
}));

// The real logout clears the tokens and shows the login screen; the mock does the same to the in-memory store.
const mockLogout = jest.fn(async () => {
  mockStore.access = null;
  mockStore.refresh = null;
});
jest.mock("../../features/auth/store", () => ({
  useAuthStore: { getState: () => ({ logout: mockLogout }) },
}));

import {
  REQUEST_TIMEOUT_MS,
  __resetRefreshStateForTests,
  apiClient,
  classifyRefreshFailure,
  isSessionEnded,
  isSessionRefreshDeferred,
} from "../client";

// ---- fake server -------------------------------------------------------------------------------------------

/** The access token the fake API currently accepts; anything else gets a 401. */
let serverAccess = "access-new";
const apiCalls: Array<{ url?: string; auth?: string }> = [];

function httpError(config: InternalAxiosRequestConfig, status: number, data: unknown = {}): AxiosError {
  const response = { status, statusText: "", headers: {}, config, data } as AxiosResponse;
  const code = status >= 500 ? AxiosError.ERR_BAD_RESPONSE : AxiosError.ERR_BAD_REQUEST;
  return new AxiosError(`Request failed with status code ${status}`, code, config, {}, response);
}

/** A failure with no response at all: what axios produces offline, on DNS failure or on timeout. */
function noResponse(code: string, message: string): AxiosError {
  return new AxiosError(message, code, { headers: {} } as InternalAxiosRequestConfig, {});
}

const adapter = jest.fn(async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
  const auth = config.headers?.Authorization as string | undefined;
  apiCalls.push({ url: config.url, auth });
  if (auth !== `Bearer ${serverAccess}`) throw httpError(config, 401, { detail: "Token expired" });
  return { status: 200, statusText: "OK", headers: {}, config, data: { ok: true, url: config.url } };
});

let refreshPost: jest.SpyInstance;

function refreshSucceeds(access = "access-new", refresh = "refresh-new"): void {
  refreshPost.mockImplementation(async () => {
    serverAccess = access;
    return { status: 200, data: { access_token: access, refresh_token: refresh, token_type: "bearer" } };
  });
}

function refreshFailsWith(err: unknown): void {
  refreshPost.mockImplementation(async () => {
    throw err;
  });
}

function refreshRejectedByServer(status: number, detail: string): void {
  refreshPost.mockImplementation(async (url: string) => {
    throw httpError({ url, headers: {} } as InternalAxiosRequestConfig, status, { detail });
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  __resetRefreshStateForTests();
  mockStore.access = "access-old"; // expired: the fake server only accepts "access-new"
  mockStore.refresh = "refresh-old";
  mockStore.mpin = "1234";
  serverAccess = "access-new";
  mockStrictReadFails = false;
  apiCalls.length = 0;
  apiClient.defaults.adapter = adapter;
  refreshPost = jest.spyOn(axios, "post");
  jest.spyOn(console, "warn").mockImplementation(() => undefined);
  jest.spyOn(console, "info").mockImplementation(() => undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
});

it("refresh diagnostics never contain token values", async () => {
  refreshPost.mockImplementation(async () => {
    serverAccess = "access-new";
    return { status: 200, data: { access_token: "access-new", refresh_token: "refresh-new" } };
  });
  await apiClient.get("/api/v1/me");
  const logged = [...(console.warn as jest.Mock).mock.calls, ...(console.info as jest.Mock).mock.calls].flat().join(" ");
  expect(logged).toContain("[auth] token refresh succeeded");
  for (const secret of ["access-old", "access-new", "refresh-old", "refresh-new"]) expect(logged).not.toContain(secret);
});

const expectSessionKept = () => {
  expect(mockLogout).not.toHaveBeenCalled();
  expect(mockStore.refresh).toBe("refresh-old");
  expect(mockStore.access).toBe("access-old");
};

// ---- tests ---------------------------------------------------------------------------------------------------

describe("token refresh: success", () => {
  it("refreshes once on a 401, stores the rotated pair and retries the request with the new token", async () => {
    refreshSucceeds();

    const res = await apiClient.get("/api/v1/attendance/today");

    expect(res.data).toEqual({ ok: true, url: "/api/v1/attendance/today" });
    expect(refreshPost).toHaveBeenCalledTimes(1);
    const [url, body, options] = refreshPost.mock.calls[0];
    expect(url).toMatch(/\/api\/v1\/auth\/refresh$/);
    expect(body).toEqual({ refresh_token: "refresh-old" });
    expect(options).toEqual({ timeout: REQUEST_TIMEOUT_MS });
    expect(mockStore.access).toBe("access-new");
    expect(mockStore.refresh).toBe("refresh-new");
    expect(apiCalls.map((c) => c.auth)).toEqual(["Bearer access-old", "Bearer access-new"]);
    expect(mockLogout).not.toHaveBeenCalled();
  });

  it("keeps the stored refresh token when the server does not rotate it", async () => {
    refreshPost.mockImplementation(async () => {
      serverAccess = "access-new";
      return { status: 200, data: { access_token: "access-new" } };
    });

    await apiClient.get("/api/v1/me");

    expect(mockStore.access).toBe("access-new");
    expect(mockStore.refresh).toBe("refresh-old");
  });
});

describe("token refresh: network failures keep the session", () => {
  it("timeout: rejects the request as deferred and does not log out", async () => {
    refreshFailsWith(noResponse(AxiosError.ECONNABORTED, `timeout of ${REQUEST_TIMEOUT_MS}ms exceeded`));

    const err = await apiClient.get("/api/v1/attendance/today").catch((e) => e);

    expect(isSessionRefreshDeferred(err)).toBe(true);
    expect(isSessionEnded(err)).toBe(false);
    expectSessionKept();
    expect(mockStore.mpin).toBe("1234");
  });

  it("offline (no response): rejects as deferred and does not log out", async () => {
    refreshFailsWith(noResponse(AxiosError.ERR_NETWORK, "Network Error"));

    const err = await apiClient.get("/api/v1/visits").catch((e) => e);

    expect(isSessionRefreshDeferred(err)).toBe(true);
    expectSessionKept();
  });

  it("DNS failure (ENOTFOUND, no response): rejects as deferred and does not log out", async () => {
    refreshFailsWith(noResponse("ENOTFOUND", "getaddrinfo ENOTFOUND api.example.com"));

    const err = await apiClient.get("/api/v1/visits").catch((e) => e);

    expect(isSessionRefreshDeferred(err)).toBe(true);
    expectSessionKept();
  });

  it.each([500, 502, 503, 504, 408, 429])("server status %i: rejects as deferred and does not log out", async (status) => {
    refreshRejectedByServer(status, "temporarily unavailable");

    const err = await apiClient.get("/api/v1/tasks").catch((e) => e);

    expect(isSessionRefreshDeferred(err)).toBe(true);
    expect((err as AxiosError).response?.status).toBe(status);
    expectSessionKept();
  });

  it("a 2xx refresh response without an access token is a server fault: deferred, nothing overwritten", async () => {
    refreshPost.mockResolvedValue({ status: 200, data: {} });

    const err = await apiClient.get("/api/v1/tasks").catch((e) => e);

    expect(isSessionRefreshDeferred(err)).toBe(true);
    expectSessionKept();
  });

  it("recovers when the network returns: the next request refreshes and succeeds", async () => {
    refreshFailsWith(noResponse(AxiosError.ERR_NETWORK, "Network Error"));
    await expect(apiClient.get("/api/v1/tasks")).rejects.toBeTruthy();
    expectSessionKept();

    refreshSucceeds(); // back online
    const res = await apiClient.get("/api/v1/tasks");

    expect(res.status).toBe(200);
    expect(refreshPost).toHaveBeenCalledTimes(2);
    expect(mockStore.refresh).toBe("refresh-new");
    expect(mockLogout).not.toHaveBeenCalled();
  });
});

describe("token refresh: server-confirmed rejection ends the session", () => {
  it.each([
    [401, "Invalid refresh token"],
    [401, "Refresh token has expired. Please log in again."],
    [401, "Security alert: Token reuse detected. All active sessions have been revoked."],
    [403, "User account is deactivated."],
    [422, "Field required"],
  ])("refresh answered %i (%s): logs out once and rejects as ended", async (status, detail) => {
    refreshRejectedByServer(status, detail);

    const err = await apiClient.get("/api/v1/attendance/today").catch((e) => e);

    expect(isSessionEnded(err)).toBe(true);
    expect(isSessionRefreshDeferred(err)).toBe(false);
    expect(mockLogout).toHaveBeenCalledTimes(1);
    expect(mockStore.access).toBeNull();
    expect(mockStore.refresh).toBeNull();
    // The original request is not retried after the session ended.
    expect(apiCalls).toHaveLength(1);
  });

  it("no refresh token stored: logs out without calling the server", async () => {
    mockStore.refresh = null;

    const err = await apiClient.get("/api/v1/me").catch((e) => e);

    expect(isSessionEnded(err)).toBe(true);
    expect(refreshPost).not.toHaveBeenCalled();
    expect(mockLogout).toHaveBeenCalledTimes(1);
    expect(mockLogout).toHaveBeenCalledWith("no_refresh_token");
  });

  it("refresh token unreadable (keystore error): deferred, never mistaken for 'no token', no logout", async () => {
    mockStrictReadFails = true;

    const err = await apiClient.get("/api/v1/me").catch((e) => e);

    expect(isSessionRefreshDeferred(err)).toBe(true);
    expect(refreshPost).not.toHaveBeenCalled();
    expectSessionKept();
  });
});

describe("token refresh: concurrent requests", () => {
  it("five simultaneous 401s share one refresh and all succeed with the new token", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    refreshPost.mockImplementation(async () => {
      await gate; // keep the refresh open until every request has hit its 401
      serverAccess = "access-new";
      return { status: 200, data: { access_token: "access-new", refresh_token: "refresh-new" } };
    });

    const pending = ["/a", "/b", "/c", "/d", "/e"].map((u) => apiClient.get(`/api/v1${u}`));
    await new Promise((r) => setTimeout(r, 20));
    release();
    const results = await Promise.all(pending);

    expect(refreshPost).toHaveBeenCalledTimes(1);
    expect(results.every((r) => r.status === 200)).toBe(true);
    expect(apiCalls.filter((c) => c.auth === "Bearer access-new")).toHaveLength(5);
  });

  it("simultaneous 401s during an outage share one refresh, all reject as deferred, no logout", async () => {
    refreshFailsWith(noResponse(AxiosError.ERR_NETWORK, "Network Error"));

    const results = await Promise.allSettled(["/a", "/b", "/c"].map((u) => apiClient.get(`/api/v1${u}`)));

    expect(refreshPost).toHaveBeenCalledTimes(1);
    expect(results.every((r) => r.status === "rejected" && isSessionRefreshDeferred(r.reason))).toBe(true);
    expectSessionKept();
  });

  it("simultaneous 401s with a revoked token: one refresh, one logout, every request rejected as ended", async () => {
    refreshRejectedByServer(401, "Invalid refresh token");

    const results = await Promise.allSettled(["/a", "/b", "/c"].map((u) => apiClient.get(`/api/v1${u}`)));

    expect(refreshPost).toHaveBeenCalledTimes(1);
    expect(mockLogout).toHaveBeenCalledTimes(1);
    expect(results.every((r) => r.status === "rejected" && isSessionEnded(r.reason))).toBe(true);
  });

  it("a request that left with the old token after another refresh finished is retried without refreshing again", async () => {
    refreshSucceeds();
    await apiClient.get("/api/v1/first"); // refresh #1 stores access-new
    expect(refreshPost).toHaveBeenCalledTimes(1);

    // Simulate a request still in flight with the old token: force the header and skip the request interceptor.
    const stale = jest.fn(async (config: InternalAxiosRequestConfig) => {
      if (stale.mock.calls.length === 1) return adapter({ ...config, headers: { ...config.headers, Authorization: "Bearer access-old" } } as InternalAxiosRequestConfig);
      return adapter(config);
    });
    const res = await apiClient.get("/api/v1/late", { adapter: stale });

    expect(res.status).toBe(200);
    expect(refreshPost).toHaveBeenCalledTimes(1); // the rotated refresh token was not spent again
  });
});

describe("token refresh: no loops, no deadlock", () => {
  it("a retried request that gets 401 again is returned to the caller, never refreshed twice", async () => {
    refreshPost.mockImplementation(async () => ({
      status: 200,
      data: { access_token: "access-still-refused", refresh_token: "refresh-new" },
    })); // the fake server keeps accepting only "access-new"

    const err = await apiClient.get("/api/v1/me").catch((e) => e);

    expect((err as AxiosError).response?.status).toBe(401);
    expect(refreshPost).toHaveBeenCalledTimes(1);
    expect(apiCalls).toHaveLength(2); // original + exactly one retry
  });

  it("a 401 on /auth/logout is returned at once (no refresh), so a logout can never hang", async () => {
    const err = await apiClient.post("/api/v1/auth/logout", { refresh_token: "refresh-old" }).catch((e) => e);

    expect((err as AxiosError).response?.status).toBe(401);
    expect(refreshPost).not.toHaveBeenCalled();
  });

  it("/auth/logout-all is a normal signed-in call and still refreshes on 401", async () => {
    refreshSucceeds();

    const res = await apiClient.post("/api/v1/auth/logout-all");

    expect(res.status).toBe(200);
    expect(refreshPost).toHaveBeenCalledTimes(1);
  });

  it("401s on /auth/login and /auth/refresh are never refreshed", async () => {
    await expect(apiClient.post("/api/v1/auth/login", {})).rejects.toBeTruthy();
    await expect(apiClient.post("/api/v1/auth/refresh", {})).rejects.toBeTruthy();
    expect(refreshPost).not.toHaveBeenCalled();
  });
});

describe("classifyRefreshFailure", () => {
  it("only server answers end the session", () => {
    const cfg = { headers: {} } as InternalAxiosRequestConfig;
    expect(classifyRefreshFailure(noResponse(AxiosError.ERR_NETWORK, "Network Error"))).toBe("deferred");
    expect(classifyRefreshFailure(httpError(cfg, 503))).toBe("deferred");
    expect(classifyRefreshFailure(new Error("disk full"))).toBe("deferred");
    expect(classifyRefreshFailure(httpError(cfg, 401))).toBe("ended");
    expect(classifyRefreshFailure(httpError(cfg, 403))).toBe("ended");
  });
});
