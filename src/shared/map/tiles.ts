/**
 * Map tile sources, in one place.
 *
 * Default: OpenStreetMap's public tiles, which are free but meant for light use and must show the
 * "© OpenStreetMap contributors" credit (https://operations.osmfoundation.org/policies/tiles/).
 * For production traffic set a commercial provider (MapTiler, Stadia, Thunderforest, Mapbox…) at build time:
 *   EXPO_PUBLIC_MAP_TILE_URL            e.g. https://api.maptiler.com/maps/streets-v2/{z}/{x}/{y}.png?key=…
 *   EXPO_PUBLIC_MAP_TILE_ATTRIBUTION    the credit that provider requires
 *   EXPO_PUBLIC_MAP_SATELLITE_URL       optional satellite layer; the satellite switch is hidden without it
 *   EXPO_PUBLIC_MAP_SATELLITE_ATTRIBUTION
 * Google Maps tile URLs (mt1.google.com) must not be used: Google's terms forbid loading them outside its SDKs.
 */
const OSM_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const OSM_ATTRIBUTION = "&copy; OpenStreetMap contributors";

const env = (v: string | undefined): string | null => (v && v.trim() ? v.trim() : null);

export const MAP_TILE_URL = env(process.env.EXPO_PUBLIC_MAP_TILE_URL) ?? OSM_URL;
export const MAP_TILE_ATTRIBUTION = env(process.env.EXPO_PUBLIC_MAP_TILE_ATTRIBUTION) ?? OSM_ATTRIBUTION;
export const SATELLITE_TILE_URL = env(process.env.EXPO_PUBLIC_MAP_SATELLITE_URL);
export const SATELLITE_TILE_ATTRIBUTION = env(process.env.EXPO_PUBLIC_MAP_SATELLITE_ATTRIBUTION) ?? "";

/**
 * Headers for tiles loaded by a native <Image>. OpenStreetMap answers the default Android "okhttp" agent
 * with an "Access blocked" picture, so native requests must name the app (same agent as the Nominatim lookups).
 * WebView maps send the browser agent and do not need this.
 */
export const MAP_TILE_HEADERS: Record<string, string> = { "User-Agent": "MediateHealthcare-MR-App/1.0" };

/** Fill a {z}/{x}/{y} template. */
export function tileUrl(template: string, z: number, x: number, y: number): string {
  return template.replace("{z}", String(z)).replace("{x}", String(x)).replace("{y}", String(y));
}

/** A string literal safe to paste into WebView JavaScript. */
export const jsString = (s: string): string => JSON.stringify(s).replace(/</g, "\\u003c");
