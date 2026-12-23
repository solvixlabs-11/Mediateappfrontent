import { useEffect, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { LOOKUP_STALE_MS } from "../../../shared/query/queryClient";
import { mastersApi, toAreaLocation, type AreaLocationDto } from "../api/mastersApi";

/** Wait this long after the last key press before asking the server. */
export const AREA_SEARCH_DEBOUNCE_MS = 300;
/** Areas shown per search: enough to pick from; type more to narrow it down. */
export const AREA_SEARCH_LIMIT = 30;

export const areaSearchKey = (term: string) => ["masters", "areas-search", term] as const;

/** `value`, once it has stopped changing for `ms`. */
export function useDebouncedValue<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return settled;
}

/**
 * Type-ahead area search for pickers (P1-10). Asks the server only while the picker is open, after the user
 * pauses typing, for at most AREA_SEARCH_LIMIT areas with their city / district / state / PIN. Each search is
 * cached, and the previous results stay on screen while the next search loads.
 */
export function useAreaSearch(text: string, enabled: boolean) {
  const term = useDebouncedValue(text.trim(), AREA_SEARCH_DEBOUNCE_MS);
  const query = useQuery({
    queryKey: areaSearchKey(term),
    queryFn: async (): Promise<AreaLocationDto[]> =>
      (await mastersApi.searchAreas(term, AREA_SEARCH_LIMIT)).map(toAreaLocation),
    enabled,
    staleTime: LOOKUP_STALE_MS,
    retry: false,
    placeholderData: keepPreviousData,
  });
  return {
    areas: query.data ?? [],
    /** True while the first results (or a new search) are loading. */
    loading: query.isFetching,
    failed: query.isError,
  };
}
