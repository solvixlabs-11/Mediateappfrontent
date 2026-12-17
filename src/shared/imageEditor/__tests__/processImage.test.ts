import * as FileSystem from "expo-file-system/legacy";
import {
  EDIT_MAX_SIDE,
  OUTPUT_MAX_SIDE,
  OUTPUT_QUALITY,
  __resetImageEditorModule,
  exportEditedImage,
  isImageEditorAvailable,
  prepareForEditing,
} from "../processImage";

const calls: string[] = [];
const saveAsync = jest.fn();
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ctx: any = {
  rotate: jest.fn((d: number) => (calls.push(`rotate:${d}`), ctx)),
  flip: jest.fn((t: string) => (calls.push(`flip:${t}`), ctx)),
  crop: jest.fn((r: object) => (calls.push(`crop:${JSON.stringify(r)}`), ctx)),
  resize: jest.fn((s: object) => (calls.push(`resize:${JSON.stringify(s)}`), ctx)),
  renderAsync: jest.fn(async () => ({ saveAsync, release: jest.fn() })),
  release: jest.fn(),
};
const manipulate = jest.fn((..._args: unknown[]) => ctx);

let mockNativeMissing = false;
jest.mock("expo-image-manipulator", () => {
  if (mockNativeMissing) throw new Error("Cannot find native module 'ExpoImageManipulator'");
  return {
    ImageManipulator: { manipulate: (...a: unknown[]) => manipulate(...a) },
    SaveFormat: { JPEG: "jpeg" },
  };
});

beforeEach(() => {
  jest.clearAllMocks();
  calls.length = 0;
  __resetImageEditorModule();
});

describe("processImage", () => {
  it("detects the native module", () => {
    expect(isImageEditorAvailable()).toBe(true);
  });

  it("makes an upright, size-limited working copy", async () => {
    saveAsync.mockResolvedValue({ uri: "file:///cache/w.jpg", width: 2560, height: 1920 });
    await expect(prepareForEditing("file:///camera/raw.jpg")).resolves.toEqual({ uri: "file:///cache/w.jpg", width: 2560, height: 1920 });
    expect(manipulate).toHaveBeenCalledWith("file:///camera/raw.jpg", { maxWidth: EDIT_MAX_SIDE, maxHeight: EDIT_MAX_SIDE });
    expect(ctx.release).toHaveBeenCalled();
  });

  it("applies rotate → flip → crop → resize and saves a compressed JPEG with its size", async () => {
    saveAsync.mockResolvedValue({ uri: "file:///cache/out.jpg", width: 1440, height: 1080 });
    (FileSystem.getInfoAsync as jest.Mock).mockResolvedValueOnce({ exists: true, size: 245760 });
    const out = await exportEditedImage("file:///cache/w.jpg", {
      rotation: 90,
      flipped: true,
      crop: { x: 10, y: 20, width: 2000, height: 1500 },
    });
    expect(calls).toEqual([
      "rotate:90",
      "flip:horizontal",
      `crop:${JSON.stringify({ originX: 10, originY: 20, width: 2000, height: 1500 })}`,
      `resize:${JSON.stringify({ width: OUTPUT_MAX_SIDE, height: 1080 })}`,
    ]);
    expect(saveAsync).toHaveBeenCalledWith({ compress: OUTPUT_QUALITY, format: "jpeg" });
    expect(out).toEqual({ uri: "file:///cache/out.jpg", width: 1440, height: 1080, sizeBytes: 245760 });
  });

  it("skips rotate, flip and resize when not needed; size is null if unreadable", async () => {
    saveAsync.mockResolvedValue({ uri: "file:///cache/small.jpg", width: 800, height: 600 });
    (FileSystem.getInfoAsync as jest.Mock).mockRejectedValueOnce(new Error("nope"));
    const out = await exportEditedImage("file:///cache/w.jpg", { rotation: 0, flipped: false, crop: { x: 0, y: 0, width: 800, height: 600 } });
    expect(calls).toEqual([`crop:${JSON.stringify({ originX: 0, originY: 0, width: 800, height: 600 })}`]);
    expect(out.sizeBytes).toBeNull();
  });

  it("reports unavailable (no crash) when the app build has no native module", async () => {
    mockNativeMissing = true;
    try {
      jest.resetModules();
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const mod = require("../processImage") as typeof import("../processImage");
      expect(mod.isImageEditorAvailable()).toBe(false);
      await expect(mod.prepareForEditing("file:///x.jpg")).rejects.toThrow(/not available/);
    } finally {
      mockNativeMissing = false;
    }
  });
});
