import { buildMapPreview, buildStampLines, toWorldPixel } from "../evidence";

describe("toWorldPixel", () => {
  it("puts (0,0) at the middle of the world and the antimeridian at the edge", () => {
    const mid = toWorldPixel(0, 0, 1);
    expect(mid.x).toBeCloseTo(256, 5);
    expect(mid.y).toBeCloseTo(256, 5);
    expect(toWorldPixel(0, 180, 1).x).toBeCloseTo(512, 5);
  });
});

describe("buildMapPreview", () => {
  it("centres the marker and covers the whole box with real tile URLs", () => {
    const view = buildMapPreview(19.0522, 72.8291, 300, 160, 16)!;
    expect(view.marker).toEqual({ left: 150, top: 80 });
    expect(view.tiles.length).toBeGreaterThanOrEqual(4);
    for (const t of view.tiles) expect(t.url).toMatch(/^https:\/\/tile\.openstreetmap\.org\/16\/\d+\/\d+\.png$/);
    // every pixel of the box lies inside some tile
    const covered = (px: number, py: number) => view.tiles.some((t) => px >= t.left && px < t.left + 256 && py >= t.top && py < t.top + 256);
    for (const [px, py] of [[0, 0], [299, 0], [0, 159], [299, 159], [150, 80]]) expect(covered(px, py)).toBe(true);
  });
  it("derives the tile from the real coordinates", () => {
    // Pune city centre sits in tile x≈45 /y≈... at zoom 8; the exact tile must contain the marker pixel
    const view = buildMapPreview(18.5204, 73.8567, 256, 256, 8)!;
    const { x, y } = toWorldPixel(18.5204, 73.8567, 8);
    const centreTile = view.tiles.find((t) => 128 >= t.left && 128 < t.left + 256 && 128 >= t.top && 128 < t.top + 256)!;
    expect(centreTile.url.endsWith(`/8/${Math.floor(x / 256)}/${Math.floor(y / 256)}.png`)).toBe(true);
  });
  it("refuses coordinates that cannot be drawn instead of faking a map", () => {
    expect(buildMapPreview(0, 0, 300, 160)).toBeNull();
    expect(buildMapPreview(NaN, 72, 300, 160)).toBeNull();
    expect(buildMapPreview(89, 72, 300, 160)).toBeNull();
    expect(buildMapPreview(19, 200, 300, 160)).toBeNull();
  });
});

describe("buildStampLines", () => {
  const base = { latitude: 19.052, longitude: 72.8291, accuracy: 12.4, accuracyKnown: true, address: "Bandra West, Mumbai", addressResolved: true, capturedAt: "2026-05-05T09:30:00Z" };
  it("prints the real coordinates, accuracy, address and capture time", () => {
    const s = buildStampLines(base);
    expect(s.coordinates).toBe("Lat 19.052000°  Long 72.829100°");
    expect(s.accuracy).toBe("Accuracy ±12 m");
    expect(s.address).toBe("Bandra West, Mumbai");
    expect(s.time).toBe("05 May 2026, 15:00 IST");
  });
  it("never fabricates an address or accuracy", () => {
    const s = buildStampLines({ ...base, addressResolved: false, address: "Lat: 19.0520, Lng: 72.8291", accuracyKnown: false });
    expect(s.address).toBe("Address unavailable");
    expect(s.accuracy).toBe("Accuracy unavailable");
    expect(buildStampLines({ ...base, capturedAt: "garbage" }).time).toBe("Time unavailable");
  });
});
