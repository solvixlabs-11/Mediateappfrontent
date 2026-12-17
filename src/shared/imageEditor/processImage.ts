/**
 * Native image work for the photo editor (expo-image-manipulator).
 *
 * The native module is loaded lazily: an app build made before the module was added has no native code for it,
 * and importing it eagerly would crash at start-up. `isImageEditorAvailable()` lets callers fall back to the
 * system cropper on such builds.
 */
import * as FileSystem from "expo-file-system/legacy";
import { outputSize, type Rect, type Rotation, type Size } from "./cropMath";

type ManipulatorModule = typeof import("expo-image-manipulator");

/** The working copy is decoded no larger than this (keeps memory low; still sharper than the output). */
export const EDIT_MAX_SIDE = 2560;
/** Saved photos are at most this many pixels on the longest side. */
export const OUTPUT_MAX_SIDE = 1440;
/** JPEG quality of the saved photo. */
export const OUTPUT_QUALITY = 0.8;
const WORKING_QUALITY = 0.92;

let cached: ManipulatorModule | null | undefined;

function manipulator(): ManipulatorModule | null {
  if (cached !== undefined) return cached;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    cached = require("expo-image-manipulator") as ManipulatorModule;
    if (!cached?.ImageManipulator?.manipulate) cached = null;
  } catch {
    cached = null;
  }
  return cached;
}

/** True when this app build contains the native image editor module. */
export function isImageEditorAvailable(): boolean {
  return manipulator() != null;
}

/** Test hook: forget the cached module lookup. */
export function __resetImageEditorModule(): void {
  cached = undefined;
}

export interface EditedImage {
  uri: string;
  width: number;
  height: number;
  /** Size of the saved file in bytes, or null if it could not be read. */
  sizeBytes: number | null;
}

export interface ImageEdits {
  rotation: Rotation;
  flipped: boolean;
  /** Crop in pixels of the rotated (and flipped) working photo. */
  crop: Rect;
}

function release(obj: unknown) {
  try {
    (obj as { release?: () => void } | null)?.release?.();
  } catch {
    // already released
  }
}

/**
 * Makes an upright working copy: the EXIF orientation is baked into the pixels (so the preview, the crop maths
 * and the saved file all agree) and very large camera photos are downsampled while decoding.
 */
export async function prepareForEditing(uri: string): Promise<Size & { uri: string }> {
  const mod = manipulator();
  if (!mod) throw new Error("Image editor is not available in this app build.");
  const ctx = mod.ImageManipulator.manipulate(uri, { maxWidth: EDIT_MAX_SIDE, maxHeight: EDIT_MAX_SIDE });
  let ref: unknown = null;
  try {
    const rendered = await ctx.renderAsync();
    ref = rendered;
    const saved = await rendered.saveAsync({ compress: WORKING_QUALITY, format: mod.SaveFormat.JPEG });
    return { uri: saved.uri, width: saved.width, height: saved.height };
  } finally {
    release(ref);
    release(ctx);
  }
}

/** Applies rotate → flip → crop → resize (longest side ≤ OUTPUT_MAX_SIDE) and saves a JPEG. */
export async function exportEditedImage(sourceUri: string, edits: ImageEdits): Promise<EditedImage> {
  const mod = manipulator();
  if (!mod) throw new Error("Image editor is not available in this app build.");
  const ctx = mod.ImageManipulator.manipulate(sourceUri);
  let ref: unknown = null;
  try {
    if (edits.rotation) ctx.rotate(edits.rotation);
    if (edits.flipped) ctx.flip("horizontal");
    const { crop } = edits;
    ctx.crop({ originX: crop.x, originY: crop.y, width: crop.width, height: crop.height });
    const target = outputSize(crop, OUTPUT_MAX_SIDE);
    if (target.width !== crop.width || target.height !== crop.height) ctx.resize(target);
    const rendered = await ctx.renderAsync();
    ref = rendered;
    const saved = await rendered.saveAsync({ compress: OUTPUT_QUALITY, format: mod.SaveFormat.JPEG });
    return { uri: saved.uri, width: saved.width, height: saved.height, sizeBytes: await fileSizeOf(saved.uri) };
  } finally {
    release(ref);
    release(ctx);
  }
}

export async function fileSizeOf(uri: string): Promise<number | null> {
  try {
    const info = await FileSystem.getInfoAsync(uri);
    return info.exists && typeof info.size === "number" ? info.size : null;
  } catch {
    return null;
  }
}
