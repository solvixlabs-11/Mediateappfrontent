/**
 * Full-screen photo editor: crop (draggable corners, 3×3 grid, pinch-zoom, pan), aspect presets, rotate,
 * flip, reset, retake / choose another, and a preview with the final size before the photo is used.
 * Mount exactly once near the app root; open it with `openImageEditor(...)`.
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  GestureResponderEvent,
  Image,
  LayoutChangeEvent,
  Modal,
  NativeTouchEvent,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import { colors, fontFamilies, radii, spacing } from "../theme/tokens";
import { AppAlert } from "../components/alert";
import {
  ASPECT_KEYS,
  type AspectKey,
  type Corner,
  type Rect,
  type Rotation,
  type Size,
  type View as ViewState,
  IDENTITY_VIEW,
  aspectLabel,
  aspectRatio,
  clampView,
  fitRect,
  formatBytes,
  hitCorner,
  imageRect,
  inset,
  intersect,
  largestRect,
  normalizeRotation,
  orientedSize,
  pinchView,
  resizeFrame,
  frameToCrop,
  frameCorners,
} from "./cropMath";
import { exportEditedImage, prepareForEditing, type EditedImage } from "./processImage";
import { type ImageEditorRequest, useImageEditorStore } from "./imageEditorStore";

const CANVAS = "#0B1030";
const PANEL = "#141A45";
const DIM = "rgba(6, 9, 28, 0.62)";
const AREA_PAD = 20;
const HANDLE = 22;
const HANDLE_THICK = 3;

type Phase = "preparing" | "editing" | "saving" | "review";
type Working = Size & { uri: string };

export const ImageEditorHost: React.FC = () => {
  const request = useImageEditorStore((s) => s.request);
  const registerHost = useImageEditorStore((s) => s.registerHost);
  useEffect(() => registerHost(), [registerHost]);
  if (!request) return null;
  return <ImageEditorModal key={request.id} request={request} />;
};

const portraitOf = (s: Size) => s.height > s.width;

const ImageEditorModal: React.FC<{ request: ImageEditorRequest }> = ({ request }) => {
  const insets = useSafeAreaInsets();
  const finish = useImageEditorStore((s) => s.finish);
  const done = (result: Parameters<typeof finish>[1]) => finish(request.id, result);

  const aspects = request.aspects?.length ? request.aspects : ASPECT_KEYS;
  const defaultAspect: AspectKey =
    request.defaultAspect && aspects.includes(request.defaultAspect) ? request.defaultAspect : aspects[0];

  const [phase, setPhase] = useState<Phase>("preparing");
  const [working, setWorking] = useState<Working | null>(null);
  const [rotation, setRotation] = useState<Rotation>(0);
  const [flipped, setFlipped] = useState(false);
  const [aspect, setAspect] = useState<AspectKey>(defaultAspect);
  const [portrait, setPortrait] = useState(false);
  const [resetToken, setResetToken] = useState(0);
  const [viewport, setViewport] = useState<Size | null>(null);
  const [frame, setFrame] = useState<Rect | null>(null);
  const [view, setView] = useState<ViewState>(IDENTITY_VIEW);
  const [result, setResult] = useState<EditedImage | null>(null);

  // 1. Upright, size-limited working copy.
  useEffect(() => {
    let alive = true;
    prepareForEditing(request.uri)
      .then((w) => {
        if (!alive) return;
        setWorking(w);
        setPortrait(portraitOf(w));
        setPhase("editing");
      })
      .catch(() => {
        if (!alive) return;
        AppAlert.alert("Photo could not be opened", "This photo could not be loaded in the editor. Please try another one.");
        done({ status: "cancel" });
      });
    return () => {
      alive = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const oriented = useMemo(() => (working ? orientedSize(working, rotation) : null), [working, rotation]);
  const area = useMemo(() => (viewport ? inset({ x: 0, y: 0, ...viewport }, AREA_PAD) : null), [viewport]);
  const base = useMemo(() => (area && oriented ? fitRect(area, oriented) : null), [area, oriented]);
  const ratio = oriented ? aspectRatio(aspect, oriented, portrait) : null;

  // 2. Fresh frame + view whenever the photo, the space, the rotation, the preset or a reset changes.
  useEffect(() => {
    if (!base || !area) return;
    const nextFrame = largestRect(intersect(base, area), ratio);
    setView(clampView(base, IDENTITY_VIEW, nextFrame));
    setFrame(nextFrame);
  }, [base, area, ratio, resetToken]); // eslint-disable-line react-hooks/exhaustive-deps

  // Latest values for the gesture handlers (created once).
  const live = useRef({ base, area, ratio, frame, view });
  live.current = { base, area, ratio, frame, view };

  const gesture = useRef({
    mode: "none" as "none" | "pan" | "pinch" | "corner",
    corner: null as Corner | null,
    origin: { x: 0, y: 0 },
    startPoint: { x: 0, y: 0 },
    grabOffset: { x: 0, y: 0 },
    startView: IDENTITY_VIEW,
    startFrame: null as Rect | null,
    startDist: 1,
    startFocal: { x: 0, y: 0 },
  });

  const responder = useMemo(() => {
    const g = gesture.current;
    const pointOf = (t: NativeTouchEvent) => ({ x: t.pageX - g.origin.x, y: t.pageY - g.origin.y });
    const startPinch = (a: NativeTouchEvent, b: NativeTouchEvent) => {
      const pa = pointOf(a);
      const pb = pointOf(b);
      g.mode = "pinch";
      g.startDist = Math.max(1, Math.hypot(pa.x - pb.x, pa.y - pb.y));
      g.startFocal = { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 };
      g.startView = live.current.view;
    };
    const startSingle = (p: { x: number; y: number }) => {
      const { frame: f, view: v } = live.current;
      const corner = f ? hitCorner(f, p) : null;
      g.startPoint = p;
      g.startView = v;
      g.startFrame = f;
      g.corner = corner;
      g.mode = corner ? "corner" : "pan";
      if (corner && f) {
        const c = frameCorners(f)[corner];
        g.grabOffset = { x: c.x - p.x, y: c.y - p.y };
      }
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e: GestureResponderEvent) => {
        const ne = e.nativeEvent;
        // children ignore touches, so location* is relative to the editing area
        g.origin = { x: ne.pageX - ne.locationX, y: ne.pageY - ne.locationY };
        const touches = ne.touches ?? [];
        if (touches.length >= 2) startPinch(touches[0], touches[1]);
        else startSingle({ x: ne.locationX, y: ne.locationY });
      },
      onPanResponderMove: (e: GestureResponderEvent) => {
        const { base: b, area: a, ratio: r, frame: f, view: v } = live.current;
        if (!b || !a || !f) return;
        const touches = e.nativeEvent.touches ?? [];
        if (touches.length >= 2) {
          if (g.mode !== "pinch") startPinch(touches[0], touches[1]);
          const pa = pointOf(touches[0]);
          const pb = pointOf(touches[1]);
          const dist = Math.max(1, Math.hypot(pa.x - pb.x, pa.y - pb.y));
          const focal = { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 };
          setView(clampView(b, pinchView(b, g.startView, dist / g.startDist, g.startFocal, focal), f));
          return;
        }
        const t = touches[0];
        if (!t) return;
        const p = pointOf(t);
        if (g.mode === "pinch") {
          // one finger lifted: continue as a pan from here
          g.mode = "pan";
          g.startPoint = p;
          g.startView = v;
          return;
        }
        if (g.mode === "pan") {
          const next = { ...g.startView, tx: g.startView.tx + p.x - g.startPoint.x, ty: g.startView.ty + p.y - g.startPoint.y };
          setView(clampView(b, next, f));
        } else if (g.mode === "corner" && g.corner && g.startFrame) {
          const bounds = intersect(imageRect(b, v), a);
          const target = { x: p.x + g.grabOffset.x, y: p.y + g.grabOffset.y };
          setFrame(resizeFrame(g.startFrame, g.corner, target, bounds, r));
        }
      },
      onPanResponderRelease: () => {
        g.mode = "none";
      },
      onPanResponderTerminate: () => {
        g.mode = "none";
      },
    });
  }, []);

  const onViewportLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (!viewport || Math.abs(viewport.width - width) > 0.5 || Math.abs(viewport.height - height) > 0.5) {
      setViewport({ width, height });
    }
  };

  const rotate = (delta: 90 | -90) => {
    if (!working) return;
    const next = normalizeRotation(rotation + delta);
    setRotation(next);
    setPortrait(portraitOf(orientedSize(working, next)));
  };

  const chooseAspect = (key: AspectKey) => {
    if (key === aspect) {
      if (key === "4:3" || key === "16:9") setPortrait((p) => !p);
      return;
    }
    setAspect(key);
    if (oriented) setPortrait(portraitOf(oriented));
  };

  const reset = () => {
    setRotation(0);
    setFlipped(false);
    setAspect(defaultAspect);
    if (working) setPortrait(portraitOf(working));
    setResetToken((n) => n + 1);
  };

  const save = async () => {
    if (!working || !frame || !base || !oriented) return;
    setPhase("saving");
    try {
      const crop = frameToCrop(frame, base, view, oriented);
      setResult(await exportEditedImage(working.uri, { rotation, flipped, crop }));
      setPhase("review");
    } catch {
      setPhase("editing");
      AppAlert.alert("Photo not saved", "The edited photo could not be saved. Please try again.");
    }
  };

  const onBack = () => {
    if (phase === "review") setPhase("editing");
    else if (phase !== "saving") done({ status: "cancel" });
  };

  const retakeLabel = request.source === "camera" ? "Retake" : "Choose another";
  const retakeIcon = request.source === "camera" ? "camera" : "image";
  const busy = phase === "saving";

  return (
    <Modal visible animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={onBack}>
      <StatusBar style="light" />
      <View style={[styles.root, { paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, spacing.sm) }]}>
        {phase === "review" && result ? (
          <ReviewPane
            result={result}
            onBack={() => setPhase("editing")}
            onUse={() => done({ status: "done", ...result })}
          />
        ) : (
          <>
            <View style={styles.header}>
              <IconButton icon="x" label="Cancel" onPress={() => done({ status: "cancel" })} disabled={busy} />
              <Text style={styles.title} numberOfLines={1}>{request.title ?? "Edit photo"}</Text>
              <Pressable
                onPress={reset}
                disabled={busy || phase !== "editing"}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Reset all edits"
                style={({ pressed }) => [styles.textBtn, pressed && styles.pressed]}
              >
                <Text style={styles.textBtnLabel}>Reset</Text>
              </Pressable>
              <Pressable
                onPress={() => void save()}
                disabled={busy || phase !== "editing"}
                accessibilityRole="button"
                accessibilityLabel="Done editing"
                style={({ pressed }) => [styles.doneBtn, (busy || phase !== "editing") && styles.off, pressed && styles.pressed]}
              >
                <Feather name="check" size={18} color={colors.textLight} />
                <Text style={styles.doneLabel}>Done</Text>
              </Pressable>
            </View>

            <View style={styles.viewport} onLayout={onViewportLayout} {...responder.panHandlers}>
              {working && base && frame && oriented ? (
                <EditorCanvas working={working} oriented={oriented} base={base} view={view} frame={frame} rotation={rotation} flipped={flipped} viewport={viewport} />
              ) : null}
              {phase === "preparing" || busy ? (
                <View style={styles.busy} pointerEvents="none">
                  <ActivityIndicator size="small" color={colors.textLight} />
                  <Text style={styles.busyText}>{busy ? "Saving photo…" : "Preparing photo…"}</Text>
                </View>
              ) : null}
            </View>

            {aspects.length > 1 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} style={styles.chipsBar}>
                {aspects.map((key) => {
                  const active = key === aspect;
                  return (
                    <Pressable
                      key={key}
                      onPress={() => chooseAspect(key)}
                      disabled={busy}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={`Aspect ${aspectLabel(key, portrait)}`}
                      style={({ pressed }) => [styles.chip, active && styles.chipActive, pressed && styles.pressed]}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>{aspectLabel(key, active && portrait)}</Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : null}

            <View style={styles.toolbar}>
              <Tool label="Rotate left" onPress={() => rotate(-90)} disabled={busy}>
                <Feather name="rotate-ccw" size={20} color={colors.textLight} />
              </Tool>
              <Tool label="Rotate right" onPress={() => rotate(90)} disabled={busy}>
                <Feather name="rotate-cw" size={20} color={colors.textLight} />
              </Tool>
              <Tool label="Flip" onPress={() => setFlipped((f) => !f)} disabled={busy} active={flipped}>
                <MaterialCommunityIcons name="flip-horizontal" size={22} color={colors.textLight} />
              </Tool>
              <Tool label={retakeLabel} onPress={() => done({ status: "retake" })} disabled={busy}>
                <Feather name={retakeIcon} size={20} color={colors.textLight} />
              </Tool>
            </View>
          </>
        )}
      </View>
    </Modal>
  );
};

const EditorCanvas: React.FC<{
  working: Working;
  oriented: Size;
  base: Rect;
  view: ViewState;
  frame: Rect;
  rotation: Rotation;
  flipped: boolean;
  viewport: Size | null;
}> = ({ working, oriented, base, view, frame, rotation, flipped, viewport }) => {
  const img = imageRect(base, view);
  const k = img.width / oriented.width;
  // The image view keeps the unrotated shape and is rotated about its centre (then mirrored on screen),
  // the same order the export uses: rotate → flip.
  const w = working.width * k;
  const h = working.height * k;
  const vw = viewport?.width ?? 0;
  const vh = viewport?.height ?? 0;
  const right = frame.x + frame.width;
  const bottom = frame.y + frame.height;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Image
        source={{ uri: working.uri }}
        resizeMode="stretch"
        style={{
          position: "absolute",
          left: img.x + img.width / 2 - w / 2,
          top: img.y + img.height / 2 - h / 2,
          width: w,
          height: h,
          transform: [{ scaleX: flipped ? -1 : 1 }, { rotate: `${rotation}deg` }],
        }}
      />
      {/* dim everything outside the frame */}
      <View style={[styles.dim, { left: 0, top: 0, width: vw, height: frame.y }]} />
      <View style={[styles.dim, { left: 0, top: bottom, width: vw, height: Math.max(0, vh - bottom) }]} />
      <View style={[styles.dim, { left: 0, top: frame.y, width: frame.x, height: frame.height }]} />
      <View style={[styles.dim, { left: right, top: frame.y, width: Math.max(0, vw - right), height: frame.height }]} />
      {/* frame, 3×3 grid, corner handles */}
      <View style={[styles.frame, { left: frame.x, top: frame.y, width: frame.width, height: frame.height }]}>
        <View style={[styles.gridV, { left: "33.333%" }]} />
        <View style={[styles.gridV, { left: "66.666%" }]} />
        <View style={[styles.gridH, { top: "33.333%" }]} />
        <View style={[styles.gridH, { top: "66.666%" }]} />
      </View>
      <CornerHandle x={frame.x} y={frame.y} corner="tl" />
      <CornerHandle x={right} y={frame.y} corner="tr" />
      <CornerHandle x={frame.x} y={bottom} corner="bl" />
      <CornerHandle x={right} y={bottom} corner="br" />
    </View>
  );
};

const CornerHandle: React.FC<{ x: number; y: number; corner: Corner }> = ({ x, y, corner }) => {
  const right = corner === "tr" || corner === "br";
  const down = corner === "bl" || corner === "br";
  const left = right ? x - HANDLE + HANDLE_THICK / 2 : x - HANDLE_THICK / 2;
  const top = down ? y - HANDLE + HANDLE_THICK / 2 : y - HANDLE_THICK / 2;
  return (
    <View style={{ position: "absolute", left, top, width: HANDLE, height: HANDLE }}>
      <View style={[styles.handleBar, { width: HANDLE, height: HANDLE_THICK, top: down ? HANDLE - HANDLE_THICK : 0 }]} />
      <View style={[styles.handleBar, { width: HANDLE_THICK, height: HANDLE, left: right ? HANDLE - HANDLE_THICK : 0 }]} />
    </View>
  );
};

const ReviewPane: React.FC<{ result: EditedImage; onBack: () => void; onUse: () => void }> = ({ result, onBack, onUse }) => {
  const size = formatBytes(result.sizeBytes);
  return (
    <>
      <View style={styles.header}>
        <IconButton icon="arrow-left" label="Back to editing" onPress={onBack} />
        <Text style={styles.title}>Preview</Text>
      </View>
      <View style={styles.previewWrap}>
        <Image source={{ uri: result.uri }} style={styles.preview} resizeMode="contain" accessibilityLabel="Edited photo preview" />
      </View>
      <View style={styles.infoRow}>
        <Feather name="image" size={14} color={colors.textFaint} />
        <Text style={styles.infoText}>
          {result.width} × {result.height} px{size ? `  ·  ${size}` : ""}
        </Text>
      </View>
      <View style={styles.reviewActions}>
        <Pressable onPress={onBack} accessibilityRole="button" style={({ pressed }) => [styles.outlineBtn, pressed && styles.pressed]}>
          <Feather name="edit-2" size={16} color={colors.textLight} />
          <Text style={styles.outlineLabel}>Edit again</Text>
        </Pressable>
        <Pressable onPress={onUse} accessibilityRole="button" style={({ pressed }) => [styles.solidBtn, pressed && styles.pressed]}>
          <Feather name="check" size={16} color={colors.textLight} />
          <Text style={styles.solidLabel}>Use photo</Text>
        </Pressable>
      </View>
    </>
  );
};

const IconButton: React.FC<{ icon: React.ComponentProps<typeof Feather>["name"]; label: string; onPress: () => void; disabled?: boolean }> = ({
  icon,
  label,
  onPress,
  disabled,
}) => (
  <Pressable
    onPress={onPress}
    disabled={disabled}
    hitSlop={10}
    accessibilityRole="button"
    accessibilityLabel={label}
    style={({ pressed }) => [styles.iconBtn, disabled && styles.off, pressed && styles.pressed]}
  >
    <Feather name={icon} size={22} color={colors.textLight} />
  </Pressable>
);

const Tool: React.FC<{ label: string; onPress: () => void; disabled?: boolean; active?: boolean; children: React.ReactNode }> = ({
  label,
  onPress,
  disabled,
  active,
  children,
}) => (
  <Pressable
    onPress={onPress}
    disabled={disabled}
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityState={{ selected: !!active, disabled: !!disabled }}
    style={({ pressed }) => [styles.tool, disabled && styles.off, pressed && styles.pressed]}
  >
    <View style={[styles.toolIcon, active && styles.toolIconActive]}>{children}</View>
    <Text style={styles.toolLabel} numberOfLines={1}>{label}</Text>
  </Pressable>
);

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: CANVAS },
  header: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.md, minHeight: 56 },
  title: { flex: 1, fontFamily: fontFamilies.bold, fontSize: 17, color: colors.textLight },
  iconBtn: { width: 40, height: 40, borderRadius: radii.full, alignItems: "center", justifyContent: "center" },
  textBtn: { paddingHorizontal: spacing.sm, paddingVertical: spacing.sm },
  textBtnLabel: { fontFamily: fontFamilies.semiBold, fontSize: 14, color: colors.textFaint },
  doneBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.brandBlue,
    paddingHorizontal: spacing.lg,
    height: 38,
    borderRadius: radii.full,
  },
  doneLabel: { fontFamily: fontFamilies.bold, fontSize: 14, color: colors.textLight },
  viewport: { flex: 1, overflow: "hidden" },
  dim: { position: "absolute", backgroundColor: DIM },
  frame: { position: "absolute", borderWidth: 1, borderColor: "rgba(255,255,255,0.9)" },
  gridV: { position: "absolute", top: 0, bottom: 0, width: StyleSheet.hairlineWidth, backgroundColor: "rgba(255,255,255,0.55)" },
  gridH: { position: "absolute", left: 0, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: "rgba(255,255,255,0.55)" },
  handleBar: { position: "absolute", backgroundColor: colors.textLight, borderRadius: 2 },
  busy: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center", gap: spacing.md, backgroundColor: "rgba(11,16,48,0.55)" },
  busyText: { fontFamily: fontFamilies.medium, fontSize: 14, color: colors.textLight },
  chipsBar: { flexGrow: 0 },
  chips: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.sm },
  chip: {
    paddingHorizontal: spacing.lg,
    height: 34,
    borderRadius: radii.full,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: PANEL,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  chipActive: { backgroundColor: colors.brandBlue, borderColor: colors.brandBlueLight },
  chipText: { fontFamily: fontFamilies.semiBold, fontSize: 13, color: colors.textFaint },
  chipTextActive: { color: colors.textLight },
  toolbar: {
    flexDirection: "row",
    justifyContent: "space-around",
    backgroundColor: PANEL,
    marginHorizontal: spacing.md,
    borderRadius: radii.lg,
    paddingVertical: spacing.sm,
  },
  tool: { alignItems: "center", gap: 4, minWidth: 72, paddingVertical: 2 },
  toolIcon: { width: 40, height: 40, borderRadius: radii.full, alignItems: "center", justifyContent: "center" },
  toolIconActive: { backgroundColor: colors.brandBlue },
  toolLabel: { fontFamily: fontFamilies.medium, fontSize: 11.5, color: colors.textFaint },
  previewWrap: { flex: 1, padding: spacing.lg },
  preview: { flex: 1, width: "100%" },
  infoRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: spacing.sm },
  infoText: { fontFamily: fontFamilies.semiBold, fontSize: 13, color: colors.textFaint },
  reviewActions: { flexDirection: "row", gap: spacing.md, paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  outlineBtn: {
    flex: 1,
    flexDirection: "row",
    gap: spacing.sm,
    minHeight: 50,
    borderRadius: radii.full,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.25)",
  },
  outlineLabel: { fontFamily: fontFamilies.bold, fontSize: 15, color: colors.textLight },
  solidBtn: {
    flex: 1,
    flexDirection: "row",
    gap: spacing.sm,
    minHeight: 50,
    borderRadius: radii.full,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.brandBlue,
  },
  solidLabel: { fontFamily: fontFamilies.bold, fontSize: 15, color: colors.textLight },
  off: { opacity: 0.45 },
  pressed: { opacity: 0.8 },
});
