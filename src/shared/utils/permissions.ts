import { useAuthStore, type AuthUser } from "../../features/auth/store";

/**
 * Role policy helpers. These only decide what to SHOW; the backend enforces every rule and answers 403
 * regardless of what the UI offers.
 *
 *   ADMIN   - everything
 *   MANAGER - view + approve/reject (assigned MRs only), never create/edit/delete
 *   MR      - view + submit, never edit/delete/approve
 */
export function hasPermission(user: Pick<AuthUser, "role" | "permissions"> | null, code: string): boolean {
  if (!user) return false;
  if (user.role === "ADMIN") return true;
  return (user.permissions ?? []).includes(code);
}

export function isAdmin(user: Pick<AuthUser, "role"> | null): boolean {
  return user?.role === "ADMIN";
}

/** Hook form for components. */
export function useCan(code: string): boolean {
  const user = useAuthStore((s) => s.user);
  return hasPermission(user, code);
}

export function useIsAdmin(): boolean {
  return useAuthStore((s) => s.user?.role === "ADMIN");
}
