import { jsString, MAP_TILE_ATTRIBUTION, MAP_TILE_URL } from "../../../shared/map/tiles";
/** Pure logic for the Route Map: ordering stops, distance/duration stats and the map HTML. */

export interface RouteVisitLike {
  id: number;
  customer_name?: string | null;
  customer_type?: string | null;
  call_time?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  is_geofence_verified?: boolean | null;
  is_mock_location?: boolean | null;
  distance_to_customer_meters?: number | null;
  address?: string | null;
}

export interface RouteAttendanceLike {
  check_in_time?: string | null;
  check_in_latitude?: number | null;
  check_in_longitude?: number | null;
  check_in_address?: string | null;
  check_out_time?: string | null;
  check_out_latitude?: number | null;
  check_out_longitude?: number | null;
  check_out_address?: string | null;
}

export type StopKind = "START" | "VISIT" | "END";

export interface RouteStop {
  key: string;
  kind: StopKind;
  /** 1-based number shown on the map and timeline. */
  seq: number;
  title: string;
  subtitle: string;
  time: string | null;
  latitude: number;
  longitude: number;
  flagged: boolean;
  flagReason: string | null;
}

export interface RouteStats {
  visits: number;
  visitsWithoutLocation: number;
  distanceKm: number;
  durationMinutes: number | null;
  outsideGeofence: number;
  mockLocations: number;
}

export function hasRealCoordinates(lat?: number | null, lng?: number | null): lat is number {
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180 &&
    !(lat === 0 && lng === 0)
  );
}

export function haversineKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(bLat - aLat);
  const dLng = rad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function ms(iso?: string | null): number {
  if (!iso) return Number.NaN;
  // Server timestamps may be naive UTC; treat a missing offset as UTC.
  const t = Date.parse(/[zZ]|[+-]\d{2}:?\d{2}$/.test(iso) ? iso : `${iso}Z`);
  return t;
}

/** Builds the ordered route: check-in, each located visit by call time, check-out. */
export function buildRouteStops(
  attendance: RouteAttendanceLike | null | undefined,
  visits: RouteVisitLike[],
): { stops: RouteStop[]; stats: RouteStats } {
  const raw: Omit<RouteStop, "seq">[] = [];

  if (attendance && hasRealCoordinates(attendance.check_in_latitude, attendance.check_in_longitude)) {
    raw.push({
      key: "start",
      kind: "START",
      title: "Day started",
      subtitle: attendance.check_in_address || "Check-in location",
      time: attendance.check_in_time ?? null,
      latitude: attendance.check_in_latitude as number,
      longitude: attendance.check_in_longitude as number,
      flagged: false,
      flagReason: null,
    });
  }

  const located = visits
    .filter((v) => hasRealCoordinates(v.latitude, v.longitude))
    .sort((a, b) => (ms(a.call_time) || 0) - (ms(b.call_time) || 0));

  let outside = 0;
  let mock = 0;
  for (const v of located) {
    const reasons: string[] = [];
    if (v.is_geofence_verified === false) {
      outside += 1;
      reasons.push(
        typeof v.distance_to_customer_meters === "number"
          ? `${Math.round(v.distance_to_customer_meters)} m from customer`
          : "Outside geofence",
      );
    }
    if (v.is_mock_location) {
      mock += 1;
      reasons.push("Mock location");
    }
    raw.push({
      key: `visit-${v.id}`,
      kind: "VISIT",
      title: v.customer_name || `Visit #${v.id}`,
      subtitle: [v.customer_type, v.address].filter(Boolean).join(" · ") || "Customer visit",
      time: v.call_time ?? null,
      latitude: v.latitude as number,
      longitude: v.longitude as number,
      flagged: reasons.length > 0,
      flagReason: reasons.length > 0 ? reasons.join(" · ") : null,
    });
  }

  if (attendance && hasRealCoordinates(attendance.check_out_latitude, attendance.check_out_longitude)) {
    raw.push({
      key: "end",
      kind: "END",
      title: "Day ended",
      subtitle: attendance.check_out_address || "Check-out location",
      time: attendance.check_out_time ?? null,
      latitude: attendance.check_out_latitude as number,
      longitude: attendance.check_out_longitude as number,
      flagged: false,
      flagReason: null,
    });
  }

  const stops: RouteStop[] = raw.map((s, i) => ({ ...s, seq: i + 1 }));

  let distanceKm = 0;
  for (let i = 1; i < stops.length; i += 1) {
    distanceKm += haversineKm(stops[i - 1].latitude, stops[i - 1].longitude, stops[i].latitude, stops[i].longitude);
  }

  const first = ms(attendance?.check_in_time ?? stops[0]?.time);
  const last = ms(attendance?.check_out_time ?? stops[stops.length - 1]?.time);
  const durationMinutes =
    Number.isFinite(first) && Number.isFinite(last) && last >= first ? Math.round((last - first) / 60000) : null;

  return {
    stops,
    stats: {
      visits: visits.length,
      visitsWithoutLocation: visits.length - located.length,
      distanceKm: Math.round(distanceKm * 10) / 10,
      durationMinutes,
      outsideGeofence: outside,
      mockLocations: mock,
    },
  };
}

export function formatDuration(minutes: number | null): string {
  if (minutes === null) return "—";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`;
}

export function toIsoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function shiftIsoDate(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return toIsoDate(new Date(y, m - 1, d + days));
}

export function buildMapsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
}

/** Escapes JSON for safe embedding inside an inline <script>. */
function safeJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
}

/**
 * Self-contained HTML (Leaflet + OpenStreetMap tiles) drawing numbered markers and the route line.
 * Needs a data connection for the map tiles; the timeline below the map works without it.
 */
export function buildRouteMapHtml(stops: Pick<RouteStop, "seq" | "kind" | "title" | "latitude" | "longitude" | "flagged">[]): string {
  const data = stops.map((s) => ({
    n: s.seq,
    k: s.kind,
    t: s.title,
    lat: s.latitude,
    lng: s.longitude,
    f: s.flagged,
  }));
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1"/>
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
<style>html,body,#map{height:100%;margin:0}.pin{width:26px;height:26px;border-radius:13px;color:#fff;font:700 12px sans-serif;display:flex;align-items:center;justify-content:center;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4)}#msg{position:absolute;z-index:999;left:8px;right:8px;bottom:8px;background:#fff;padding:6px 10px;border-radius:8px;font:12px sans-serif;display:none}</style>
</head><body><div id="map"></div><div id="msg">Map tiles could not load. Check your connection.</div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
var stops=${safeJson(data)};
if(typeof L==='undefined'){document.getElementById('msg').style.display='block';}
else{
var map=L.map('map',{zoomControl:true});
var tiles=L.tileLayer(${jsString(MAP_TILE_URL)},{maxZoom:19,attribution:${jsString(MAP_TILE_ATTRIBUTION)}}).addTo(map);
tiles.on('tileerror',function(){document.getElementById('msg').style.display='block';});
var pts=[];
stops.forEach(function(s){
  var color=s.k==='START'?'#1F9D6B':(s.k==='END'?'#E5333F':(s.f?'#C26A10':'#1B2470'));
  var icon=L.divIcon({className:'',html:'<div class="pin" style="background:'+color+'">'+s.n+'</div>',iconSize:[26,26],iconAnchor:[13,13]});
  L.marker([s.lat,s.lng],{icon:icon}).addTo(map).bindPopup(document.createTextNode(s.t).textContent);
  pts.push([s.lat,s.lng]);
});
if(pts.length>1){L.polyline(pts,{color:'#2F3DB5',weight:4,opacity:.8}).addTo(map);}
if(pts.length){map.fitBounds(pts,{padding:[30,30],maxZoom:16});}else{map.setView([20.59,78.96],4);}
}
</script></body></html>`;
}
