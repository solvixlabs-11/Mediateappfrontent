import * as ImagePicker from "expo-image-picker";
import { AppAlert } from "../components/alert";
import { ensurePermission } from "../permissions/permissions";
import type { AspectKey } from "../imageEditor/cropMath";
import { hasImageEditorHost, openImageEditor, type ImageEditorSource } from "../imageEditor/imageEditorStore";
import { isImageEditorAvailable } from "../imageEditor/processImage";

export interface PickedPhoto {
  uri: string;
  /** Always set for photos that went through the editor (saved as JPEG). */
  mimeType: string;
  fileName: string;
  width?: number;
  height?: number;
  sizeBytes?: number | null;
}

interface EditFlowOptions {
  source: ImageEditorSource;
  defaultAspect: AspectKey;
  aspects?: AspectKey[];
  title?: string;
  /** Opens the camera / gallery once; null when the user cancelled. */
  launch: (useEditor: boolean) => Promise<ImagePicker.ImagePickerResult>;
}

const jpegName = (prefix: string) => `${prefix}_${Date.now()}.jpg`;

/**
 * Shared flow: open the camera/gallery, then the in-app editor. "Retake" / "Choose another" in the editor
 * re-opens the camera/gallery without leaving the flow. Builds without the native editor module fall back to the
 * system cropper (the behaviour before the editor existed).
 */
async function pickThroughEditor(opts: EditFlowOptions, prefix: string): Promise<PickedPhoto | null> {
  const useEditor = isImageEditorAvailable() && hasImageEditorHost();
  for (;;) {
    const result = await opts.launch(useEditor);
    if (result.canceled) return null;
    const asset = result.assets?.[0];
    if (!asset?.uri) return null;
    if (!useEditor) {
      return {
        uri: asset.uri,
        mimeType: asset.mimeType || "image/jpeg",
        fileName: asset.fileName || jpegName(prefix),
        width: asset.width,
        height: asset.height,
      };
    }
    const edited = await openImageEditor({
      uri: asset.uri,
      source: opts.source,
      defaultAspect: opts.defaultAspect,
      aspects: opts.aspects,
      title: opts.title,
    });
    if (edited.status === "retake") continue;
    if (edited.status === "cancel") return null;
    return {
      uri: edited.uri,
      mimeType: "image/jpeg",
      fileName: jpegName(prefix),
      width: edited.width,
      height: edited.height,
      sizeBytes: edited.sizeBytes,
    };
  }
}

/**
 * Opens the camera and returns the URI of the photo the user really took (edited in the in-app editor), or null.
 *
 * It never invents a picture: if the permission is denied or the camera fails the user is told so and null is
 * returned, so callers show their normal empty placeholder (never a stock/sample image as "evidence").
 */
export async function captureVisitPhoto(permissionMessage: string): Promise<string | null> {
  try {
    // Explains why the camera is needed, asks the system, and offers Settings if access was turned off.
    if (!(await ensurePermission("camera", { reason: permissionMessage }))) return null;
    const photo = await pickThroughEditor(
      {
        source: "camera",
        defaultAspect: "4:3",
        title: "Edit visit photo",
        launch: (useEditor) =>
          ImagePicker.launchCameraAsync(
            useEditor
              ? { mediaTypes: ["images"], quality: 1, exif: false }
              : { allowsEditing: true, aspect: [4, 3], quality: 0.7 },
          ),
      },
      "visit",
    );
    return photo?.uri ?? null;
  } catch {
    AppAlert.alert("Camera unavailable", "The camera could not be opened. Please try again.");
    return null;
  }
}

/**
 * Lets the user pick a photo from the gallery and edit it (square crop by default, for profile photos).
 * Returns null if the user cancelled. Asking for gallery permission is left to the caller.
 */
export async function pickGalleryPhoto(options: { defaultAspect?: AspectKey; aspects?: AspectKey[]; title?: string } = {}): Promise<PickedPhoto | null> {
  const defaultAspect = options.defaultAspect ?? "1:1";
  try {
    return await pickThroughEditor(
      {
        source: "gallery",
        defaultAspect,
        aspects: options.aspects,
        title: options.title,
        launch: (useEditor) =>
          ImagePicker.launchImageLibraryAsync(
            useEditor
              ? { mediaTypes: ["images"], quality: 1, exif: false }
              : { mediaTypes: ["images"], allowsEditing: true, aspect: defaultAspect === "1:1" ? [1, 1] : [4, 3], quality: 0.8 },
          ),
      },
      "photo",
    );
  } catch {
    AppAlert.alert("Gallery unavailable", "Your photos could not be opened. Please try again.");
    return null;
  }
}
