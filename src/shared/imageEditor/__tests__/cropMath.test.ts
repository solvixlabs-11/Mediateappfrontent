import {
  IDENTITY_VIEW,
  MAX_ZOOM,
  MIN_FRAME,
  aspectLabel,
  aspectRatio,
  clampView,
  fitRect,
  formatBytes,
  frameToCrop,
  hitCorner,
  imageRect,
  intersect,
  largestRect,
  normalizeRotation,
  orientedSize,
  outputSize,
  pinchView,
  resizeFrame,
} from "../cropMath";

const area = { x: 0, y: 0, width: 400, height: 600 };

describe("aspect presets", () => {
  it("gives ratios for every preset, with 4:3 / 16:9 turnable to portrait", () => {
    const landscape = { width: 4000, height: 3000 };
    expect(aspectRatio("free", landscape, false)).toBeNull();
    expect(aspectRatio("original", landscape, false)).toBeCloseTo(4 / 3);
    expect(aspectRatio("1:1", landscape, true)).toBe(1);
    expect(aspectRatio("4:3", landscape, false)).toBeCloseTo(4 / 3);
    expect(aspectRatio("4:3", landscape, true)).toBeCloseTo(3 / 4);
    expect(aspectRatio("16:9", landscape, true)).toBeCloseTo(9 / 16);
    expect(aspectLabel("4:3", true)).toBe("3:4");
    expect(aspectLabel("16:9", false)).toBe("16:9");
    expect(aspectLabel("1:1", false)).toBe("Square");
  });
});

describe("rotation", () => {
  it("normalises to 0/90/180/270 and swaps the size for quarter turns", () => {
    expect(normalizeRotation(-90)).toBe(270);
    expect(normalizeRotation(450)).toBe(90);
    expect(normalizeRotation(360)).toBe(0);
    expect(orientedSize({ width: 4000, height: 3000 }, 90)).toEqual({ width: 3000, height: 4000 });
    expect(orientedSize({ width: 4000, height: 3000 }, 180)).toEqual({ width: 4000, height: 3000 });
  });
});

describe("fitting and frames", () => {
  it("contains the photo in the area, centred", () => {
    const r = fitRect(area, { width: 4000, height: 3000 });
    expect(r.width).toBeCloseTo(400);
    expect(r.height).toBeCloseTo(300);
    expect(r.y).toBeCloseTo(150);
  });

  it("builds the largest centred frame for a ratio", () => {
    const bounds = { x: 0, y: 150, width: 400, height: 300 };
    expect(largestRect(bounds, null)).toEqual(bounds);
    const sq = largestRect(bounds, 1);
    expect(sq.width).toBeCloseTo(300);
    expect(sq.height).toBeCloseTo(300);
    expect(sq.x).toBeCloseTo(50);
  });

  it("intersects rects (empty when apart)", () => {
    expect(intersect({ x: 0, y: 0, width: 10, height: 10 }, { x: 5, y: 5, width: 10, height: 10 })).toEqual({ x: 5, y: 5, width: 5, height: 5 });
    expect(intersect({ x: 0, y: 0, width: 1, height: 1 }, { x: 5, y: 5, width: 1, height: 1 }).width).toBe(0);
  });
});

describe("zoom and pan limits", () => {
  const base = { x: 0, y: 150, width: 400, height: 300 };
  const frame = { x: 50, y: 150, width: 300, height: 300 };

  it("never lets the photo uncover the frame", () => {
    const v = clampView(base, { scale: 1, tx: 500, ty: -400 }, frame);
    const img = imageRect(base, v);
    expect(img.x).toBeLessThanOrEqual(frame.x + 1e-6);
    expect(img.x + img.width).toBeGreaterThanOrEqual(frame.x + frame.width - 1e-6);
    expect(img.y).toBeLessThanOrEqual(frame.y + 1e-6);
    expect(img.y + img.height).toBeGreaterThanOrEqual(frame.y + frame.height - 1e-6);
  });

  it("caps zoom-in and zoom-out", () => {
    expect(clampView(base, { scale: 50, tx: 0, ty: 0 }, frame).scale).toBe(MAX_ZOOM);
    expect(clampView(base, { scale: 0.1, tx: 0, ty: 0 }, frame).scale).toBe(1);
  });

  it("pinch keeps the point under the fingers in place", () => {
    const focal = { x: 100, y: 200 };
    const v = pinchView(base, IDENTITY_VIEW, 2, focal, focal);
    const img = imageRect(base, v);
    // the photo point that was under the focal point (25% across, 1/6 down) is still under it
    expect(img.x + img.width * 0.25).toBeCloseTo(100);
    expect(img.y + img.height * (50 / 300)).toBeCloseTo(200);
  });
});

describe("corner dragging", () => {
  const bounds = { x: 0, y: 150, width: 400, height: 300 };
  const frame = { x: 50, y: 150, width: 300, height: 300 };

  it("finds the corner under the finger", () => {
    expect(hitCorner(frame, { x: 52, y: 148 })).toBe("tl");
    expect(hitCorner(frame, { x: 345, y: 445 })).toBe("br");
    expect(hitCorner(frame, { x: 200, y: 300 })).toBeNull();
  });

  it("free frame: moves one corner, keeps the opposite one, stays inside the bounds", () => {
    const r = resizeFrame(frame, "br", { x: 900, y: 300 }, bounds, null);
    expect(r.x).toBe(50);
    expect(r.y).toBe(150);
    expect(r.width).toBe(350); // clamped at the right edge
    expect(r.height).toBe(150);
  });

  it("keeps the aspect ratio and the minimum size", () => {
    const r = resizeFrame(frame, "tl", { x: 340, y: 160 }, bounds, 1);
    expect(r.width).toBeCloseTo(r.height);
    expect(r.width).toBeGreaterThanOrEqual(MIN_FRAME);
    expect(r.x + r.width).toBeCloseTo(350);
    expect(r.y + r.height).toBeCloseTo(450);

    const wide = resizeFrame(frame, "br", { x: 400, y: 450 }, bounds, 16 / 9);
    expect(wide.width / wide.height).toBeCloseTo(16 / 9);
    expect(wide.x + wide.width).toBeLessThanOrEqual(400 + 1e-6);
  });
});

describe("frame → crop pixels", () => {
  it("maps the on-screen frame to photo pixels, inside the photo", () => {
    const oriented = { width: 4000, height: 3000 };
    const base = fitRect(area, oriented); // 400 × 300 at y=150 → 10 px per point
    const frame = { x: 50, y: 150, width: 300, height: 300 };
    expect(frameToCrop(frame, base, IDENTITY_VIEW, oriented)).toEqual({ x: 500, y: 0, width: 3000, height: 3000 });

    // zoomed 2× around the centre: the same frame covers half as many pixels
    const zoomed = frameToCrop({ x: 100, y: 200, width: 200, height: 200 }, base, { scale: 2, tx: 0, ty: 0 }, oriented);
    expect(zoomed).toEqual({ x: 1500, y: 1000, width: 1000, height: 1000 });
  });

  it("never returns a crop outside the photo", () => {
    const oriented = { width: 1000, height: 750 };
    const base = fitRect(area, oriented);
    const c = frameToCrop({ x: -20, y: 100, width: 500, height: 400 }, base, IDENTITY_VIEW, oriented);
    expect(c.x).toBeGreaterThanOrEqual(0);
    expect(c.y).toBeGreaterThanOrEqual(0);
    expect(c.x + c.width).toBeLessThanOrEqual(1000);
    expect(c.y + c.height).toBeLessThanOrEqual(750);
  });
});

describe("output size and file size text", () => {
  it("limits the longest side and never upscales", () => {
    expect(outputSize({ width: 4000, height: 3000 }, 1440)).toEqual({ width: 1440, height: 1080 });
    expect(outputSize({ width: 3000, height: 4000 }, 1440)).toEqual({ width: 1080, height: 1440 });
    expect(outputSize({ width: 800, height: 600 }, 1440)).toEqual({ width: 800, height: 600 });
  });

  it("formats bytes", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(312 * 1024)).toBe("312 KB");
    expect(formatBytes(1.5 * 1024 * 1024)).toBe("1.5 MB");
    expect(formatBytes(null)).toBe("");
  });
});
