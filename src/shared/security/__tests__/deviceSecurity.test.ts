import { decideGate, shouldBlockForDeveloperOptions, type DeviceSecurityStatus } from "../deviceSecurity";
import { recentMockLocationDetected, recordLocationReading, MOCK_READING_WINDOW_MS } from "../mockLocation";

jest.mock("react-native", () => ({ Platform: { OS: "android", Version: 34 }, NativeModules: {} }));
jest.mock("expo-secure-store", () => ({ getItemAsync: jest.fn(), setItemAsync: jest.fn() }));

const base: DeviceSecurityStatus = {
  available: true,
  developerOptions: false,
  usbDebugging: false,
  isRooted: false,
  isEmulator: false,
  debuggerAttached: false,
  debugBuild: false,
  mockLocationSetting: false,
};

describe("shouldBlockForDeveloperOptions", () => {
  it("blocks only when enforcing, the check ran, and Developer Options is on", () => {
    expect(shouldBlockForDeveloperOptions({ ...base, developerOptions: true }, true)).toBe(true);
    expect(shouldBlockForDeveloperOptions({ ...base, developerOptions: false }, true)).toBe(false);
  });

  it("never blocks when enforcement is off (debug builds) or the check was unavailable (Expo Go / iOS)", () => {
    expect(shouldBlockForDeveloperOptions({ ...base, developerOptions: true }, false)).toBe(false);
    expect(shouldBlockForDeveloperOptions({ ...base, available: false, developerOptions: true }, true)).toBe(false);
  });
});

describe("decideGate", () => {
  const verdict = (blocking: string[], flagged: string[] = [], debug_overrides_allowed = false) => ({
    blocking_reasons: blocking,
    flagged_reasons: flagged,
    debug_overrides_allowed,
  });

  it("follows the server verdict when online", () => {
    const d = decideGate({ ...base, developerOptions: true }, verdict(["DEVELOPER_OPTIONS_ENABLED"]), false);
    expect(d).toEqual({ block: true, reasons: ["DEVELOPER_OPTIONS_ENABLED"], warnings: [] });
  });

  it("does not lock the app for an admin-blocked device (only submissions are refused)", () => {
    expect(decideGate(base, verdict(["DEVICE_BLOCKED"])).block).toBe(false);
  });

  it("lets an exempt debug build through without nagging about Developer Options", () => {
    const d = decideGate(
      { ...base, developerOptions: true, debugBuild: true },
      verdict([], ["DEVELOPER_OPTIONS_ENABLED", "MOCK_LOCATION_ENABLED"], true),
    );
    expect(d.block).toBe(false);
    expect(d.warnings).toEqual(["MOCK_LOCATION_ENABLED"]);
  });

  it("a debug build is blocked when the server (production) says so", () => {
    const d = decideGate({ ...base, developerOptions: true, debugBuild: true }, verdict(["DEVELOPER_OPTIONS_ENABLED"]));
    expect(d.block).toBe(true);
  });

  it("offline: a release build still blocks Developer Options locally; a debug build does not", () => {
    expect(decideGate({ ...base, developerOptions: true }, null, true).block).toBe(true);
    expect(decideGate({ ...base, developerOptions: true, debugBuild: true }, null, false).block).toBe(false);
  });

  it("does nothing when the native module is unavailable", () => {
    expect(decideGate({ ...base, available: false, developerOptions: true }, verdict(["DEVELOPER_OPTIONS_ENABLED"])).block).toBe(false);
  });
});

describe("mock location readings", () => {
  it("are remembered for a limited window", () => {
    expect(recentMockLocationDetected()).toBe(false);
    recordLocationReading(false);
    expect(recentMockLocationDetected()).toBe(false);
    recordLocationReading(true);
    expect(recentMockLocationDetected()).toBe(true);
    expect(recentMockLocationDetected(Date.now() + MOCK_READING_WINDOW_MS + 1)).toBe(false);
    recordLocationReading(false); // a genuine fix clears it
    expect(recentMockLocationDetected()).toBe(false);
  });
});

describe("getDeviceId", () => {
  // Required lazily so the jest.mock calls above apply.
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const SecureStore = require("expo-secure-store") as { getItemAsync: jest.Mock; setItemAsync: jest.Mock };
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const mod = require("../deviceSecurity") as typeof import("../deviceSecurity");

  beforeEach(() => {
    mod.__resetDeviceIdCacheForTests();
    SecureStore.getItemAsync.mockReset();
    SecureStore.setItemAsync.mockReset();
  });

  it("returns the stored ID and never writes a new one", async () => {
    SecureStore.getItemAsync.mockResolvedValue("mr-stored");
    await expect(mod.getDeviceId()).resolves.toBe("mr-stored");
    expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
  });

  it("creates and stores an ID only when the read succeeded and found none", async () => {
    SecureStore.getItemAsync.mockResolvedValue(null);
    const id = await mod.getDeviceId();
    expect(id).toMatch(/^mr-[0-9a-f]{24}$/);
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith("mediate_device_id", id);
  });

  it("retries a failed read once and keeps the stored ID", async () => {
    SecureStore.getItemAsync.mockRejectedValueOnce(new Error("keystore busy")).mockResolvedValueOnce("mr-stored");
    await expect(mod.getDeviceId()).resolves.toBe("mr-stored");
    expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
  });

  it("throws DeviceIdUnavailableError and never overwrites the stored ID when the read keeps failing", async () => {
    SecureStore.getItemAsync.mockRejectedValue(new Error("keystore broken"));
    await expect(mod.getDeviceId()).rejects.toBeInstanceOf(mod.DeviceIdUnavailableError);
    expect(SecureStore.getItemAsync).toHaveBeenCalledTimes(2);
    expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
  });
});
