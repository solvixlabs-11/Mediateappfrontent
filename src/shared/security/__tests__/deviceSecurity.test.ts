import { shouldBlockForDeveloperOptions, type DeviceSecurityStatus } from "../deviceSecurity";

jest.mock("react-native", () => ({ Platform: { OS: "android", Version: 34 }, NativeModules: {} }));
jest.mock("expo-secure-store", () => ({ getItemAsync: jest.fn(), setItemAsync: jest.fn() }));

const base: DeviceSecurityStatus = {
  available: true,
  developerOptions: false,
  usbDebugging: false,
  isRooted: false,
  isEmulator: false,
  debuggerAttached: false,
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
