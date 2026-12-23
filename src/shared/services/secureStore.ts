import * as SecureStore from "expo-secure-store";

const ACCESS_TOKEN_KEY = "mediate_access_token";
const REFRESH_TOKEN_KEY = "mediate_refresh_token";
const MPIN_KEY = "mediate_user_mpin";
/** User id of the account that created the MPIN: another account signing in on this phone must not inherit it. */
const MPIN_OWNER_KEY = "mediate_user_mpin_owner";
/**
 * User id of the account that chose "Skip" on MPIN setup. That account is not asked to create an MPIN again on this
 * phone and opens without one; another account signing in still gets the MPIN screen. Cleared when an MPIN is set.
 */
const MPIN_SKIPPED_KEY = "mediate_mpin_skipped_owner";
/** Display name and role for the MPIN screen ("Welcome back, Ravi"). Not a secret, kept with the session. */
const PROFILE_KEY = "mediate_session_profile";

/** Reading secure storage failed (keystore error). This is NOT the same as "nothing stored". */
export class SecureStorageReadError extends Error {
  constructor(key: string, cause: unknown) {
    super(`Secure storage read failed for ${key}`);
    this.name = "SecureStorageReadError";
    (this as { cause?: unknown }).cause = cause;
  }
}

export interface SessionProfile {
  id: number;
  fullName: string;
  role: string;
}

export interface StoredSession {
  accessToken: string | null;
  refreshToken: string | null;
  mpin: string | null;
  mpinOwnerId: number | null;
  /** Account that skipped MPIN setup on this phone (see MPIN_SKIPPED_KEY). */
  mpinSkippedOwnerId: number | null;
  profile: SessionProfile | null;
}

/** Read one key; retry once on a keystore error, then throw SecureStorageReadError (never report "absent" on failure). */
async function readStrict(key: string): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(key);
  } catch {
    await new Promise((r) => setTimeout(r, 250));
    try {
      return await SecureStore.getItemAsync(key);
    } catch (err) {
      throw new SecureStorageReadError(key, err);
    }
  }
}

function parseUserId(raw: string | null): number | null {
  return raw != null && /^\d+$/.test(raw) ? Number(raw) : null;
}

function parseProfile(raw: string | null): SessionProfile | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as Partial<SessionProfile>;
    return typeof p.id === "number" && typeof p.fullName === "string" ? { id: p.id, fullName: p.fullName, role: String(p.role ?? "") } : null;
  } catch {
    return null;
  }
}

/*
 * In-memory copy of the access token, so the API client does not read the Android Keystore / iOS Keychain on
 * every request. Only this module reads or writes ACCESS_TOKEN_KEY, so it can keep the copy exact:
 *   - filled only by a read that SUCCEEDED (a failed lenient read returns null and is never remembered);
 *   - replaced after setAccessToken's keystore write succeeds, dropped if that write fails;
 *   - dropped by clearTokens (logout / session end), so the next read goes back to the keystore.
 * `generation` changes on every set/clear: a read that started before a set/clear cannot store its older value.
 * Lives only in this JS process; nothing is persisted.
 */
let accessCache: { value: string | null } | null = null;
let generation = 0;

function rememberAccess(value: string | null, readGeneration: number): void {
  if (readGeneration === generation) accessCache = { value };
}

/** Test helper: forget the in-memory copy (tests that change the mocked keystore directly between cases). */
export function __resetAccessTokenCacheForTests(): void {
  accessCache = null;
  generation += 1;
}

async function deleteQuietly(key: string): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(key);
  } catch {
    // already absent
  }
}

export const secureStorage = {
  /**
   * Everything the sign-in flow needs, read strictly: throws SecureStorageReadError when the keystore cannot be
   * read, so a temporary failure is never mistaken for "signed out".
   */
  async readSession(): Promise<StoredSession> {
    const readGeneration = generation;
    const [accessToken, refreshToken, mpin, owner, skipped, profile] = await Promise.all([
      readStrict(ACCESS_TOKEN_KEY),
      readStrict(REFRESH_TOKEN_KEY),
      readStrict(MPIN_KEY),
      readStrict(MPIN_OWNER_KEY),
      readStrict(MPIN_SKIPPED_KEY),
      readStrict(PROFILE_KEY),
    ]);
    rememberAccess(accessToken, readGeneration);
    return {
      accessToken,
      refreshToken,
      mpin,
      mpinOwnerId: parseUserId(owner),
      mpinSkippedOwnerId: parseUserId(skipped),
      profile: parseProfile(profile),
    };
  },

  /** Strict read of the refresh token (throws SecureStorageReadError on a keystore failure). */
  getRefreshTokenStrict(): Promise<string | null> {
    return readStrict(REFRESH_TOKEN_KEY);
  },

  // Lenient getters: return null on failure. Fine for attaching a header; never use them to decide a sign-out.
  async getAccessToken(): Promise<string | null> {
    if (accessCache) return accessCache.value;
    const readGeneration = generation;
    try {
      const value = await SecureStore.getItemAsync(ACCESS_TOKEN_KEY);
      rememberAccess(value, readGeneration);
      return value;
    } catch {
      return null; // not remembered: the next call tries the keystore again
    }
  },

  async setAccessToken(token: string): Promise<void> {
    generation += 1;
    accessCache = null;
    await SecureStore.setItemAsync(ACCESS_TOKEN_KEY, token); // throws: copy stays dropped, next read asks the keystore
    generation += 1;
    accessCache = { value: token };
  },

  async getRefreshToken(): Promise<string | null> {
    try {
      return await SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
    } catch {
      return null;
    }
  },

  async setRefreshToken(token: string): Promise<void> {
    await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, token);
  },

  async getMpin(): Promise<string | null> {
    try {
      return await SecureStore.getItemAsync(MPIN_KEY);
    } catch {
      return null;
    }
  },

  /** Saves the MPIN; with `ownerId`, ties it to that account. */
  async setMpin(mpin: string, ownerId?: number): Promise<void> {
    await SecureStore.setItemAsync(MPIN_KEY, mpin);
    if (ownerId != null) await SecureStore.setItemAsync(MPIN_OWNER_KEY, String(ownerId));
    await deleteQuietly(MPIN_SKIPPED_KEY); // an MPIN now protects this phone
  },

  /** Remembers that this account skipped MPIN setup (it will not be asked again on this phone). */
  async setMpinSkipped(ownerId: number): Promise<void> {
    await SecureStore.setItemAsync(MPIN_SKIPPED_KEY, String(ownerId));
  },

  async clearMpinSkipped(): Promise<void> {
    await deleteQuietly(MPIN_SKIPPED_KEY);
  },

  async clearMpin(): Promise<void> {
    await deleteQuietly(MPIN_KEY);
    await deleteQuietly(MPIN_OWNER_KEY);
  },

  async setProfile(profile: SessionProfile): Promise<void> {
    await SecureStore.setItemAsync(PROFILE_KEY, JSON.stringify(profile));
  },

  async clearTokens(): Promise<void> {
    generation += 1;
    accessCache = null;
    await deleteQuietly(ACCESS_TOKEN_KEY);
    generation += 1;
    accessCache = null;
    await deleteQuietly(REFRESH_TOKEN_KEY);
    await deleteQuietly(PROFILE_KEY);
  },
};
