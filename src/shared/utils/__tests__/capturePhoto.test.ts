import { Alert } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { captureVisitPhoto, pickGalleryPhoto } from "../capturePhoto";
import { ensurePermission } from "../../permissions/permissions";
import { hasImageEditorHost, openImageEditor } from "../../imageEditor/imageEditorStore";
import { isImageEditorAvailable } from "../../imageEditor/processImage";

jest.mock("react-native", () => ({ Alert: { alert: jest.fn() } }));
jest.mock("../../permissions/permissions", () => ({ ensurePermission: jest.fn() }));
jest.mock("expo-image-picker", () => ({
  requestCameraPermissionsAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}));
jest.mock("../../imageEditor/imageEditorStore", () => ({ hasImageEditorHost: jest.fn(), openImageEditor: jest.fn() }));
jest.mock("../../imageEditor/processImage", () => ({ isImageEditorAvailable: jest.fn() }));

const mockedPicker = ImagePicker as unknown as {
  requestCameraPermissionsAsync: jest.Mock;
  launchCameraAsync: jest.Mock;
  launchImageLibraryAsync: jest.Mock;
};
const editor = openImageEditor as jest.Mock;
const useEditor = (on: boolean) => {
  (isImageEditorAvailable as jest.Mock).mockReturnValue(on);
  (hasImageEditorHost as jest.Mock).mockReturnValue(on);
};
const shot = (uri: string) => ({ canceled: false, assets: [{ uri, width: 4000, height: 3000 }] });

describe("captureVisitPhoto", () => {
  let alertSpy: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    alertSpy = Alert.alert as unknown as jest.Mock;
    (ensurePermission as jest.Mock).mockResolvedValue(true);
    useEditor(false);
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

  it("without the editor (older app build) keeps the system cropper", async () => {
    mockedPicker.launchCameraAsync.mockResolvedValue(shot("file:///cache/raw.jpg"));
    await captureVisitPhoto("msg");
    expect(mockedPicker.launchCameraAsync).toHaveBeenCalledWith({ allowsEditing: true, aspect: [4, 3], quality: 0.7 });
    expect(editor).not.toHaveBeenCalled();
  });

  describe("with the in-app editor", () => {
    beforeEach(() => useEditor(true));

    it("opens the camera without the system cropper and returns the edited photo", async () => {
      mockedPicker.launchCameraAsync.mockResolvedValue(shot("file:///cache/raw.jpg"));
      editor.mockResolvedValue({ status: "done", uri: "file:///cache/edited.jpg", width: 1440, height: 1080, sizeBytes: 200000 });
      await expect(captureVisitPhoto("msg")).resolves.toBe("file:///cache/edited.jpg");
      expect(mockedPicker.launchCameraAsync).toHaveBeenCalledWith({ mediaTypes: ["images"], quality: 1, exif: false });
      expect(editor).toHaveBeenCalledWith(expect.objectContaining({ uri: "file:///cache/raw.jpg", source: "camera", defaultAspect: "4:3" }));
    });

    it("Retake re-opens the camera and uses the new photo", async () => {
      mockedPicker.launchCameraAsync.mockResolvedValueOnce(shot("file:///cache/first.jpg")).mockResolvedValueOnce(shot("file:///cache/second.jpg"));
      editor.mockResolvedValueOnce({ status: "retake" }).mockResolvedValueOnce({ status: "done", uri: "file:///cache/second-edited.jpg", width: 1, height: 1, sizeBytes: 1 });
      await expect(captureVisitPhoto("msg")).resolves.toBe("file:///cache/second-edited.jpg");
      expect(mockedPicker.launchCameraAsync).toHaveBeenCalledTimes(2);
      expect(editor).toHaveBeenLastCalledWith(expect.objectContaining({ uri: "file:///cache/second.jpg" }));
    });

    it("cancelling the editor returns null without an error", async () => {
      mockedPicker.launchCameraAsync.mockResolvedValue(shot("file:///cache/raw.jpg"));
      editor.mockResolvedValue({ status: "cancel" });
      await expect(captureVisitPhoto("msg")).resolves.toBeNull();
      expect(alertSpy).not.toHaveBeenCalled();
    });
  });
});

describe("pickGalleryPhoto", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useEditor(true);
  });

  it("edits the picked photo (square by default) and returns a JPEG upload description", async () => {
    mockedPicker.launchImageLibraryAsync.mockResolvedValue(shot("content://media/1"));
    editor.mockResolvedValue({ status: "done", uri: "file:///cache/sq.jpg", width: 1080, height: 1080, sizeBytes: 150000 });
    const photo = await pickGalleryPhoto();
    expect(editor).toHaveBeenCalledWith(expect.objectContaining({ source: "gallery", defaultAspect: "1:1" }));
    expect(photo).toMatchObject({ uri: "file:///cache/sq.jpg", mimeType: "image/jpeg", width: 1080, height: 1080, sizeBytes: 150000 });
    expect(photo?.fileName).toMatch(/\.jpg$/);
  });

  it("Choose another re-opens the gallery; cancelling the gallery returns null", async () => {
    mockedPicker.launchImageLibraryAsync.mockResolvedValueOnce(shot("content://media/1")).mockResolvedValueOnce({ canceled: true, assets: null });
    editor.mockResolvedValueOnce({ status: "retake" });
    await expect(pickGalleryPhoto()).resolves.toBeNull();
    expect(mockedPicker.launchImageLibraryAsync).toHaveBeenCalledTimes(2);
  });

  it("falls back to the system square cropper when the editor is missing", async () => {
    useEditor(false);
    mockedPicker.launchImageLibraryAsync.mockResolvedValue({ canceled: false, assets: [{ uri: "content://media/2", mimeType: "image/png", fileName: "a.png" }] });
    await expect(pickGalleryPhoto()).resolves.toMatchObject({ uri: "content://media/2", mimeType: "image/png", fileName: "a.png" });
    expect(mockedPicker.launchImageLibraryAsync).toHaveBeenCalledWith(expect.objectContaining({ allowsEditing: true, aspect: [1, 1] }));
  });
});
