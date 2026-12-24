import { Alert } from "react-native";
import { dcrApi } from "../../api/dcrApi";
import { uploadVisitPhotoWithRetry, newPhotoUuid } from "../visitPhoto";

jest.mock("react-native", () => ({ Alert: { alert: jest.fn() } }));
jest.mock("../../api/dcrApi", () => ({ dcrApi: { attachVisitPhoto: jest.fn() } }));

const attach = dcrApi.attachVisitPhoto as jest.Mock;
const alert = Alert.alert as unknown as jest.Mock;
const photo = {
  uri: "file:///cache/visit.jpg",
  uuid: "ph-1",
  capturedAt: "2026-12-15T10:00:00.000Z",
  latitude: 23.075341,
  longitude: 72.531375,
  accuracy: 12,
  address: "793 Chanakyapuri, Ahmedabad",
};

/** Answer the next "Photo not uploaded" dialog with the button of that label. */
const press = (label: string) =>
  alert.mockImplementationOnce((_t: string, _m: string, buttons: { text: string; onPress: () => void }[]) =>
    buttons.find((b) => b.text === label)!.onPress(),
  );

describe("uploadVisitPhotoWithRetry", () => {
  beforeEach(() => jest.clearAllMocks());

  it("uploads the photo with its GPS and address to the saved visit", async () => {
    attach.mockResolvedValue({});
    await expect(uploadVisitPhotoWithRetry(42, photo)).resolves.toBe(true);
    expect(attach).toHaveBeenCalledWith(42, photo);
    expect(alert).not.toHaveBeenCalled();
  });

  it("retries with the same upload id after a failure, so the server never stores it twice", async () => {
    attach.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({});
    press("Retry");
    await expect(uploadVisitPhotoWithRetry(42, photo)).resolves.toBe(true);
    expect(attach).toHaveBeenCalledTimes(2);
    expect(attach.mock.calls[1][1].uuid).toBe("ph-1");
  });

  it("cannot be skipped: the user retries or goes back to the visit, and nothing claims the photo was saved", async () => {
    attach.mockRejectedValue({ response: { data: { detail: "The visit photo must be a JPEG image." } } });
    press("Back to visit");
    await expect(uploadVisitPhotoWithRetry(42, photo)).resolves.toBe(false);
    expect(alert.mock.calls[0][1]).toContain("must be a JPEG");
    expect(alert.mock.calls[0][2].map((b: { text: string }) => b.text)).toEqual(["Back to visit", "Retry"]);
  });

  it("counts as saved when the visit already has its photo (an earlier upload whose answer was lost)", async () => {
    attach.mockRejectedValue({ response: { status: 409, data: { detail: "This visit already has a photo." } } });
    await expect(uploadVisitPhotoWithRetry(42, photo)).resolves.toBe(true);
    expect(alert).not.toHaveBeenCalled();
  });

  it("does not take any other refusal for a saved photo", async () => {
    attach.mockRejectedValue({ response: { status: 409, data: { detail: "A photo cannot be added to a rejected visit." } } });
    press("Back to visit");
    await expect(uploadVisitPhotoWithRetry(42, photo)).resolves.toBe(false);
  });

  it("makes a new upload id for each captured photo", () => {
    expect(newPhotoUuid()).not.toBe(newPhotoUuid());
  });
});
