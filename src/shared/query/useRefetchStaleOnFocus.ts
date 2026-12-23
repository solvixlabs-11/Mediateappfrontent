import { useCallback, useRef } from "react";
import { useFocusEffect } from "@react-navigation/native";
import type { QueryKey } from "@tanstack/react-query";
import { refetchStale } from "./queryClient";

/**
 * When the screen is focused AGAIN (tab switch, back navigation), re-read the given queries if they are stale:
 * older than their staleTime, or marked stale by a write anywhere in the app. The first focus is skipped because
 * useQuery already loads on mount. Replaces the old "reload everything on every focus".
 */
export function useRefetchStaleOnFocus(keys: readonly QueryKey[]): void {
  const firstFocus = useRef(true);
  const keysRef = useRef(keys);
  keysRef.current = keys;
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      refetchStale(keysRef.current);
    }, [])
  );
}
