import {
  defaultSkeletonRows,
  resolveSkeletonRows,
  skeletonLineWidths,
  SKELETON_PULSE_RANGE,
} from "../skeletonLayout";

// The app tsconfig has no Node types (it targets React Native); declare the little this test needs.
declare const require: (id: string) => unknown;
declare const __dirname: string;
const fs = require("fs") as {
  readdirSync: (dir: string, opts: { withFileTypes: true }) => { name: string; isDirectory: () => boolean }[];
  readFileSync: (file: string, enc: "utf8") => string;
};
const path = require("path") as {
  resolve: (...parts: string[]) => string;
  join: (...parts: string[]) => string;
  relative: (from: string, to: string) => string;
};

describe("skeletonLineWidths", () => {
  it("returns one width per line with a shorter last line", () => {
    const widths = skeletonLineWidths(4);
    expect(widths).toHaveLength(4);
    expect(widths[3]).toBe("52%");
    expect(new Set(widths.slice(0, 3)).size).toBe(3);
  });

  it("keeps a single line at full cycle width", () => {
    expect(skeletonLineWidths(1)).toEqual(["92%"]);
  });

  it("offsets the cycle so neighbouring rows differ", () => {
    expect(skeletonLineWidths(2, 0)[0]).not.toBe(skeletonLineWidths(2, 1)[0]);
  });

  it("handles zero, negative and fractional counts", () => {
    expect(skeletonLineWidths(0)).toEqual([]);
    expect(skeletonLineWidths(-3)).toEqual([]);
    expect(skeletonLineWidths(2.9)).toHaveLength(2);
  });
});

describe("resolveSkeletonRows", () => {
  it("uses the variant default when rows is not given", () => {
    expect(resolveSkeletonRows("list")).toBe(defaultSkeletonRows("list"));
    expect(resolveSkeletonRows("cards")).toBe(defaultSkeletonRows("cards"));
  });

  it("clamps to 1..12", () => {
    expect(resolveSkeletonRows("list", 0)).toBe(1);
    expect(resolveSkeletonRows("list", 50)).toBe(12);
    expect(resolveSkeletonRows("report", 7.6)).toBe(7);
    expect(resolveSkeletonRows("form", Number.NaN)).toBe(defaultSkeletonRows("form"));
  });
});

it("pulses between a visible low and full opacity", () => {
  expect(SKELETON_PULSE_RANGE.from).toBeGreaterThan(0.2);
  expect(SKELETON_PULSE_RANGE.to).toBe(1);
});

/**
 * Regression guard: screen content should use ScreenSkeleton while it loads,
 * not a big centred spinner. Button/"load more"/map spinners are allowed.
 */
describe("no full-screen spinners in feature screens", () => {
  const SRC = path.resolve(__dirname, "../../..");
  const ALLOWED = new Set([
    // Fingerprint-scan style animation inside the attendance sheet.
    "features/dashboard/components/BiometricAttendanceModal.tsx",
    // Google Maps WebView boot overlay.
    "features/tracking/screens/LiveTrackingScreen.tsx",
    // Shared Loader kept for "load more" footers.
    "shared/components/StateViews.tsx",
  ]);

  function walk(dir: string, out: string[]) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== "__tests__" && entry.name !== "mocks") walk(full, out);
      } else if (entry.name.endsWith(".tsx")) {
        out.push(full);
      }
    }
    return out;
  }

  it("has no ActivityIndicator size=large outside the allow-list", () => {
    const offenders = walk(SRC, [])
      .map((f) => path.relative(SRC, f).replace(/\\/g, "/"))
      .filter((rel) => !ALLOWED.has(rel))
      .filter((rel) => /<ActivityIndicator[^>]*size="large"/.test(fs.readFileSync(path.join(SRC, rel), "utf8")));
    expect(offenders).toEqual([]);
  });

  it("does not use the spinner Loader for first loads", () => {
    const offenders = walk(SRC, [])
      .map((f) => path.relative(SRC, f).replace(/\\/g, "/"))
      .filter((rel) => {
        const text = fs.readFileSync(path.join(SRC, rel), "utf8");
        const uses = text.match(/<Loader message="[^"]*"/g) ?? [];
        return uses.some((u: string) => !/more/i.test(u));
      });
    expect(offenders).toEqual([]);
  });
});
