import { dcrApi } from "../api/dcrApi";
import { AppAlert } from "../../../shared/components/alert";

export interface VisitPhotoUpload {
  uri: string;
  /** One id per captured photo: a retry of the same upload can never create a second photo. */
  uuid: string;
  capturedAt: string;
  latitude?: number | null;
  longitude?: number | null;
  accuracy?: number | null;
  address?: string | null;
}

export function newPhotoUuid(): string {
  return `ph-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

/**
 * Uploads the photo of a visit that is already saved. On failure the user chooses Retry or Skip, so a visit is
 * never lost because of a photo problem and a photo is never reported as saved when it was not.
 * Resolves true only when the server confirmed the photo.
 */
export async function uploadVisitPhotoWithRetry(visitId: number, photo: VisitPhotoUpload): Promise<boolean> {
  for (;;) {
    try {
      await dcrApi.attachVisitPhoto(visitId, photo);
      return true;
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      const retry = await new Promise<boolean>((resolve) => {
        AppAlert.alert(
          "Photo not uploaded",
          `Your visit was saved, but its photo could not be uploaded. ${
            typeof detail === "string" ? detail : "Check your connection and try again."
          }`,
          [
            { text: "Skip photo", style: "cancel", onPress: () => resolve(false) },
            { text: "Retry", onPress: () => resolve(true) },
          ],
          { cancelable: false },
        );
      });
      if (!retry) return false;
    }
  }
}
