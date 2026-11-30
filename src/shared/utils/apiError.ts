/**
 * Turns an axios error into a message safe to show to a user.
 * Handles FastAPI `detail` strings, validation arrays and offline/timeouts.
 */
export function getApiErrorMessage(err: unknown, fallback: string): string {
  const e = err as {
    response?: { status?: number; data?: { detail?: unknown } };
    code?: string;
    message?: string;
  };
  if (!e?.response) {
    if (e?.code === "ECONNABORTED") return "The server took too long to respond. Please try again.";
    if (e?.message === "Network Error") return "No connection to the server. Check your internet and try again.";
    return e instanceof Error && e.message ? e.message : fallback;
  }
  const detail = e.response.data?.detail;
  if (typeof detail === "string" && detail.trim()) return detail;
  if (Array.isArray(detail) && detail.length > 0) {
    const first = detail[0] as { msg?: string };
    if (first?.msg) return first.msg;
  }
  return fallback;
}

/** True when the request was well formed but its state changed or it is no longer visible. */
export function isStaleRequestError(err: unknown): boolean {
  const status = (err as { response?: { status?: number } })?.response?.status;
  return status === 404 || status === 409;
}
