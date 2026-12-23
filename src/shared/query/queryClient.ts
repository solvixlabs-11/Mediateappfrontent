import { QueryClient, type QueryKey } from "@tanstack/react-query";

/**
 * The app's one React Query cache (P1-8). Screens keep what they loaded, so returning to a screen shows the last
 * data at once and only re-asks the server when that data is stale.
 *
 * Freshness rules:
 *   - every successful write through the API client (POST/PUT/PATCH/DELETE) marks ALL cached data stale
 *     (`markAllStale`), so whatever a submit changed is re-read the next time a screen shows it;
 *   - a screen re-reads its stale data when it is focused again (`useRefetchStaleOnFocus`);
 *   - the cache is emptied when the signed-in user changes or signs out (`clearSessionQueries`).
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 2,
      staleTime: 1000 * 60 * 5, // 5 minutes (unchanged default for the older report / route-map queries)
    },
  },
});

/** How long a screen's list counts as fresh before a re-focus re-reads it (writes make it stale at once). */
export const SCREEN_STALE_MS = 30_000;
/** Lookup data that rarely changes (my areas, my territories, reviewer). */
export const LOOKUP_STALE_MS = 5 * 60_000;
/**
 * Options for the screen queries moved from useEffect to React Query: one attempt like before (no silent retries
 * that keep the spinner up offline), fresh for SCREEN_STALE_MS.
 */
export const screenQuery = { retry: false, staleTime: SCREEN_STALE_MS } as const;

/** Mark every cached query stale without re-fetching anything now (screens re-read it when shown). */
export function markAllStale(): void {
  void queryClient.invalidateQueries({ refetchType: "none" });
}

/**
 * Re-read the given queries now if they are stale (used when a screen is focused again): marked stale by a write,
 * or older than the staleTime of a screen showing them. Checked against the clock here, not against the
 * observer's cached `isStale` flag, which only flips on a timer.
 */
export function refetchStale(keys: readonly QueryKey[]): void {
  for (const queryKey of keys) {
    void queryClient.refetchQueries({
      queryKey,
      type: "active",
      predicate: (query) =>
        query.observers.some((observer) => {
          const staleTime = observer.options.staleTime;
          return query.isStaleByTime(typeof staleTime === "function" ? staleTime(query) : staleTime);
        }),
    });
  }
}

/** Forget everything cached (sign-out or another user signing in). */
export function clearSessionQueries(): void {
  queryClient.cancelQueries().catch(() => undefined);
  queryClient.clear();
}
