import axios from "axios";
import { create } from "zustand";
import { secureStorage, type SessionProfile } from "../../shared/services/secureStore";
import { isSessionEnded, isSessionRefreshDeferred } from "../../api/sessionErrors";
import { stopLiveNotifications } from "../notifications/realtime/liveNotifications";

/**
 * Result of checking the stored session with the server:
 *  - authenticated: the server accepted it.
 *  - signed_out:    there is no session, or the server rejected it; the tokens have been cleared.
 *  - unreachable:   no verdict (offline, timeout, server error). Tokens are KEPT so the user can retry later.
 */
export type AuthInitResult = "authenticated" | "signed_out" | "unreachable";

/**
 * Which sign-in screen is shown while the user is not inside the app. One fixed order, decided from storage before
 * anything is drawn, so the app never flashes the wrong screen:
 *   booting      reading storage (splash/loader)
 *   login        no session on this phone: registration code + mobile
 *   create_mpin  signed in but no MPIN for this account yet: create one, or skip it
 *   mpin_unlock  a session and its MPIN exist: the MPIN is ALWAYS asked before entering the app
 *   resume       a session exists and its account skipped MPIN setup: check the session with the server, then enter
 *   first_sync   just signed in with the code: download the workspace, then enter
 */
export type AuthPhase = "booting" | "login" | "create_mpin" | "mpin_unlock" | "resume" | "first_sync";

/** Why a session ended locally. Logged (no secrets) so an unexpected sign-out can be traced. */
export type LogoutReason =
  | "user"
  | "refresh_rejected"
  | "no_refresh_token"
  | "account_blocked"
  | "forgot_mpin"
  | "switch_account"
  | "mpin_setup_cancelled";

/**
 * Only the server's answer ends a session: a refresh it refused, or a 401/403 for /me after the client already
 * tried to refresh. Network failures, timeouts and 5xx say nothing about the session.
 */
export function isSessionRejection(err: unknown): boolean {
  if (isSessionEnded(err)) return true;
  if (isSessionRefreshDeferred(err)) return false;
  const status = axios.isAxiosError(err) ? err.response?.status : undefined;
  return status === 401 || status === 403;
}

export type Role = "ADMIN" | "MANAGER" | "MR";

export interface AuthUser {
  id: number;
  email: string;
  fullName: string;
  role: Role;
  phone?: string;
  permissions?: string[];
}

const SESSION_ENDED_NOTICE = "Your session has ended. Sign in with your registration code and mobile number to continue.";
const STORAGE_ERROR_NOTICE = "This phone could not read your saved sign-in. Please sign in again.";

interface AuthState {
  isAuthenticated: boolean;
  isLoading: boolean;
  user: AuthUser | null;
  phase: AuthPhase;
  /** A session and its MPIN are stored: the login page offers "Unlock with MPIN". */
  hasMpinSession: boolean;
  /** Name/role for the MPIN screen before the server has been asked. */
  lockedProfile: SessionProfile | null;
  /** Message shown above the login form (session ended, storage error...). */
  notice: string | null;

  bootstrap: () => Promise<void>;
  setPhase: (phase: AuthPhase) => void;
  clearNotice: () => void;
  /** After a code login: store the session and move to MPIN creation or first sync. Does NOT enter the app. */
  setAuth: (user: AuthUser, accessToken: string, refreshToken: string) => Promise<void>;
  /** Enter the app (after first sync). */
  enterApp: () => void;
  logout: (reason?: LogoutReason) => Promise<void>;
  initializeAuth: () => Promise<AuthInitResult>;
}

const toProfile = (u: AuthUser): SessionProfile => ({ id: u.id, fullName: u.fullName, role: u.role });

export const useAuthStore = create<AuthState>((set, get) => ({
  isAuthenticated: false,
  isLoading: true,
  user: null,
  phase: "booting",
  hasMpinSession: false,
  lockedProfile: null,
  notice: null,

  bootstrap: async () => {
    try {
      const s = await secureStorage.readSession();
      const hasSession = Boolean(s.accessToken || s.refreshToken);
      const hasMpin = typeof s.mpin === "string" && s.mpin.length === 4;
      console.info(`[auth] startup: session=${hasSession ? "yes" : "no"} mpin=${hasMpin ? "yes" : "no"}`);
      const skippedMpin = s.mpinSkippedOwnerId != null && s.mpinSkippedOwnerId === s.profile?.id;
      let phase: AuthPhase;
      if (!hasSession) phase = "login";
      else if (hasMpin) phase = "mpin_unlock";
      else if (skippedMpin) phase = "resume";
      else phase = "create_mpin";
      set({
        phase,
        hasMpinSession: hasSession && hasMpin,
        lockedProfile: hasSession ? s.profile : null,
        // An MPIN without a session means the session ended while the app was closed.
        notice: !hasSession && hasMpin ? SESSION_ENDED_NOTICE : null,
        isAuthenticated: false,
        isLoading: false,
      });
    } catch (err) {
      // Keystore read failed twice: show the login form, but delete NOTHING (the next start may read fine).
      console.warn(`[auth] startup: secure storage unreadable (${(err as Error)?.name ?? "error"}); nothing deleted`);
      set({ phase: "login", hasMpinSession: false, notice: STORAGE_ERROR_NOTICE, isAuthenticated: false, isLoading: false });
    }
  },

  setPhase: (phase) => set({ phase }),
  clearNotice: () => set({ notice: null }),

  setAuth: async (user: AuthUser, accessToken: string, refreshToken: string) => {
    await secureStorage.setAccessToken(accessToken);
    await secureStorage.setRefreshToken(refreshToken);
    await secureStorage.setProfile(toProfile(user)).catch(() => undefined);
    let keepMpin = false;
    let skippedMpin = false;
    try {
      const s = await secureStorage.readSession();
      // Reuse the MPIN only if THIS account created it; anyone else must create their own.
      keepMpin = s.mpin?.length === 4 && s.mpinOwnerId === user.id;
      // MPIN setup is offered once per account on this phone: an account that skipped it is not asked again.
      skippedMpin = !keepMpin && s.mpinSkippedOwnerId === user.id;
    } catch {
      keepMpin = false;
      skippedMpin = false;
    }
    if (!keepMpin) await secureStorage.clearMpin();
    if (!keepMpin && !skippedMpin) await secureStorage.clearMpinSkipped();
    set({
      user,
      lockedProfile: toProfile(user),
      isAuthenticated: false, // the MPIN step / first sync come first
      isLoading: false,
      notice: null,
      phase: keepMpin || skippedMpin ? "first_sync" : "create_mpin",
    });
  },

  enterApp: () => {
    if (!get().user) return; // never enter without the server-confirmed user
    set({ isAuthenticated: true, hasMpinSession: true, notice: null });
  },

  logout: async (reason: LogoutReason = "user") => {
    console.info(`[auth] signed out (reason=${reason})`);
    stopLiveNotifications(); // before the server ends the session
    try {
      const refreshToken = await secureStorage.getRefreshToken();
      if (refreshToken) {
        const { authApi } = await import("./api/authApi");
        await authApi.logout(refreshToken);
      }
    } catch {
      // Ignore network errors on logout to guarantee clean local state
    } finally {
      // Nobody is on duty on this phone after signing out.
      try {
        const { onPunchOut } = await import("../attendance/tracker/attendanceTracker");
        await onPunchOut();
      } catch {
        // best-effort
      }
      await secureStorage.clearTokens();
      const serverEnded = reason === "refresh_rejected" || reason === "no_refresh_token" || reason === "account_blocked";
      set({
        isAuthenticated: false,
        user: null,
        isLoading: false,
        phase: "login",
        hasMpinSession: false,
        lockedProfile: null,
        notice: serverEnded ? SESSION_ENDED_NOTICE : null,
      });
    }
  },

  initializeAuth: async () => {
    const [accessToken, refreshToken] = await Promise.all([
      secureStorage.getAccessToken(),
      secureStorage.getRefreshToken(),
    ]);
    if (!accessToken && !refreshToken) {
      set({ isAuthenticated: false, user: null, isLoading: false, phase: "login", hasMpinSession: false, notice: SESSION_ENDED_NOTICE });
      return "signed_out";
    }

    try {
      const { authApi } = await import("./api/authApi");
      const me = await authApi.getMe();
      const user: AuthUser = {
        id: me.id,
        email: me.email,
        fullName: me.full_name,
        role: me.role as Role,
        phone: (me as { phone?: string }).phone,
        permissions: me.permissions,
      };
      await secureStorage.setProfile(toProfile(user)).catch(() => undefined);
      set({ isAuthenticated: true, user, lockedProfile: toProfile(user), hasMpinSession: true, isLoading: false, notice: null });
      return "authenticated";
    } catch (err) {
      if (isSessionRejection(err)) {
        console.info("[auth] session check: server ended the session");
        await secureStorage.clearTokens();
        set({
          isAuthenticated: false,
          user: null,
          isLoading: false,
          phase: "login",
          hasMpinSession: false,
          lockedProfile: null,
          notice: SESSION_ENDED_NOTICE,
        });
        return "signed_out";
      }
      // No verdict from the server: keep the tokens (and the MPIN) so the user can unlock again once online.
      console.warn("[auth] session check deferred: server unreachable, session kept");
      set({ isAuthenticated: false, isLoading: false });
      return "unreachable";
    }
  },
}));
