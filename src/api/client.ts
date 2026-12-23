import axios, { AxiosError, InternalAxiosRequestConfig } from "axios";
import { secureStorage } from "../shared/services/secureStore";
import { useAuthStore } from "../features/auth/store";
import { markSessionError, type SessionRefreshOutcome } from "./sessionErrors";
import { markAllStale } from "../shared/query/queryClient";

export const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL || "http://10.0.2.2:8000";

export const REQUEST_TIMEOUT_MS = 15000;

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: REQUEST_TIMEOUT_MS,
  headers: {
    "Content-Type": "application/json",
  },
});

type RetriableConfig = InternalAxiosRequestConfig & { _retry?: boolean };

// Outcome markers live in sessionErrors.ts (no imports), so the auth store can read them without an import cycle.
export { isSessionEnded, isSessionRefreshDeferred } from "./sessionErrors";
export type { SessionRefreshOutcome } from "./sessionErrors";
const mark = markSessionError;

/**
 * Only a definite answer from the server ends the session. A failure without a response (no internet, timeout,
 * DNS, connection reset) or a temporary server condition says nothing about the token, so it must not sign the
 * user out. Any other 4xx from /auth/refresh is the server rejecting the token (401 invalid / expired / reused,
 * 403 account deactivated, 400/422 malformed) and does end it.
 */
export function classifyRefreshFailure(err: unknown): SessionRefreshOutcome {
  if (!axios.isAxiosError(err)) return "deferred"; // a local failure, not a server verdict
  const status = err.response?.status;
  if (status === undefined) return "deferred";
  if (status >= 500 || status === 408 || status === 429) return "deferred";
  return "ended";
}

/**
 * Routes whose 401 must never trigger a refresh: login and refresh themselves, and logout. Logout runs while a
 * session is being ended (often with an expired access token); refreshing for it would deadlock or loop.
 * Matched exactly so that /auth/logout-all (a normal signed-in call) still refreshes.
 */
function isAuthRoute(url?: string): boolean {
  if (!url) return false;
  const path = url.split("?")[0];
  return path.includes("/auth/login") || path.includes("/auth/refresh") || /\/auth\/logout$/.test(path);
}

function sentBearer(config: InternalAxiosRequestConfig): string | null {
  const header = config.headers?.Authorization;
  if (typeof header !== "string" || !header.startsWith("Bearer ")) return null;
  return header.slice("Bearer ".length);
}

// Single flight: every 401 that arrives while a refresh is running waits for that same refresh.
let refreshInFlight: Promise<string> | null = null;

async function performRefresh(): Promise<string> {
  let refreshToken: string | null;
  try {
    // Strict read: a keystore failure must not be mistaken for "no refresh token" (that would sign the user out).
    refreshToken = await secureStorage.getRefreshTokenStrict();
  } catch (err) {
    console.warn("[auth] token refresh deferred: secure storage unreadable, session kept");
    throw mark(err, "deferred");
  }
  if (!refreshToken) {
    // Nothing to refresh with: there is no session to keep.
    console.warn("[auth] token refresh impossible: no refresh token stored, session ended");
    await useAuthStore.getState().logout("no_refresh_token");
    throw mark(new Error("No refresh token stored"), "ended");
  }

  let data: { access_token?: unknown; refresh_token?: unknown };
  try {
    // Plain axios (not apiClient), so the refresh itself never passes through this interceptor.
    // Bounded like every other API call, so a stalled connection cannot hold the queued requests forever.
    const res = await axios.post(
      `${API_BASE_URL}/api/v1/auth/refresh`,
      { refresh_token: refreshToken },
      { timeout: REQUEST_TIMEOUT_MS },
    );
    data = res.data ?? {};
  } catch (err) {
    const outcome = classifyRefreshFailure(err);
    // Diagnostics only: the outcome, HTTP status and error code. Never the tokens or the response body.
    const status = axios.isAxiosError(err) ? err.response?.status ?? "none" : "none";
    const code = axios.isAxiosError(err) ? err.code ?? "none" : "local";
    console.warn(`[auth] token refresh ${outcome === "ended" ? "rejected, session ended" : "deferred, session kept"} (status=${status}, code=${code})`);
    // Logout runs once per refresh, here, not once per queued request.
    if (outcome === "ended") await useAuthStore.getState().logout("refresh_rejected");
    throw mark(err, outcome);
  }

  if (typeof data.access_token !== "string" || !data.access_token) {
    // A 2xx without a token is a server fault, not a verdict on the session.
    throw mark(new Error("Refresh response had no access token"), "deferred");
  }
  await secureStorage.setAccessToken(data.access_token);
  if (typeof data.refresh_token === "string" && data.refresh_token) {
    await secureStorage.setRefreshToken(data.refresh_token);
  }
  console.info("[auth] token refresh succeeded");
  return data.access_token;
}

function refreshAccessToken(): Promise<string> {
  if (!refreshInFlight) {
    refreshInFlight = performRefresh().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

/** Test hook. */
export function __resetRefreshStateForTests(): void {
  refreshInFlight = null;
}

// Request interceptor: attach bearer token
apiClient.interceptors.request.use(
  async (config: InternalAxiosRequestConfig) => {
    const token = await secureStorage.getAccessToken();
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

/** Writes that change no data a screen shows (phone housekeeping): they do not make cached screen data stale. */
const HOUSEKEEPING_WRITES = ["/security/device-status", "/notifications/device-token", "/files/upload", "/auth/"];

/** A successful write may have changed anything a screen shows: mark the React Query cache stale (P1-8). */
export function markCacheStaleAfterWrite(method?: string, url?: string): void {
  const m = (method ?? "get").toLowerCase();
  if (m === "get" || m === "head" || m === "options") return;
  const path = (url ?? "").split("?")[0];
  if (HOUSEKEEPING_WRITES.some((p) => path.includes(p))) return;
  markAllStale();
}

// Response interceptor: one refresh per 401, shared by concurrent requests, at most one retry per request.
apiClient.interceptors.response.use(
  (response) => {
    markCacheStaleAfterWrite(response.config?.method, response.config?.url);
    return response;
  },
  async (error: AxiosError) => {
    const originalRequest = error.config as RetriableConfig | undefined;
    if (!originalRequest) return Promise.reject(error);
    const authRoute = isAuthRoute(originalRequest.url);

    // Immediately terminate session + clear MPIN if account is deactivated/locked on server
    if (error.response?.status === 403 && !authRoute) {
      const detail = String((error.response?.data as { detail?: string })?.detail || "").toLowerCase();
      if (detail.includes("deactivated") || detail.includes("locked")) {
        await secureStorage.clearMpin();
        await useAuthStore.getState().logout("account_blocked");
        return Promise.reject(error);
      }
    }

    if (error.response?.status === 401 && !originalRequest._retry && !authRoute) {
      // Marked before anything else: a second 401 on the retried request is returned to the caller, never
      // refreshed again, so a token the server keeps refusing cannot cause a loop.
      originalRequest._retry = true;

      // This request may have left with an access token that a concurrent refresh has since replaced.
      // Retry it with the current token instead of rotating the refresh token again.
      const current = await secureStorage.getAccessToken();
      const sent = sentBearer(originalRequest);
      if (!(current && sent && current !== sent)) {
        try {
          await refreshAccessToken();
        } catch (refreshErr) {
          return Promise.reject(refreshErr);
        }
      }
      // The request interceptor attaches the newest stored access token to the retry.
      return apiClient(originalRequest);
    }

    return Promise.reject(error);
  }
);
