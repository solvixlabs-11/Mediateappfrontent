// P1-8: how the shared React Query cache stays fresh (writes mark it stale) and private (dropped on user change).
import type { InternalAxiosRequestConfig } from "axios";

jest.mock("../../services/secureStore", () => ({
  secureStorage: { getAccessToken: jest.fn(async () => "token"), clearMpin: jest.fn() },
}));

// A minimal auth store with a working subscribe, so the session reset can be observed.
type MockAuthState = { user: { id: number } | null; logout: jest.Mock };
const mockAuthListeners = new Set<(s: MockAuthState) => void>();
const mockAuth: { state: MockAuthState } = { state: { user: { id: 1 }, logout: jest.fn() } };
jest.mock("../../../features/auth/store", () => ({
  useAuthStore: {
    getState: () => mockAuth.state,
    subscribe: (l: (s: MockAuthState) => void) => {
      mockAuthListeners.add(l);
      return () => mockAuthListeners.delete(l);
    },
  },
}));
function setUser(user: { id: number } | null): void {
  mockAuth.state = { ...mockAuth.state, user };
  mockAuthListeners.forEach((l) => l(mockAuth.state));
}

const mockResetMasters = jest.fn(async (_forgetSaved?: boolean) => undefined);
jest.mock("../../../features/masters/store", () => ({
  useMasterStore: { getState: () => ({ resetMasters: mockResetMasters }) },
}));

import { apiClient, markCacheStaleAfterWrite } from "../../../api/client";
import { queryClient } from "../queryClient";
import { installSessionCacheReset } from "../sessionCache";

const KEY = ["tasks", "list"] as const;
const isInvalidated = () => queryClient.getQueryState(KEY)?.isInvalidated ?? false;

/** Every request answers 200 without a network. */
apiClient.defaults.adapter = async (config: InternalAxiosRequestConfig) => ({
  data: { ok: true },
  status: 200,
  statusText: "OK",
  headers: {},
  config,
});

beforeEach(() => {
  queryClient.clear();
  queryClient.setQueryData(KEY, [1, 2, 3]);
  mockResetMasters.mockClear();
});

describe("a successful write marks cached screen data stale", () => {
  it("POST / PUT / PATCH / DELETE through the API client", async () => {
    for (const method of ["post", "put", "patch", "delete"] as const) {
      queryClient.setQueryData(KEY, [1]);
      expect(isInvalidated()).toBe(false);
      await apiClient.request({ method, url: "/api/v1/tasks/1/start" });
      expect(isInvalidated()).toBe(true);
    }
  });

  it("nothing is re-downloaded at that moment: the data stays until a screen re-reads it", async () => {
    await apiClient.post("/api/v1/dcr/visits", {});
    expect(queryClient.getQueryData(KEY)).toEqual([1, 2, 3]);
  });

  it("reads and phone housekeeping writes leave the cache fresh", async () => {
    await apiClient.get("/api/v1/tasks");
    await apiClient.post("/api/v1/security/device-status", {});
    await apiClient.post("/api/v1/notifications/device-token", {});
    expect(isInvalidated()).toBe(false);
  });

  it("the rule itself", () => {
    markCacheStaleAfterWrite("get", "/api/v1/x");
    expect(isInvalidated()).toBe(false);
    markCacheStaleAfterWrite("post", "/api/v1/auth/refresh");
    expect(isInvalidated()).toBe(false);
    markCacheStaleAfterWrite("post", "/api/v1/notifications/7/read");
    expect(isInvalidated()).toBe(true);
  });

  it("a failed write changes nothing", async () => {
    const original = apiClient.defaults.adapter;
    apiClient.defaults.adapter = async (config: InternalAxiosRequestConfig) => {
      const { AxiosError } = await import("axios");
      throw new AxiosError("bad", "ERR_BAD_REQUEST", config, {}, {
        status: 422, statusText: "", headers: {}, config, data: {},
      });
    };
    await expect(apiClient.post("/api/v1/tasks", {})).rejects.toBeTruthy();
    apiClient.defaults.adapter = original;
    expect(isInvalidated()).toBe(false);
  });
});

describe("cached data never outlives the signed-in user", () => {
  it("sign-out empties the cache and deletes the saved masters", () => {
    const stop = installSessionCacheReset();
    setUser(null);
    expect(queryClient.getQueryData(KEY)).toBeUndefined();
    expect(mockResetMasters).toHaveBeenCalledWith(true);
    stop();
    setUser({ id: 1 });
  });

  it("another user signing in empties the cache (masters in memory reset)", () => {
    const stop = installSessionCacheReset();
    setUser({ id: 2 });
    expect(queryClient.getQueryData(KEY)).toBeUndefined();
    expect(mockResetMasters).toHaveBeenCalledWith(false);
    stop();
    setUser({ id: 1 });
  });

  it("other auth changes (same user) keep the cache", () => {
    const stop = installSessionCacheReset();
    setUser({ id: 1 });
    expect(queryClient.getQueryData(KEY)).toEqual([1, 2, 3]);
    expect(mockResetMasters).not.toHaveBeenCalled();
    stop();
  });
});

describe("re-focus re-reads only what is stale (useRefetchStaleOnFocus -> refetchStale)", () => {
  // A mounted screen = a query with an active observer.
  async function mountScreen(staleTime: number) {
    const { QueryObserver } = await import("@tanstack/react-query");
    const { refetchStale } = await import("../queryClient");
    const key = ["screen", staleTime] as const;
    let n = 0;
    const fetches = jest.fn(async (): Promise<number> => ++n);
    const observer = new QueryObserver(queryClient, { queryKey: key, queryFn: fetches, staleTime, retry: false });
    const unsubscribe = observer.subscribe(() => undefined);
    await new Promise((r) => setTimeout(r, 0)); // first load on mount
    const refocus = async () => {
      refetchStale([key]);
      await new Promise((r) => setTimeout(r, 0));
    };
    return { fetches, refocus, unsubscribe };
  }

  it("fresh data: no request on re-focus", async () => {
    const s = await mountScreen(30_000);
    expect(s.fetches).toHaveBeenCalledTimes(1);
    await s.refocus();
    expect(s.fetches).toHaveBeenCalledTimes(1);
    s.unsubscribe();
  });

  it("after a submit anywhere (write): re-read on re-focus", async () => {
    const s = await mountScreen(30_000);
    await apiClient.post("/api/v1/dcr/visits", {});
    await s.refocus();
    expect(s.fetches).toHaveBeenCalledTimes(2);
    s.unsubscribe();
  });

  it("older than its fresh time: re-read on re-focus", async () => {
    const s = await mountScreen(20);
    await new Promise((r) => setTimeout(r, 40));
    await s.refocus();
    expect(s.fetches).toHaveBeenCalledTimes(2);
    s.unsubscribe();
  });
});
