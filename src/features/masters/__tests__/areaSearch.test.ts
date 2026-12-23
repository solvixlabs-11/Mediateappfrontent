import { apiClient } from "../../../api/client";
import { mastersApi, toAreaLocation } from "../api/mastersApi";

jest.mock("../../../api/client", () => ({
  apiClient: { get: jest.fn() },
}));

describe("area search (P1-10)", () => {
  beforeEach(() => {
    (apiClient.get as jest.Mock).mockReset();
    (apiClient.get as jest.Mock).mockResolvedValue({ data: [] });
  });

  it("asks the bounded search endpoint with the trimmed text and a page size", async () => {
    await mastersApi.searchAreas("  nagar ", 30);
    expect(apiClient.get).toHaveBeenCalledWith("/api/v1/masters/areas/search", { params: { q: "nagar", limit: 30 } });
  });

  it("sends no q for empty text (first page of areas)", async () => {
    await mastersApi.searchAreas("   ");
    expect(apiClient.get).toHaveBeenCalledWith("/api/v1/masters/areas/search", { params: { q: undefined, limit: 30 } });
  });

  it("maps the server's city/state names into the picker's location fields", () => {
    expect(
      toAreaLocation({ id: 7, name: "Andheri", pincode: "400053", city_id: 2, city_name: "Mumbai", state_id: 3, state_name: "Maharashtra" })
    ).toEqual({ id: 7, name: "Andheri", pincode: "400053", city: "Mumbai", district: "Mumbai", state: "Maharashtra" });
    expect(
      toAreaLocation({ id: 8, name: "X", pincode: null, city_id: 9, city_name: null, state_id: null, state_name: null })
    ).toEqual({ id: 8, name: "X", pincode: "", city: "", district: "", state: "" });
  });
});
