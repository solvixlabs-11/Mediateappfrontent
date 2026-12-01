import { notificationTypeLabel } from "../utils";

describe("notificationTypeLabel", () => {
  it("turns API type codes into readable labels", () => {
    expect(notificationTypeLabel("LEAVE_REQUEST")).toBe("Leave request");
    expect(notificationTypeLabel("broadcast")).toBe("Broadcast");
    expect(notificationTypeLabel(null)).toBe("Notification");
    expect(notificationTypeLabel("")).toBe("Notification");
  });
});
