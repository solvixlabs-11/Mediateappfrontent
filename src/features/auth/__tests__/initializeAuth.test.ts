import { AxiosError, AxiosResponse, InternalAxiosRequestConfig } from "axios";

const mockStore: { access: string | null; refresh: string | null } = { access: null, refresh: null };
jest.mock("../../../shared/services/secureStore", () => ({
  secureStorage: {
    getAccessToken: jest.fn(async () => mockStore.access),
    getRefreshToken: jest.fn(async () => mockStore.refresh),
    setAccessToken: jest.fn(),
    setRefreshToken: jest.fn(),
    setProfile: jest.fn(async () => undefined),
    clearTokens: jest.fn(async () => {
      mockStore.access = null;
      mockStore.refresh = null;
    }),
  },
}));

const mockGetMe = jest.fn();
jest.mock("../api/authApi", () => ({ authApi: { getMe: () => mockGetMe() } }));

import { useAuthStore } from "../store";
import { markSessionError } from "../../../api/sessionErrors";

const cfg = { headers: {} } as InternalAxiosRequestConfig;
const httpError = (status: number) =>
  new AxiosError(`status ${status}`, "ERR_BAD_REQUEST", cfg, {}, { status, statusText: "", headers: {}, config: cfg, data: {} } as AxiosResponse);
const noResponse = (code: string) => new AxiosError("Network Error", code, cfg, {});

const ME = { id: 15, email: "mr10@example.test", full_name: "Test MR 10", role: "MR", permissions: [] };

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, "warn").mockImplementation(() => undefined);
  mockStore.access = "access-token";
  mockStore.refresh = "refresh-token";
  useAuthStore.setState({ isAuthenticated: false, isLoading: true, user: null });
});

afterEach(() => jest.restoreAllMocks());

const tokensKept = () => {
  expect(mockStore.access).toBe("access-token");
  expect(mockStore.refresh).toBe("refresh-token");
};

describe("initializeAuth: only the server ends a session at startup", () => {
  it("server accepts the session: authenticated", async () => {
    mockGetMe.mockResolvedValue(ME);

    await expect(useAuthStore.getState().initializeAuth()).resolves.toBe("authenticated");
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
    expect(useAuthStore.getState().user?.fullName).toBe("Test MR 10");
    tokensKept();
  });

  it.each([
    ["offline", noResponse(AxiosError.ERR_NETWORK)],
    ["timeout", noResponse(AxiosError.ECONNABORTED)],
    ["DNS failure", noResponse("ENOTFOUND")],
    ["server error 503 on /me", httpError(503)],
    ["refresh deferred by the client", markSessionError(noResponse(AxiosError.ERR_NETWORK), "deferred")],
    ["refresh deferred with a 5xx", markSessionError(httpError(502), "deferred")],
    ["unexpected local error", new Error("boom")],
  ])("%s: unreachable, tokens kept", async (_label, err) => {
    mockGetMe.mockRejectedValue(err);

    await expect(useAuthStore.getState().initializeAuth()).resolves.toBe("unreachable");
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(useAuthStore.getState().isLoading).toBe(false);
    tokensKept();
  });

  it.each([
    ["refresh rejected by the server", markSessionError(httpError(401), "ended")],
    ["/me still 401 after the refresh", httpError(401)],
    ["/me 403", httpError(403)],
  ])("%s: signed out, tokens cleared", async (_label, err) => {
    mockGetMe.mockRejectedValue(err);

    await expect(useAuthStore.getState().initializeAuth()).resolves.toBe("signed_out");
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(mockStore.access).toBeNull();
    expect(mockStore.refresh).toBeNull();
  });

  it("no tokens stored: signed out without calling the server", async () => {
    mockStore.access = null;
    mockStore.refresh = null;

    await expect(useAuthStore.getState().initializeAuth()).resolves.toBe("signed_out");
    expect(mockGetMe).not.toHaveBeenCalled();
  });

  it("only a refresh token stored: still asks the server (the client refreshes on the 401)", async () => {
    mockStore.access = null;
    mockGetMe.mockResolvedValue(ME);

    await expect(useAuthStore.getState().initializeAuth()).resolves.toBe("authenticated");
    expect(mockGetMe).toHaveBeenCalledTimes(1);
  });
});
