/**
 * Pure geometry for the in-app photo editor (no React, no native code, so it is unit-tested).
 *
 * Coordinate spaces:
 *  - "oriented image": the working photo after the user's rotation (and flip). Its pixel size is `orientedSize`.
 *  - "viewport": the on-screen editing area, in layout points. The crop frame lives here.
 * The photo is first fitted (contained) into the viewport ("base" rect), then zoomed/panned by `View`.
 */

export type Rotation = 0 | 90 | 180 | 270;
export type AspectKey = "free" | "original" | "1:1" | "4:3" | "16:9";

export interface Size {
  width: number;
  height: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Zoom/pan applied to the fitted photo: scale about the base rect's centre, then translate. */
export interface View {
  scale: number;
  tx: number;
  ty: number;
}

export type Corner = "tl" | "tr" | "bl" | "br";

export const MAX_ZOOM = 5;
export const MIN_FRAME = 56;
export const CORNER_HIT = 36;
export const IDENTITY_VIEW: View = { scale: 1, tx: 0, ty: 0 };

export const ASPECT_KEYS: AspectKey[] = ["free", "original", "1:1", "4:3", "16:9"];

const BASE_RATIOS: Record<"4:3" | "16:9", [number, number]> = { "4:3": [4, 3], "16:9": [16, 9] };

/** Chip label; 4:3 and 16:9 read "3:4" / "9:16" when turned to portrait. */
export function aspectLabel(key: AspectKey, portrait: boolean): string {
  if (key === "free") return "Free";
  if (key === "original") return "Original";
  if (key === "1:1") return "Square";
  const [a, b] = BASE_RATIOS[key];
  return portrait ? `${b}:${a}` : `${a}:${b}`;
}

/** Width / height ratio the frame must keep, or null for a free frame. */
export function aspectRatio(key: AspectKey, oriented: Size, portrait: boolean): number | null {
  if (key === "free") return null;
  if (key === "original") return oriented.width / oriented.height;
  if (key === "1:1") return 1;
  const [a, b] = BASE_RATIOS[key];
  return portrait ? b / a : a / b;
}

export const normalizeRotation = (deg: number): Rotation => ((((Math.round(deg / 90) * 90) % 360) + 360) % 360) as Rotation;

export function orientedSize(size: Size, rotation: Rotation): Size {
  return rotation === 90 || rotation === 270 ? { width: size.height, height: size.width } : { ...size };
}

/** The largest rect of `content`'s shape that fits inside `container`, centred. */
export function fitRect(container: Rect, content: Size): Rect {
  const k = Math.min(container.width / content.width, container.height / content.height);
  const width = content.width * k;
  const height = content.height * k;
  return {
    x: container.x + (container.width - width) / 2,
    y: container.y + (container.height - height) / 2,
    width,
    height,
  };
}

/** The largest centred rect with the given ratio (or the whole bounds when free). */
export function largestRect(bounds: Rect, ratio: number | null): Rect {
  if (ratio == null) return { ...bounds };
  return fitRect(bounds, { width: ratio, height: 1 });
}

export function intersect(a: Rect, b: Rect): Rect {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.width, b.x + b.width);
  const bottom = Math.min(a.y + a.height, b.y + b.height);
  return { x, y, width: Math.max(0, right - x), height: Math.max(0, bottom - y) };
}

export function inset(r: Rect, by: number): Rect {
  return { x: r.x + by, y: r.y + by, width: Math.max(0, r.width - 2 * by), height: Math.max(0, r.height - 2 * by) };
}

/** Where the zoomed/panned photo sits in the viewport. */
export function imageRect(base: Rect, view: View): Rect {
  const width = base.width * view.scale;
  const height = base.height * view.scale;
  const cx = base.x + base.width / 2 + view.tx;
  const cy = base.y + base.height / 2 + view.ty;
  return { x: cx - width / 2, y: cy - height / 2, width, height };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

/** Keep the zoom within limits and make sure the photo always covers the whole crop frame. */
export function clampView(base: Rect, view: View, frame: Rect): View {
  const needed = Math.max(frame.width / base.width, frame.height / base.height, 1);
  const scale = clamp(view.scale, needed, Math.max(MAX_ZOOM, needed));
  const w = base.width * scale;
  const h = base.height * scale;
  const cx = base.x + base.width / 2;
  const cy = base.y + base.height / 2;
  // photo left <= frame left and photo right >= frame right (same for top/bottom)
  const tx = clamp(view.tx, frame.x + frame.width - cx - w / 2, frame.x - cx + w / 2);
  const ty = clamp(view.ty, frame.y + frame.height - cy - h / 2, frame.y - cy + h / 2);
  return { scale, tx, ty };
}

/** Zoom by `factor` (relative to `start`) keeping the photo point under `startFocal` under `focal`. */
export function pinchView(base: Rect, start: View, factor: number, startFocal: { x: number; y: number }, focal: { x: number; y: number }): View {
  const scale = clamp(start.scale * factor, 0.2, MAX_ZOOM * 2);
  const startRect = imageRect(base, start);
  const scx = startRect.x + startRect.width / 2;
  const scy = startRect.y + startRect.height / 2;
  // focal point relative to the photo centre, in unscaled base units
  const px = (startFocal.x - scx) / start.scale;
  const py = (startFocal.y - scy) / start.scale;
  const ncx = focal.x - px * scale;
  const ncy = focal.y - py * scale;
  return { scale, tx: ncx - (base.x + base.width / 2), ty: ncy - (base.y + base.height / 2) };
}

export function frameCorners(frame: Rect): Record<Corner, { x: number; y: number }> {
  return {
    tl: { x: frame.x, y: frame.y },
    tr: { x: frame.x + frame.width, y: frame.y },
    bl: { x: frame.x, y: frame.y + frame.height },
    br: { x: frame.x + frame.width, y: frame.y + frame.height },
  };
}

/** The corner handle under the finger, if any (the closest within CORNER_HIT). */
export function hitCorner(frame: Rect, point: { x: number; y: number }, hit = CORNER_HIT): Corner | null {
  let best: Corner | null = null;
  let bestDist = hit;
  const corners = frameCorners(frame);
  (Object.keys(corners) as Corner[]).forEach((c) => {
    const d = Math.hypot(corners[c].x - point.x, corners[c].y - point.y);
    if (d <= bestDist) {
      best = c;
      bestDist = d;
    }
  });
  return best;
}

/**
 * New frame after dragging `corner` to `point`. The opposite corner stays put; the frame keeps `ratio`
 * (when set), stays inside `bounds` and never gets smaller than MIN_FRAME.
 */
export function resizeFrame(frame: Rect, corner: Corner, point: { x: number; y: number }, bounds: Rect, ratio: number | null): Rect {
  const right = corner === "tr" || corner === "br";
  const down = corner === "bl" || corner === "br";
  const ax = right ? frame.x : frame.x + frame.width;
  const ay = down ? frame.y : frame.y + frame.height;
  const maxW = right ? bounds.x + bounds.width - ax : ax - bounds.x;
  const maxH = down ? bounds.y + bounds.height - ay : ay - bounds.y;

  let w = Math.max(right ? point.x - ax : ax - point.x, 0);
  let h = Math.max(down ? point.y - ay : ay - point.y, 0);

  if (ratio != null) {
    if (w / Math.max(h, 1e-6) > ratio) w = h * ratio;
    else h = w / ratio;
    const minW = ratio >= 1 ? MIN_FRAME * ratio : MIN_FRAME;
    if (w < minW) {
      w = minW;
      h = w / ratio;
    }
    const shrink = Math.min(1, maxW / w, maxH / h);
    w *= shrink;
    h *= shrink;
  } else {
    w = clamp(w, Math.min(MIN_FRAME, maxW), maxW);
    h = clamp(h, Math.min(MIN_FRAME, maxH), maxH);
  }

  return { x: right ? ax : ax - w, y: down ? ay : ay - h, width: w, height: h };
}

/** Crop rectangle in oriented-image pixels for the frame, rounded and kept inside the photo. */
export function frameToCrop(frame: Rect, base: Rect, view: View, oriented: Size): Rect {
  const img = imageRect(base, view);
  const k = img.width / oriented.width; // viewport points per photo pixel
  let x = Math.round((frame.x - img.x) / k);
  let y = Math.round((frame.y - img.y) / k);
  let width = Math.round(frame.width / k);
  let height = Math.round(frame.height / k);
  x = clamp(x, 0, oriented.width - 1);
  y = clamp(y, 0, oriented.height - 1);
  width = clamp(width, 1, oriented.width - x);
  height = clamp(height, 1, oriented.height - y);
  return { x, y, width, height };
}

/** Output size with the longest side at most `maxSide` (never upscales). */
export function outputSize(size: Size, maxSide: number): Size {
  const longest = Math.max(size.width, size.height);
  if (longest <= maxSide) return { width: size.width, height: size.height };
  const k = maxSide / longest;
  return { width: Math.max(1, Math.round(size.width * k)), height: Math.max(1, Math.round(size.height * k)) };
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
