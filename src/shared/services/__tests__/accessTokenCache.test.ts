// P1-7: the access token is kept in memory so the API client does not read the keystore on every request.
// These tests pin down when the in-memory copy is used, refreshed and dropped.
const mockKeystore: Record<string, string> = {};
let mockReadFails = 0;
let mockWriteFails = 0;

jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(async (key: string) => {
    if (mockReadFails > 0) {
      mockReadFails -= 1;
      throw new Error("KeyStore unavailable");
    }
    return mockKeystore[key] ?? null;
  }),
  setItemAsync: jest.fn(async (key: string, val: string) => {
    if (mockWriteFails > 0) {
      mockWriteFails -= 1;
      throw new Error("KeyStore write failed");
    }
    mockKeystore[key] = val;
  }),
  deleteItemAsync: jest.fn(async (key: string) => {
    delete mockKeystore[key];
  }),
}));

import * as SecureStore from "expo-secure-store";
import { __resetAccessTokenCacheForTests, secureStorage } from "../secureStore";

const ACCESS = "mediate_access_token";
const accessReads = () => (SecureStore.getItemAsync as jest.Mock).mock.calls.filter(([k]) => k === ACCESS).length;

beforeEach(() => {
  for (const k of Object.keys(mockKeystore)) delete mockKeystore[k];
  mockReadFails = 0;
  mockWriteFails = 0;
  __resetAccessTokenCacheForTests();
  jest.clearAllMocks();
});

describe("access token in-memory copy", () => {
  it("reads the keystore once, then serves later requests from memory", async () => {
    mockKeystore[ACCESS] = "a1";
    for (let i = 0; i < 5; i++) expect(await secureStorage.getAccessToken()).toBe("a1");
    expect(accessReads()).toBe(1);
  });

  it("setAccessToken (login / refresh) writes the keystore and is served without a read", async () => {
    await secureStorage.setAccessToken("a2");
    expect(mockKeystore[ACCESS]).toBe("a2");
    expect(await secureStorage.getAccessToken()).toBe("a2");
    expect(accessReads()).toBe(0);
  });

  it("a refreshed token replaces the old one at once", async () => {
    mockKeystore[ACCESS] = "old";
    expect(await secureStorage.getAccessToken()).toBe("old");
    await secureStorage.setAccessToken("new");
    expect(await secureStorage.getAccessToken()).toBe("new");
  });

  it("clearTokens (logout) drops the copy: no stale token is attached afterwards", async () => {
    await secureStorage.setAccessToken("a3");
    await secureStorage.clearTokens();
    expect(mockKeystore[ACCESS]).toBeUndefined();
    expect(await secureStorage.getAccessToken()).toBeNull();
    expect(accessReads()).toBe(1); // went back to the keystore once
  });

  it("a failed keystore read returns null and is NOT remembered", async () => {
    mockKeystore[ACCESS] = "a4";
    mockReadFails = 1;
    expect(await secureStorage.getAccessToken()).toBeNull();
    expect(await secureStorage.getAccessToken()).toBe("a4");
    expect(accessReads()).toBe(2);
  });

  it("a failed keystore write is not remembered and still throws", async () => {
    mockKeystore[ACCESS] = "kept";
    expect(await secureStorage.getAccessToken()).toBe("kept");
    mockWriteFails = 1;
    await expect(secureStorage.setAccessToken("lost")).rejects.toThrow("KeyStore write failed");
    expect(await secureStorage.getAccessToken()).toBe("kept"); // re-read from the keystore, not "lost"
  });

  it("a read that started before a set cannot overwrite the newer token", async () => {
    mockKeystore[ACCESS] = "stale";
    let release!: () => void;
    (SecureStore.getItemAsync as jest.Mock).mockImplementationOnce(
      (key: string) => new Promise((resolve) => (release = () => resolve(mockKeystore[key] === undefined ? null : "stale"))),
    );
    const slowRead = secureStorage.getAccessToken();
    await secureStorage.setAccessToken("fresh");
    release();
    expect(await slowRead).toBe("stale"); // what the keystore said when that read began
    expect(await secureStorage.getAccessToken()).toBe("fresh");
  });

  it("readSession seeds the copy, so the first API request needs no keystore read", async () => {
    mockKeystore[ACCESS] = "a5";
    mockKeystore["mediate_refresh_token"] = "r5";
    const s = await secureStorage.readSession();
    expect(s.accessToken).toBe("a5");
    const before = accessReads();
    expect(await secureStorage.getAccessToken()).toBe("a5");
    expect(accessReads()).toBe(before);
  });

  it("no token stored: null is remembered until a token is set", async () => {
    expect(await secureStorage.getAccessToken()).toBeNull();
    expect(await secureStorage.getAccessToken()).toBeNull();
    expect(accessReads()).toBe(1);
    await secureStorage.setAccessToken("a6");
    expect(await secureStorage.getAccessToken()).toBe("a6");
  });
});
