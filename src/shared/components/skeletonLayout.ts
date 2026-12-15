/**
 * Pure layout helpers for skeleton placeholders.
 *
 * Kept free of React Native imports so they can be unit tested in the
 * node jest environment.
 */

export type SkeletonVariant =
  | "list"
  | "cards"
  | "detail"
  | "profile"
  | "dashboard"
  | "form"
  | "report";

/** Lowest / highest opacity of the shared pulse animation. */
export const SKELETON_PULSE_RANGE = { from: 0.45, to: 1 } as const;
/** Duration of one half of the pulse (fade out or fade in), in ms. */
export const SKELETON_PULSE_MS = 750;

const LINE_WIDTH_CYCLE = ["92%", "76%", "84%", "64%", "88%", "70%"] as const;

/**
 * Widths for a stack of text lines. The cycle avoids a "barcode" look where
 * every line is the same length; the last line of a paragraph is shorter.
 */
export function skeletonLineWidths(count: number, offset = 0): string[] {
  const safeCount = Math.max(0, Math.floor(count));
  const widths: string[] = [];
  for (let i = 0; i < safeCount; i += 1) {
    widths.push(LINE_WIDTH_CYCLE[(i + offset) % LINE_WIDTH_CYCLE.length]);
  }
  if (safeCount > 1) {
    widths[safeCount - 1] = "52%";
  }
  return widths;
}

/** Default number of placeholder rows for each variant. */
export function defaultSkeletonRows(variant: SkeletonVariant): number {
  switch (variant) {
    case "list":
      return 6;
    case "cards":
      return 4;
    case "detail":
      return 5;
    case "profile":
      return 4;
    case "dashboard":
      return 3;
    case "form":
      return 5;
    case "report":
      return 6;
    default:
      return 4;
  }
}

/** Clamp the requested row count to something sensible for a placeholder. */
export function resolveSkeletonRows(variant: SkeletonVariant, rows?: number): number {
  if (rows === undefined || !Number.isFinite(rows)) {
    return defaultSkeletonRows(variant);
  }
  return Math.min(12, Math.max(1, Math.floor(rows)));
}
