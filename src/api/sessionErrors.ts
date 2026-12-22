/**
 * Session outcome markers attached to errors by the API client's token refresh (see client.ts). Kept in a module
 * with no imports so that the auth store can use them without an import cycle (client.ts imports the store).
 *
 *  - "deferred": the refresh could not reach a verdict (offline, timeout, DNS failure, 5xx, 408/429). The session
 *    is kept untouched; the next API call after the network recovers refreshes again.
 *  - "ended":    the server refused the refresh token (invalid, expired, reused/revoked, account deactivated),
 *    or there is no refresh token at all. The session has been cleared and the app shows the login screen.
 */
export type SessionRefreshOutcome = "deferred" | "ended";

export type RefreshError = Error & { sessionRefresh?: SessionRefreshOutcome };

/** True when a request failed only because the session could not be refreshed right now (the user stays signed in). */
export function isSessionRefreshDeferred(err: unknown): boolean {
  return (err as RefreshError | null)?.sessionRefresh === "deferred";
}

/** True when a request failed because the server ended the session (the user has been signed out). */
export function isSessionEnded(err: unknown): boolean {
  return (err as RefreshError | null)?.sessionRefresh === "ended";
}

export function markSessionError(err: unknown, outcome: SessionRefreshOutcome): RefreshError {
  const e = (err instanceof Error ? err : new Error(String(err))) as RefreshError;
  e.sessionRefresh = outcome;
  return e;
}
