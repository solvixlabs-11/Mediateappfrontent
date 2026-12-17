import { MAP_TILE_URL, tileUrl } from "../../../shared/map/tiles";
/** Pure helpers for the location-stamped visit photo (map preview + stamp text). */

const TILE = 256;

export interface MapTile {
  url: string;
  left: number;
  top: number;
}

export interface MapPreviewLayout {
  tiles: MapTile[];
  /** Where the marker tip sits inside the preview box (always its centre). */
  marker: { left: number; top: number };
}

/** Web-mercator world pixel of a coordinate at a zoom level. */
export function toWorldPixel(latitude: number, longitude: number, zoom: number): { x: number; y: number } {
  const scale = TILE * 2 ** zoom;
  const latRad = (latitude * Math.PI) / 180;
  const x = ((longitude + 180) / 360) * scale;
  const y = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * scale;
  return { x, y };
}

/**
 * OpenStreetMap tiles that fill a width x height box centred exactly on the given coordinates.
 * Returns null for coordinates that cannot be drawn (non-finite, 0/0, outside the mercator range).
 */
export function buildMapPreview(
  latitude: number,
  longitude: number,
  width: number,
  height: number,
  zoom = 16,
): MapPreviewLayout | null {
  if (![latitude, longitude, width, height].every(Number.isFinite)) return null;
  if (Math.abs(latitude) > 85 || Math.abs(longitude) > 180 || (latitude === 0 && longitude === 0)) return null;
  const { x, y } = toWorldPixel(latitude, longitude, zoom);
  const originX = x - width / 2;
  const originY = y - height / 2;
  const max = 2 ** zoom;
  const tiles: MapTile[] = [];
  for (let ty = Math.floor(originY / TILE); ty <= Math.floor((originY + height) / TILE); ty++) {
    if (ty < 0 || ty >= max) continue;
    for (let tx = Math.floor(originX / TILE); tx <= Math.floor((originX + width) / TILE); tx++) {
      const wrapped = ((tx % max) + max) % max;
      tiles.push({
        url: tileUrl(MAP_TILE_URL, zoom, wrapped, ty),
        left: tx * TILE - originX,
        top: ty * TILE - originY,
      });
    }
  }
  return { tiles, marker: { left: width / 2, top: height / 2 } };
}

export interface StampInput {
  latitude: number;
  longitude: number;
  accuracy: number;
  accuracyKnown: boolean;
  address: string;
  addressResolved: boolean;
  capturedAt: string; // ISO
}

export interface StampLines {
  coordinates: string;
  accuracy: string;
  address: string;
  time: string;
}

/** Text printed on the photo. Never invents an address or an accuracy. */
export function buildStampLines(input: StampInput): StampLines {
  const when = new Date(input.capturedAt);
  const time = Number.isNaN(when.getTime())
    ? "Time unavailable"
    : when.toLocaleString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
        timeZone: "Asia/Kolkata",
      }) + " IST";
  return {
    coordinates: `Lat ${input.latitude.toFixed(6)}°  Long ${input.longitude.toFixed(6)}°`,
    accuracy: input.accuracyKnown ? `Accuracy ±${Math.round(input.accuracy)} m` : "Accuracy unavailable",
    address: input.addressResolved && input.address.trim() ? input.address.trim() : "Address unavailable",
    time,
  };
}
