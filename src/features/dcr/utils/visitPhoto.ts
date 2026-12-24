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

/** Every visit needs a photo: shown when Finish is pressed without one (or while its location is missing). */
export const VISIT_PHOTO_REQUIRED_MESSAGE =
  "Please capture the visit photo, with its location, before submitting this visit.";

export function newPhotoUuid(): string {
  return `ph-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

/**
 * Uploads the photo of a visit that is already saved. The photo is compulsory, so a failure cannot be skipped: the
 * user retries, or goes back to the visit (resolves false), where they can retake the photo and press Finish again.
 * Resolves true only when the server has a photo for the visit.
 */
export async function uploadVisitPhotoWithRetry(visitId: number, photo: VisitPhotoUpload): Promise<boolean> {
  for (;;) {
    try {
      await dcrApi.attachVisitPhoto(visitId, photo);
      return true;
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      // An earlier attempt did arrive (its answer was lost) and the photo was retaken since: the visit has its photo
      if (err?.response?.status === 409 && /already has a photo/i.test(String(detail))) return true;
      const retry = await new Promise<boolean>((resolve) => {
        AppAlert.alert(
          "Photo not uploaded",
          `Your visit is saved, but it is not complete without its photo. ${
            typeof detail === "string" ? detail : "Check your connection and try again."
          }`,
          [
            { text: "Back to visit", style: "cancel", onPress: () => resolve(false) },
            { text: "Retry", onPress: () => resolve(true) },
          ],
          { cancelable: false },
        );
      });
      if (!retry) return false;
    }
  }
}
