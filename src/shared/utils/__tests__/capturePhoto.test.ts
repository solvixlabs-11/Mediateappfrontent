import { Alert } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { captureVisitPhoto } from "../capturePhoto";
import { ensurePermission } from "../../permissions/permissions";

jest.mock("react-native", () => ({ Alert: { alert: jest.fn() } }));
jest.mock("../../permissions/permissions", () => ({ ensurePermission: jest.fn() }));
jest.mock("expo-image-picker", () => ({
  requestCameraPermissionsAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
}));

const mockedPicker = ImagePicker as unknown as {
  requestCameraPermissionsAsync: jest.Mock;
  launchCameraAsync: jest.Mock;
};

describe("captureVisitPhoto", () => {
  let alertSpy: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    alertSpy = Alert.alert as unknown as jest.Mock;
    (ensurePermission as jest.Mock).mockResolvedValue(true);
  });

  it("returns the real photo URI the camera produced", async () => {
    mockedPicker.requestCameraPermissionsAsync.mockResolvedValue({ granted: true });
    mockedPicker.launchCameraAsync.mockResolvedValue({ canceled: false, assets: [{ uri: "file:///cache/photo.jpg" }] });
    await expect(captureVisitPhoto("msg")).resolves.toBe("file:///cache/photo.jpg");
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it("asks for the camera permission with the caller's reason; returns null without opening the camera when refused", async () => {
    (ensurePermission as jest.Mock).mockResolvedValue(false);
    await expect(captureVisitPhoto("Camera access is needed")).resolves.toBeNull();
    expect(ensurePermission).toHaveBeenCalledWith("camera", { reason: "Camera access is needed" });
    expect(mockedPicker.launchCameraAsync).not.toHaveBeenCalled();
  });

  it("returns null silently when the user cancels", async () => {
    mockedPicker.requestCameraPermissionsAsync.mockResolvedValue({ granted: true });
    mockedPicker.launchCameraAsync.mockResolvedValue({ canceled: true, assets: null });
    await expect(captureVisitPhoto("msg")).resolves.toBeNull();
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it("shows an error and NEVER returns a stock image when the camera throws", async () => {
    mockedPicker.requestCameraPermissionsAsync.mockResolvedValue({ granted: true });
    mockedPicker.launchCameraAsync.mockRejectedValue(new Error("no camera"));
    const uri = await captureVisitPhoto("msg");
    expect(uri).toBeNull();
    expect(alertSpy).toHaveBeenCalledWith("Camera unavailable", expect.any(String));
  });
});
