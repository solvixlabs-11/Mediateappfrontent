// The sign-in sequence: which screen shows at startup and after a code sign-in, and what is kept or cleared.
const mockKeystore: Record<string, string> = {};
let mockReadFails = 0; // number of upcoming getItemAsync calls that throw (keystore error)

jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(async (key: string) => {
    if (mockReadFails > 0) {
      mockReadFails -= 1;
      throw new Error("KeyStore unavailable");
    }
    return mockKeystore[key] ?? null;
  }),
  setItemAsync: jest.fn(async (key: string, val: string) => {
    mockKeystore[key] = val;
  }),
  deleteItemAsync: jest.fn(async (key: string) => {
    delete mockKeystore[key];
  }),
}));

const mockServerLogout = jest.fn(async (_refreshToken: string) => ({ message: "ok" }));
jest.mock("../api/authApi", () => ({ authApi: { logout: (t: string) => mockServerLogout(t), getMe: jest.fn() } }));
jest.mock("../../attendance/tracker/attendanceTracker", () => ({ onPunchOut: jest.fn(async () => undefined) }));

import { useAuthStore, type AuthUser } from "../store";
import { __resetAccessTokenCacheForTests } from "../../../shared/services/secureStore";

const K = {
  access: "mediate_access_token",
  refresh: "mediate_refresh_token",
  mpin: "mediate_user_mpin",
  owner: "mediate_user_mpin_owner",
  profile: "mediate_session_profile",
  skipped: "mediate_mpin_skipped_owner",
};

const MR10: AuthUser = { id: 377, email: "mr10@example.test", fullName: "Test MR 10", role: "MR", permissions: [] };

function storeSession(): void {
  mockKeystore[K.access] = "a";
  mockKeystore[K.refresh] = "r";
  mockKeystore[K.profile] = JSON.stringify({ id: 377, fullName: "Test MR 10", role: "MR" });
}

beforeEach(() => {
  for (const k of Object.keys(mockKeystore)) delete mockKeystore[k];
  __resetAccessTokenCacheForTests(); // the keystore is replaced behind secureStorage's back between cases
  mockReadFails = 0;
  jest.clearAllMocks();
  jest.spyOn(console, "info").mockImplementation(() => undefined);
  jest.spyOn(console, "warn").mockImplementation(() => undefined);
  useAuthStore.setState({
    isAuthenticated: false,
    isLoading: true,
    user: null,
    phase: "booting",
    hasMpinSession: false,
    lockedProfile: null,
    notice: null,
  });
});

afterEach(() => jest.restoreAllMocks());

const state = () => useAuthStore.getState();

describe("startup always picks the same screen for the same stored state", () => {
  it("nothing stored: login form, no notice", async () => {
    await state().bootstrap();
    expect(state().phase).toBe("login");
    expect(state().notice).toBeNull();
    expect(state().hasMpinSession).toBe(false);
  });

  it("session + MPIN: MPIN screen, and the app is NOT entered without the MPIN", async () => {
    storeSession();
    mockKeystore[K.mpin] = "1234";
    mockKeystore[K.owner] = "377";

    await state().bootstrap();

    expect(state().phase).toBe("mpin_unlock");
    expect(state().isAuthenticated).toBe(false);
    expect(state().hasMpinSession).toBe(true);
    expect(state().lockedProfile?.fullName).toBe("Test MR 10"); // "Welcome back, Test" without a server call
  });

  it("session without MPIN: MPIN creation before anything else", async () => {
    storeSession();
    await state().bootstrap();
    expect(state().phase).toBe("create_mpin");
    expect(state().isAuthenticated).toBe(false);
  });

  it("MPIN but no session: login form explaining that the session ended (no MPIN option)", async () => {
    mockKeystore[K.mpin] = "1234";
    await state().bootstrap();
    expect(state().phase).toBe("login");
    expect(state().hasMpinSession).toBe(false);
    expect(state().notice).toMatch(/session has ended/i);
  });

  it("a single keystore hiccup is retried and the session is still found", async () => {
    storeSession();
    mockKeystore[K.mpin] = "1234";
    mockReadFails = 1;
    await state().bootstrap();
    expect(state().phase).toBe("mpin_unlock");
  });

  it("keystore unreadable: login form with an explanation, and NOTHING is deleted", async () => {
    storeSession();
    mockKeystore[K.mpin] = "1234";
    mockReadFails = 100;

    await state().bootstrap();

    expect(state().phase).toBe("login");
    expect(state().notice).toMatch(/could not read/i);
    expect(mockKeystore[K.refresh]).toBe("r");
    expect(mockKeystore[K.mpin]).toBe("1234");
  });
});

describe("after a code sign-in", () => {
  it("first sign-in on this phone: create an MPIN, app not entered yet", async () => {
    await state().setAuth(MR10, "a", "r");
    expect(state().phase).toBe("create_mpin");
    expect(state().isAuthenticated).toBe(false);
    expect(mockKeystore[K.refresh]).toBe("r");
  });

  it("same account signs in again: its MPIN is kept, straight to first sync", async () => {
    mockKeystore[K.mpin] = "1234";
    mockKeystore[K.owner] = "377";
    await state().setAuth(MR10, "a", "r");
    expect(state().phase).toBe("first_sync");
    expect(mockKeystore[K.mpin]).toBe("1234");
  });

  it("a different account signs in: the previous account's MPIN is removed and a new one is created", async () => {
    mockKeystore[K.mpin] = "1234";
    mockKeystore[K.owner] = "1";
    await state().setAuth(MR10, "a", "r");
    expect(state().phase).toBe("create_mpin");
    expect(mockKeystore[K.mpin]).toBeUndefined();
  });

  it("an older MPIN with no recorded owner is not reused", async () => {
    mockKeystore[K.mpin] = "1234";
    await state().setAuth(MR10, "a", "r");
    expect(state().phase).toBe("create_mpin");
  });

  it("first sync done: enters the app", async () => {
    await state().setAuth(MR10, "a", "r");
    state().enterApp();
    expect(state().isAuthenticated).toBe(true);
  });

  it("enterApp without a server-confirmed user does nothing", () => {
    state().enterApp();
    expect(state().isAuthenticated).toBe(false);
  });
});

describe("skipping MPIN setup", () => {
  it("session whose account skipped the MPIN: opens via a session check, MPIN creation is not shown again", async () => {
    storeSession();
    mockKeystore[K.skipped] = "377";
    await state().bootstrap();
    expect(state().phase).toBe("resume");
    expect(state().isAuthenticated).toBe(false); // entered only after the server confirms the session
  });

  it("a skip recorded by another account does not apply: MPIN creation", async () => {
    storeSession();
    mockKeystore[K.skipped] = "1";
    await state().bootstrap();
    expect(state().phase).toBe("create_mpin");
  });

  it("an MPIN always wins over an old skip: MPIN screen", async () => {
    storeSession();
    mockKeystore[K.mpin] = "1234";
    mockKeystore[K.owner] = "377";
    mockKeystore[K.skipped] = "377";
    await state().bootstrap();
    expect(state().phase).toBe("mpin_unlock");
  });

  it("same account signs in again after skipping: not asked again, straight to first sync", async () => {
    mockKeystore[K.skipped] = "377";
    await state().setAuth(MR10, "a", "r");
    expect(state().phase).toBe("first_sync");
    expect(mockKeystore[K.skipped]).toBe("377");
  });

  it("a different account signs in: the old skip is cleared and MPIN creation is offered", async () => {
    mockKeystore[K.skipped] = "1";
    await state().setAuth(MR10, "a", "r");
    expect(state().phase).toBe("create_mpin");
    expect(mockKeystore[K.skipped]).toBeUndefined();
  });

  it("setting an MPIN later clears the skip", async () => {
    const { secureStorage } = await import("../../../shared/services/secureStore");
    mockKeystore[K.skipped] = "377";
    await secureStorage.setMpin("4321", 377);
    expect(mockKeystore[K.skipped]).toBeUndefined();
    expect(mockKeystore[K.mpin]).toBe("4321");
  });

  it("logout keeps the skip, like it keeps the MPIN", async () => {
    storeSession();
    mockKeystore[K.skipped] = "377";
    await state().logout();
    expect(mockKeystore[K.skipped]).toBe("377");
  });
});

describe("logout", () => {
  it("user logout: tokens and profile cleared, this account's MPIN kept, plain login page", async () => {
    storeSession();
    mockKeystore[K.mpin] = "1234";
    mockKeystore[K.owner] = "377";

    await state().logout();

    expect(mockServerLogout).toHaveBeenCalledWith("r");
    expect(mockKeystore[K.access]).toBeUndefined();
    expect(mockKeystore[K.refresh]).toBeUndefined();
    expect(mockKeystore[K.profile]).toBeUndefined();
    expect(mockKeystore[K.mpin]).toBe("1234");
    expect(state().phase).toBe("login");
    expect(state().notice).toBeNull();
  });

  it("server-ended session: login page says why", async () => {
    storeSession();
    await state().logout("refresh_rejected");
    expect(state().notice).toMatch(/session has ended/i);
  });

  it("logout while offline still clears the phone (server call fails quietly)", async () => {
    storeSession();
    mockServerLogout.mockRejectedValueOnce(new Error("Network Error"));
    await state().logout("switch_account");
    expect(mockKeystore[K.refresh]).toBeUndefined();
  });

  it("the reason is logged without any token value", async () => {
    storeSession();
    await state().logout("forgot_mpin");
    const logged = (console.info as jest.Mock).mock.calls.flat().join(" ");
    expect(logged).toContain("[auth] signed out (reason=forgot_mpin)");
    expect(logged).not.toMatch(/\b(a|r)\b.*token/);
  });
});
