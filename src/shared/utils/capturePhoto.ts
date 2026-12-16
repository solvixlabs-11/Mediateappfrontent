import * as ImagePicker from "expo-image-picker";
import { AppAlert } from "../components/alert";
import { ensurePermission } from "../permissions/permissions";

/**
 * Opens the camera and returns the URI of the photo the user really took, or null.
 *
 * It never invents a picture: if the permission is denied or the camera fails the user is told so and null is
 * returned, so callers show their normal empty placeholder (never a stock/sample image as "evidence").
 */
export async function captureVisitPhoto(permissionMessage: string): Promise<string | null> {
  try {
    // Explains why the camera is needed, asks the system, and offers Settings if access was turned off.
    if (!(await ensurePermission("camera", { reason: permissionMessage }))) return null;
    const result = await ImagePicker.launchCameraAsync({
      allowsEditing: true,
      aspect: [4, 3],
      quality: 0.7,
    });
    if (result.canceled) return null;
    return result.assets?.[0]?.uri ?? null;
  } catch {
    AppAlert.alert("Camera unavailable", "The camera could not be opened. Please try again.");
    return null;
  }
}
