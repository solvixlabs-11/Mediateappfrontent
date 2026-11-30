import { apiClient } from "../../../api/client";
import { approvalsApi } from "../api/approvalsApi";

jest.mock("../../../api/client", () => ({
  apiClient: { get: jest.fn(), post: jest.fn() },
}));

describe("approvalsApi.getInbox", () => {
  beforeEach(() => {
    (apiClient.get as jest.Mock).mockReset();
    (apiClient.get as jest.Mock).mockResolvedValue({ data: [] });
  });

  it("defaults to the PENDING scope", async () => {
    await approvalsApi.getInbox();
    expect(apiClient.get).toHaveBeenCalledWith("/api/v1/approvals/inbox", { params: { scope: "PENDING" } });
  });

  it("requests decided history with the HISTORY scope", async () => {
    await approvalsApi.getInbox("HISTORY");
    expect(apiClient.get).toHaveBeenCalledWith("/api/v1/approvals/inbox", { params: { scope: "HISTORY" } });
  });
});
