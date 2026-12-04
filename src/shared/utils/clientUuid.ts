/**
 * Client-generated idempotency key for a single user action (e.g. one punch-in attempt).
 *
 * Generate it once per attempt and re-send the SAME key if the request is retried after a network error, so
 * the backend returns the already-saved record instead of creating a duplicate. Reset it (set the holder to
 * null) once the attempt has succeeded or the server has answered definitively.
 */
export function newClientUuid(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
