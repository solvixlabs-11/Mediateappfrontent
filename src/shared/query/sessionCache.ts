import { useAuthStore } from "../../features/auth/store";
import { useMasterStore } from "../../features/masters/store";
import { clearSessionQueries } from "./queryClient";

/**
 * Cached screen data and masters belong to ONE signed-in user. When the user changes (sign-out, session ended,
 * another account signing in on this phone) everything cached is dropped, so nobody ever sees the previous
 * user's lists, not even for a moment. On sign-out the masters copy saved on the phone is deleted as well.
 * Returns the unsubscribe function.
 */
export function installSessionCacheReset(): () => void {
  let lastUserId: number | null = useAuthStore.getState().user?.id ?? null;
  return useAuthStore.subscribe((state) => {
    const userId = state.user?.id ?? null;
    if (userId === lastUserId) return;
    lastUserId = userId;
    clearSessionQueries();
    void useMasterStore.getState().resetMasters(userId === null);
  });
}
