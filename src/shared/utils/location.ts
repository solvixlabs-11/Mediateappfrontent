import * as Location from "expo-location";
import { ensureLocationServices, ensurePermission, getPermissionInfo } from "../permissions/permissions";
import { recordLocationReading } from "../security/mockLocation";

export interface GeoLocationResult {
  latitude: number;
  longitude: number;
  accuracy: number;
  address: string;
  addressLine1?: string;
  addressLine2?: string;
  area?: string;
  city?: string;
  district?: string;
  state?: string;
  pincode?: string;
  mock_location_flag: boolean;
  /** When the GPS fix was taken on the device (epoch ms). */
  timestamp: number;
  /** False when the device reported no accuracy (the `accuracy` value is then only a placeholder, do not display it). */
  accuracyKnown: boolean;
  /** False when no street address could be resolved (`address` is then only the raw coordinates). */
  addressResolved: boolean;
}

/** A GPS fix older than this is not accepted as "the current visit location". */
export const MAX_FIX_AGE_MS = 2 * 60 * 1000;

/** Raised when a real device position cannot be obtained. Never substitute made-up coordinates. */
/** Longest we wait for the device to return a position before showing an error (a provider with no fix never replies). */
export const FIX_TIMEOUT_MS = 20_000;

/** Rejects with `error` when `promise` has not settled within `ms`. */
export function withTimeout<T>(promise: Promise<T>, ms: number, error: Error): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(error), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export class LocationUnavailableError extends Error {
  constructor(message = "Location is unavailable. Turn on GPS / location services and allow location access for this app.") {
    super(message);
    this.name = "LocationUnavailableError";
  }
}

/**
 * Capture high-accuracy device GPS coordinates and reverse geocode to address fields.
 */
export async function getCurrentGeoLocation(): Promise<GeoLocationResult> {
  try {
    // Explain and ask only now, when a feature needs the position (punch-in/out, visits).
    const allowed = await ensurePermission("location", { settingsPrompt: false });
    if (!allowed) {
      const { state } = await getPermissionInfo("location");
      throw new LocationUnavailableError(
        state === "blocked"
          ? "Location access is turned off for this app. Open Settings > Apps > Mediate MR > Permissions > Location and choose 'Allow only while using the app' (with Precise location on)."
          : "Location permission is required to continue. Please allow location access.",
      );
    }
    if (!(await ensureLocationServices())) {
      throw new LocationUnavailableError("Location (GPS) is switched off on this phone. Turn it on and try again.");
    }

    // High accuracy position
    const position = await withTimeout(
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
      FIX_TIMEOUT_MS,
      new LocationUnavailableError(
        "Could not get a GPS position in time. Check that location is on, move to open sky and try again.",
      ),
    );

    const lat = position.coords.latitude;
    const lng = position.coords.longitude;
    const accuracyKnown = typeof position.coords.accuracy === "number" && position.coords.accuracy > 0;
    const accuracy = accuracyKnown ? (position.coords.accuracy as number) : 10.0;
    const timestamp = position.timestamp || Date.now();
    if (Date.now() - timestamp > MAX_FIX_AGE_MS) {
      // Never present an old cached position as the place of this visit.
      throw new LocationUnavailableError("Could not get a fresh GPS position. Move to open sky and try again.");
    }
    const isMock = position.mocked ?? false;
    recordLocationReading(isMock); // reported to the server as a device-level signal (see DeviceSecurityGate)

    let addressLine1 = "";
    let area = "";
    let city = "";
    let district = "";
    let state = "";
    let pincode = "";
    let fullAddress = "";

    // 1. Try native expo-location reverse geocoding
    try {
      const geocode = await Location.reverseGeocodeAsync({
        latitude: lat,
        longitude: lng,
      });

      if (geocode && geocode.length > 0) {
        const g = geocode[0];
        const streetParts = [g.name, g.street].filter(Boolean);
        addressLine1 = streetParts.join(" ") || g.name || g.street || "";
        area = g.district || g.subregion || "";
        city = g.city || "";
        district = g.subregion || g.district || city || "";
        state = g.region || "";
        pincode = g.postalCode || "";

        const allParts = [
          addressLine1,
          area,
          city,
          district !== city ? district : "",
          state,
          pincode,
        ].filter(Boolean);
        if (allParts.length > 0) {
          fullAddress = allParts.join(", ");
        }
      }
    } catch (geoErr) {
      console.warn("Expo reverse geocode failed, falling back to Nominatim / coordinates:", geoErr);
    }

    // 2. Fallback / Enrichment with OpenStreetMap Nominatim if city or area is missing
    if (!city || !area) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 3500);

        const res = await fetch(
          `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`,
          {
            signal: controller.signal,
            headers: {
              "User-Agent": "MediateHealthcare-MR-App/1.0",
              "Accept-Language": "en-US,en;q=0.9",
            },
          }
        );
        clearTimeout(timeoutId);

        if (res.ok) {
          const data = await res.json();
          const addr = data.address || {};
          if (!addressLine1) {
            addressLine1 = [addr.house_number, addr.road || addr.building].filter(Boolean).join(" ");
          }
          if (!area) {
            area = addr.suburb || addr.neighbourhood || addr.residential || addr.subdistrict || "";
          }
          if (!city) {
            city = addr.city || addr.town || addr.village || addr.municipality || "";
          }
          if (!district) {
            district = addr.state_district || addr.county || city || "";
          }
          if (!state) {
            state = addr.state || "";
          }
          if (!pincode) {
            pincode = addr.postcode || "";
          }
          if (!fullAddress && data.display_name) {
            fullAddress = data.display_name;
          }
        }
      } catch (nomErr) {
        console.warn("Nominatim fallback reverse-geocode error or timeout:", nomErr);
      }
    }

    const addressResolved = Boolean(fullAddress);
    if (!fullAddress) {
      const parts = [addressLine1, area, city, state, pincode].filter(Boolean);
      fullAddress = parts.length > 0 ? parts.join(", ") : `Lat: ${lat.toFixed(4)}, Lng: ${lng.toFixed(4)}`;
    }

    return {
      latitude: lat,
      longitude: lng,
      accuracy,
      address: fullAddress,
      addressLine1,
      addressLine2: "",
      area,
      city,
      district,
      state,
      pincode,
      mock_location_flag: isMock,
      timestamp,
      accuracyKnown,
      addressResolved,
    };
  } catch (err) {
    if (err instanceof LocationUnavailableError) throw err;
    console.warn("Failed to get device GPS location:", err);
    throw new LocationUnavailableError();
  }
}

/** Like getCurrentGeoLocation but resolves to null instead of throwing (for passive pre-fill). */
export async function tryGetCurrentGeoLocation(): Promise<GeoLocationResult | null> {
  try {
    return await getCurrentGeoLocation();
  } catch {
    return null;
  }
}

/** Human-readable note for the server's geofence verdict returned with a submitted visit. */
export function describeGeofenceResult(visit: {
  is_geofence_verified?: boolean | null;
  distance_to_customer_meters?: number | null;
} | null | undefined): string {
  if (!visit) return "Visit recorded.";
  if (visit.is_geofence_verified) {
    const d = visit.distance_to_customer_meters;
    return typeof d === "number" && d > 0
      ? `Location verified (${Math.round(d)} m from the customer).`
      : "Location recorded.";
  }
  const d = visit.distance_to_customer_meters;
  return typeof d === "number"
    ? `Recorded, but you were ${Math.round(d)} m from the customer (outside the allowed radius).`
    : "Visit recorded; location could not be verified.";
}
