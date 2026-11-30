import {
  buildRouteMapHtml,
  buildRouteStops,
  formatDuration,
  hasRealCoordinates,
  haversineKm,
  shiftIsoDate,
  type RouteAttendanceLike,
  type RouteVisitLike,
} from "../utils/routeMap";

const attendance: RouteAttendanceLike = {
  check_in_time: "2026-12-01T03:30:00",
  check_in_latitude: 18.5204,
  check_in_longitude: 73.8567,
  check_out_time: "2026-12-01T11:30:00",
  check_out_latitude: 18.55,
  check_out_longitude: 73.9,
};

const visits: RouteVisitLike[] = [
  { id: 2, customer_name: "Dr. B", call_time: "2026-12-01T07:00:00", latitude: 18.53, longitude: 73.87, is_geofence_verified: false, distance_to_customer_meters: 420 },
  { id: 1, customer_name: "Dr. A", call_time: "2026-12-01T05:00:00", latitude: 18.525, longitude: 73.86, is_geofence_verified: true },
  { id: 3, customer_name: "No GPS", call_time: "2026-12-01T06:00:00", latitude: 0, longitude: 0 },
  { id: 4, customer_name: "Faked", call_time: "2026-12-01T08:00:00", latitude: 18.54, longitude: 73.88, is_mock_location: true },
];

describe("hasRealCoordinates", () => {
  it("rejects missing, zero and out-of-range coordinates", () => {
    expect(hasRealCoordinates(18.5, 73.8)).toBe(true);
    expect(hasRealCoordinates(0, 0)).toBe(false);
    expect(hasRealCoordinates(null, 73)).toBe(false);
    expect(hasRealCoordinates(95, 10)).toBe(false);
  });
});

describe("buildRouteStops", () => {
  const { stops, stats } = buildRouteStops(attendance, visits);

  it("orders start, visits by call time, then end, and numbers them", () => {
    expect(stops.map((s) => s.key)).toEqual(["start", "visit-1", "visit-2", "visit-4", "end"]);
    expect(stops.map((s) => s.seq)).toEqual([1, 2, 3, 4, 5]);
  });

  it("skips visits without a real location but counts them", () => {
    expect(stats.visits).toBe(4);
    expect(stats.visitsWithoutLocation).toBe(1);
  });

  it("flags out-of-geofence and mock-location visits with a reason", () => {
    expect(stats.outsideGeofence).toBe(1);
    expect(stats.mockLocations).toBe(1);
    expect(stops.find((s) => s.key === "visit-2")?.flagReason).toBe("420 m from customer");
    expect(stops.find((s) => s.key === "visit-4")?.flagReason).toBe("Mock location");
    expect(stops.find((s) => s.key === "visit-1")?.flagged).toBe(false);
  });

  it("computes distance along the route and the working duration", () => {
    expect(stats.distanceKm).toBeGreaterThan(1);
    expect(stats.distanceKm).toBeLessThan(15);
    expect(stats.durationMinutes).toBe(480);
  });

  it("works with no attendance and no visits", () => {
    const empty = buildRouteStops(null, []);
    expect(empty.stops).toEqual([]);
    expect(empty.stats.distanceKm).toBe(0);
    expect(empty.stats.durationMinutes).toBeNull();
  });
});

describe("helpers", () => {
  it("haversine is ~111 km per degree of latitude", () => {
    expect(haversineKm(10, 20, 11, 20)).toBeGreaterThan(110);
    expect(haversineKm(10, 20, 11, 20)).toBeLessThan(112);
  });

  it("formats durations and shifts dates across month ends", () => {
    expect(formatDuration(null)).toBe("—");
    expect(formatDuration(45)).toBe("45m");
    expect(formatDuration(125)).toBe("2h 05m");
    expect(shiftIsoDate("2026-12-01", -1)).toBe("2026-11-30");
    expect(shiftIsoDate("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("embeds stops safely in the map HTML (no script injection through titles)", () => {
    const html = buildRouteMapHtml([
      { seq: 1, kind: "VISIT", title: "</script><script>alert(1)</script>", latitude: 18.5, longitude: 73.8, flagged: false },
    ]);
    expect(html).not.toContain("</script><script>alert(1)");
    expect(html).toContain("\\u003c/script\\u003e");
    expect(html).toContain("leaflet");
  });
});
