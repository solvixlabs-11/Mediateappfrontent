import * as Location from "expo-location";
import {
  getCurrentGeoLocation,
  tryGetCurrentGeoLocation,
  LocationUnavailableError,
  describeGeofenceResult,
} from "../location";

jest.mock("expo-location", () => ({
  requestForegroundPermissionsAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
  reverseGeocodeAsync: jest.fn(),
  Accuracy: {
    High: 6,
  },
}));

// The permission flow (explanation dialog + system request) is covered in permissions.test.ts; here it
// simply follows the mocked system answer.
jest.mock("../../permissions/permissions", () => ({
  ensurePermission: jest.fn(
    async () => (await require("expo-location").requestForegroundPermissionsAsync()).status === "granted",
  ),
  getPermissionInfo: jest.fn(async () => ({ kind: "location", state: "denied" })),
  ensureLocationServices: jest.fn(async () => true),
}));

describe("Auto-Detect GeoLocation & Address Extraction Utility", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("throws LocationUnavailableError instead of inventing coordinates when permission is denied", async () => {
    (Location.requestForegroundPermissionsAsync as jest.Mock).mockResolvedValue({
      status: "denied",
    });

    await expect(getCurrentGeoLocation()).rejects.toBeInstanceOf(LocationUnavailableError);
    expect(Location.getCurrentPositionAsync).not.toHaveBeenCalled();
  });

  it("throws LocationUnavailableError when the GPS read fails", async () => {
    (Location.requestForegroundPermissionsAsync as jest.Mock).mockResolvedValue({
      status: "granted",
    });
    (Location.getCurrentPositionAsync as jest.Mock).mockRejectedValue(new Error("Location services off"));

    await expect(getCurrentGeoLocation()).rejects.toBeInstanceOf(LocationUnavailableError);
  });

  it("tryGetCurrentGeoLocation resolves null when location is unavailable", async () => {
    (Location.requestForegroundPermissionsAsync as jest.Mock).mockResolvedValue({
      status: "denied",
    });

    await expect(tryGetCurrentGeoLocation()).resolves.toBeNull();
  });

  it("extracts structured address fields when high-accuracy GPS and geocode succeed", async () => {
    (Location.requestForegroundPermissionsAsync as jest.Mock).mockResolvedValue({
      status: "granted",
    });

    (Location.getCurrentPositionAsync as jest.Mock).mockResolvedValue({
      coords: {
        latitude: 23.0753,
        longitude: 72.5314,
        accuracy: 8.5,
      },
      mocked: false,
    });

    (Location.reverseGeocodeAsync as jest.Mock).mockResolvedValue([
      {
        name: "Shop 12",
        street: "C.G. Road",
        district: "Navrangpura",
        subregion: "Ahmedabad",
        city: "Ahmedabad",
        region: "Gujarat",
        postalCode: "380009",
      },
    ]);

    const result = await getCurrentGeoLocation();

    expect(result.latitude).toBe(23.0753);
    expect(result.longitude).toBe(72.5314);
    expect(result.accuracy).toBe(8.5);
    expect(result.addressLine1).toBe("Shop 12 C.G. Road");
    expect(result.area).toBe("Navrangpura");
    expect(result.city).toBe("Ahmedabad");
    expect(result.state).toBe("Gujarat");
    expect(result.pincode).toBe("380009");
    expect(result.address).toContain("Shop 12 C.G. Road");
    expect(result.address).toContain("Gujarat");
  });

  it("falls back gracefully when reverse geocoding throws an error", async () => {
    (Location.requestForegroundPermissionsAsync as jest.Mock).mockResolvedValue({
      status: "granted",
    });

    (Location.getCurrentPositionAsync as jest.Mock).mockResolvedValue({
      coords: {
        latitude: 28.6139,
        longitude: 77.209,
        accuracy: 15.0,
      },
      mocked: false,
    });

    (Location.reverseGeocodeAsync as jest.Mock).mockRejectedValue(new Error("Network timeout"));

    const result = await getCurrentGeoLocation();

    expect(result.latitude).toBe(28.6139);
    expect(result.longitude).toBe(77.209);
    expect(result.accuracy).toBe(15.0);
    expect(result.address).toBeDefined();
  });
});

describe("describeGeofenceResult", () => {
  it("reports the server verdict instead of a fixed claim", () => {
    expect(describeGeofenceResult({ is_geofence_verified: true, distance_to_customer_meters: 42.4 })).toContain("42 m");
    expect(describeGeofenceResult({ is_geofence_verified: false, distance_to_customer_meters: 480 })).toContain("outside");
    expect(describeGeofenceResult(null)).toBe("Visit recorded.");
  });
});
