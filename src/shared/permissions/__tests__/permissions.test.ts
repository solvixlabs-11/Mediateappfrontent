const PermissionsAndroid = {
  PERMISSIONS: { POST_NOTIFICATIONS: "android.permission.POST_NOTIFICATIONS" },
  RESULTS: { GRANTED: "granted", DENIED: "denied", NEVER_ASK_AGAIN: "never_ask_again" },
  check: jest.fn(),
  request: jest.fn(),
};
const Linking = { openSettings: jest.fn().mockResolvedValue(undefined) };
const tracker = {
  areNotificationsEnabled: jest.fn(),
  openNotificationSettings: jest.fn().mockResolvedValue(true),
};

jest.mock("react-native", () => ({
  Platform: { OS: "android", Version: 34 },
  NativeModules: { AttendanceTracker: tracker },
  PermissionsAndroid,
  Linking,
}));
jest.mock("expo-location", () => ({
  getForegroundPermissionsAsync: jest.fn(),
  requestForegroundPermissionsAsync: jest.fn(),
  hasServicesEnabledAsync: jest.fn(),
  enableNetworkProviderAsync: jest.fn(),
}));
jest.mock("expo-image-picker", () => ({
  getCameraPermissionsAsync: jest.fn(),
  requestCameraPermissionsAsync: jest.fn(),
}));
// Dialogs: tap the button whose label is in `answer` (or the last one).
let answer: string | null = null;
const alertCalls: string[] = [];
jest.mock("../../components/alert", () => ({
  AppAlert: {
    alert: (title: string, _msg: string, buttons: { text: string; onPress?: () => void }[]) => {
      alertCalls.push(title);
      const b = buttons.find((x) => x.text === answer) ?? buttons[buttons.length - 1];
      b.onPress?.();
    },
  },
}));

import * as Location from "expo-location";
import * as ImagePicker from "expo-image-picker";
import { ensurePermission, getPermissionInfo } from "../permissions";

const loc = Location as unknown as Record<string, jest.Mock>;
const cam = ImagePicker as unknown as Record<string, jest.Mock>;
const perm = (granted: boolean, status: string, canAskAgain = true, accuracy?: string) => ({
  granted,
  status,
  canAskAgain,
  ...(accuracy ? { android: { accuracy } } : {}),
});

describe("permissions", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    alertCalls.length = 0;
    answer = null;
  });

  it("reports approximate-only location as limited", async () => {
    loc.getForegroundPermissionsAsync.mockResolvedValue(perm(true, "granted", true, "coarse"));
    expect((await getPermissionInfo("location")).state).toBe("limited");
  });

  it("does not prompt when already granted", async () => {
    loc.getForegroundPermissionsAsync.mockResolvedValue(perm(true, "granted", true, "fine"));
    await expect(ensurePermission("location")).resolves.toBe(true);
    expect(alertCalls).toEqual([]);
    expect(loc.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  });

  it("explains first, then asks the system", async () => {
    cam.getCameraPermissionsAsync.mockResolvedValue(perm(false, "undetermined"));
    cam.requestCameraPermissionsAsync.mockResolvedValue(perm(true, "granted"));
    answer = "Continue";
    await expect(ensurePermission("camera", { reason: "To attach a visit photo." })).resolves.toBe(true);
    expect(alertCalls).toEqual(["Allow Camera"]);
  });

  it("does not show the system dialog when the user declines the explanation", async () => {
    cam.getCameraPermissionsAsync.mockResolvedValue(perm(false, "undetermined"));
    answer = "Not now";
    await expect(ensurePermission("camera")).resolves.toBe(false);
    expect(cam.requestCameraPermissionsAsync).not.toHaveBeenCalled();
  });

  it("offers the settings page when permanently denied", async () => {
    loc.getForegroundPermissionsAsync.mockResolvedValue(perm(false, "denied", false));
    answer = "Open Settings";
    await expect(ensurePermission("location")).resolves.toBe(false);
    expect(Linking.openSettings).toHaveBeenCalled();
    expect(loc.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  });

  it("stays silent when the caller shows its own message (settingsPrompt: false)", async () => {
    loc.getForegroundPermissionsAsync.mockResolvedValue(perm(false, "denied", false));
    await expect(ensurePermission("location", { settingsPrompt: false })).resolves.toBe(false);
    expect(alertCalls).toEqual([]);
  });

  it("Android 13+: 'never ask again' on notifications leads to the app's notification settings", async () => {
    tracker.areNotificationsEnabled.mockResolvedValue(false);
    PermissionsAndroid.check.mockResolvedValue(false);
    PermissionsAndroid.request.mockResolvedValue("never_ask_again");
    answer = null; // last button each time: "Continue", then "Open Settings"
    await expect(ensurePermission("notifications")).resolves.toBe(false);
    expect(tracker.openNotificationSettings).toHaveBeenCalled();
  });

  it("notifications granted but switched off for the app count as blocked", async () => {
    tracker.areNotificationsEnabled.mockResolvedValue(false);
    PermissionsAndroid.check.mockResolvedValue(true);
    expect((await getPermissionInfo("notifications")).state).toBe("blocked");
  });
});
