/**
 * Reusable skeleton placeholders for the mobile app.
 *
 * Every block inside one <SkeletonGroup> (and therefore inside one
 * <ScreenSkeleton>) shares a single pulse animation, so a whole screen pulses
 * in step and only one native-driven animation runs per placeholder.
 * The pulse is disabled when the OS "reduce motion" setting is on.
 */
import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  DimensionValue,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from "react-native";
import { colors, radii, spacing } from "../theme/tokens";
import {
  resolveSkeletonRows,
  skeletonLineWidths,
  SKELETON_PULSE_MS,
  SKELETON_PULSE_RANGE,
  SkeletonVariant,
} from "./skeletonLayout";

export type { SkeletonVariant } from "./skeletonLayout";

const BONE_COLOR = colors.borderLight;

const PulseContext = createContext<Animated.Value | null>(null);

function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then((value) => {
        if (mounted) setReduce(Boolean(value));
      })
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener?.("reduceMotionChanged", (value: boolean) =>
      setReduce(Boolean(value)),
    );
    return () => {
      mounted = false;
      sub?.remove?.();
    };
  }, []);
  return reduce;
}

/** Provides one shared pulse animation to every SkeletonBlock inside it. */
export const SkeletonGroup: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const parent = useContext(PulseContext);
  const pulse = useRef(new Animated.Value(SKELETON_PULSE_RANGE.to)).current;
  const reduceMotion = useReduceMotion();

  useEffect(() => {
    if (parent || reduceMotion) {
      pulse.setValue(SKELETON_PULSE_RANGE.to);
      return undefined;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: SKELETON_PULSE_RANGE.from,
          duration: SKELETON_PULSE_MS,
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: SKELETON_PULSE_RANGE.to,
          duration: SKELETON_PULSE_MS,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [parent, pulse, reduceMotion]);

  // A nested group reuses the outer animation.
  if (parent) return <>{children}</>;
  return <PulseContext.Provider value={pulse}>{children}</PulseContext.Provider>;
};

export interface SkeletonBlockProps {
  width?: DimensionValue;
  height?: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}

/** A single grey "bone". Pulses when rendered inside a SkeletonGroup. */
export const SkeletonBlock: React.FC<SkeletonBlockProps> = ({
  width = "100%",
  height = 12,
  radius = radii.xs,
  style,
}) => {
  const pulse = useContext(PulseContext);
  return (
    <Animated.View
      style={[
        { width, height, borderRadius: radius, backgroundColor: BONE_COLOR },
        pulse ? { opacity: pulse } : null,
        style,
      ]}
    />
  );
};

export const SkeletonCircle: React.FC<{ size?: number; style?: StyleProp<ViewStyle> }> = ({
  size = 40,
  style,
}) => <SkeletonBlock width={size} height={size} radius={size / 2} style={style} />;

/** A stack of text lines with varied widths. */
export const SkeletonLines: React.FC<{
  lines?: number;
  lineHeight?: number;
  gap?: number;
  offset?: number;
  style?: StyleProp<ViewStyle>;
}> = ({ lines = 2, lineHeight = 10, gap = spacing.sm, offset = 0, style }) => (
  <View style={style}>
    {skeletonLineWidths(lines, offset).map((w, i) => (
      <SkeletonBlock
        key={i}
        width={w as DimensionValue}
        height={i === 0 ? lineHeight + 3 : lineHeight}
        style={i > 0 ? { marginTop: gap } : undefined}
      />
    ))}
  </View>
);

/** A white card matching the app's list cards: avatar/icon + title + meta + trailing chip. */
export const SkeletonListItem: React.FC<{
  avatar?: boolean;
  lines?: number;
  trailing?: boolean;
  index?: number;
}> = ({ avatar = true, lines = 2, trailing = true, index = 0 }) => (
  <View style={styles.card}>
    <View style={styles.row}>
      {avatar ? <SkeletonCircle size={44} style={styles.avatar} /> : null}
      <SkeletonLines lines={lines} offset={index} style={styles.flex} />
      {trailing ? <SkeletonBlock width={56} height={20} radius={radii.full} style={styles.trailing} /> : null}
    </View>
  </View>
);

/** A taller content card: header row, paragraph and a footer of chips. */
export const SkeletonCard: React.FC<{ index?: number; lines?: number }> = ({ index = 0, lines = 3 }) => (
  <View style={styles.card}>
    <View style={styles.row}>
      <SkeletonBlock width={36} height={36} radius={radii.sm} style={styles.avatar} />
      <View style={styles.flex}>
        <SkeletonBlock width="58%" height={13} />
        <SkeletonBlock width="34%" height={10} style={styles.gapSm} />
      </View>
      <SkeletonBlock width={64} height={20} radius={radii.full} />
    </View>
    <SkeletonLines lines={lines} offset={index} style={styles.gapMd} />
    <View style={[styles.row, styles.gapMd]}>
      <SkeletonBlock width={84} height={24} radius={radii.full} />
      <SkeletonBlock width={72} height={24} radius={radii.full} style={styles.chipGap} />
    </View>
  </View>
);

/** A row of KPI tiles as shown on dashboards. */
export const SkeletonStatGrid: React.FC<{ count?: number }> = ({ count = 3 }) => (
  <View style={styles.statRow}>
    {Array.from({ length: count }).map((_, i) => (
      <View key={i} style={[styles.card, styles.statTile, i > 0 && styles.statGap]}>
        <SkeletonBlock width={28} height={28} radius={radii.sm} />
        <SkeletonBlock width="70%" height={18} style={styles.gapMd} />
        <SkeletonBlock width="50%" height={9} style={styles.gapSm} />
      </View>
    ))}
  </View>
);

/** A labelled key/value section, as on detail screens. */
export const SkeletonDetailSection: React.FC<{ rows?: number; index?: number }> = ({ rows = 4, index = 0 }) => (
  <View style={styles.card}>
    <SkeletonBlock width="40%" height={13} />
    {Array.from({ length: rows }).map((_, i) => (
      <View key={i} style={[styles.kvRow, styles.gapMd]}>
        <SkeletonBlock width="30%" height={10} />
        <SkeletonBlock width={`${44 + ((i + index) % 3) * 10}%` as DimensionValue} height={10} />
      </View>
    ))}
  </View>
);

/** Profile/identity header: big avatar, name and role. */
export const SkeletonProfileHeader: React.FC = () => (
  <View style={[styles.card, styles.centerCol]}>
    <SkeletonCircle size={84} />
    <SkeletonBlock width="48%" height={16} style={styles.gapMd} />
    <SkeletonBlock width="32%" height={10} style={styles.gapSm} />
  </View>
);

/** Form placeholder: label + input pairs and a submit button. */
export const SkeletonForm: React.FC<{ fields?: number }> = ({ fields = 5 }) => (
  <View style={styles.card}>
    {Array.from({ length: fields }).map((_, i) => (
      <View key={i} style={i > 0 ? styles.gapLg : undefined}>
        <SkeletonBlock width="30%" height={10} />
        <SkeletonBlock height={44} radius={radii.md} style={styles.gapSm} />
      </View>
    ))}
    <SkeletonBlock height={48} radius={radii.md} style={styles.gapXl} />
  </View>
);

/** Card with a heading, a status line and a full-width action button (e.g. attendance punch). */
export const SkeletonActionCard: React.FC<{ style?: StyleProp<ViewStyle> }> = ({ style }) => (
  <View style={[styles.card, style]}>
    <View style={styles.row}>
      <SkeletonBlock width={40} height={40} radius={radii.md} style={styles.avatar} />
      <View style={styles.flex}>
        <SkeletonBlock width="55%" height={14} />
        <SkeletonBlock width="38%" height={10} style={styles.gapSm} />
      </View>
    </View>
    <SkeletonBlock height={48} radius={radii.md} style={styles.gapLg} />
  </View>
);

/** Horizontal filter/tab chips placeholder. */
export const SkeletonChips: React.FC<{ count?: number }> = ({ count = 3 }) => (
  <View style={[styles.row, styles.chipRow]}>
    {Array.from({ length: count }).map((_, i) => (
      <SkeletonBlock key={i} width={72 + (i % 2) * 16} height={30} radius={radii.full} style={i > 0 ? styles.chipGap : undefined} />
    ))}
  </View>
);

export interface ScreenSkeletonProps {
  /** Which real layout the placeholder should resemble. */
  variant?: SkeletonVariant;
  /** Number of repeated rows/cards/sections. */
  rows?: number;
  /** Show leading avatars on list rows. */
  avatar?: boolean;
  /** Screen-reader announcement, e.g. "Loading meetings". */
  label?: string;
  /** Render the placeholder inside the parent's padding instead of adding its own. */
  inset?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * A full content-area placeholder that mirrors the real layout of a screen.
 * Use it in place of a centred ActivityIndicator while the first load runs;
 * keep pull-to-refresh and "load more" indicators as they are.
 */
export const ScreenSkeleton: React.FC<ScreenSkeletonProps> = ({
  variant = "list",
  rows,
  avatar = true,
  label = "Loading",
  inset = false,
  style,
  testID,
}) => {
  const count = resolveSkeletonRows(variant, rows);
  const items = useMemo(() => Array.from({ length: count }, (_, i) => i), [count]);

  let body: React.ReactNode;
  switch (variant) {
    case "cards":
      body = items.map((i) => <SkeletonCard key={i} index={i} />);
      break;
    case "detail":
      body = (
        <>
          <View style={[styles.card, styles.row]}>
            <SkeletonCircle size={56} style={styles.avatar} />
            <View style={styles.flex}>
              <SkeletonBlock width="62%" height={16} />
              <SkeletonBlock width="40%" height={10} style={styles.gapSm} />
              <SkeletonBlock width={80} height={20} radius={radii.full} style={styles.gapSm} />
            </View>
          </View>
          {items.slice(0, Math.max(1, Math.ceil(count / 2))).map((i) => (
            <SkeletonDetailSection key={i} index={i} rows={i === 0 ? 4 : 3} />
          ))}
        </>
      );
      break;
    case "profile":
      body = (
        <>
          <SkeletonProfileHeader />
          {items.map((i) => (
            <SkeletonListItem key={i} index={i} avatar={false} lines={1} trailing={false} />
          ))}
        </>
      );
      break;
    case "dashboard":
      body = (
        <>
          <SkeletonStatGrid count={3} />
          {items.map((i) => (
            <SkeletonListItem key={i} index={i} avatar={avatar} />
          ))}
        </>
      );
      break;
    case "form":
      body = <SkeletonForm fields={count} />;
      break;
    case "report":
      body = (
        <>
          <SkeletonStatGrid count={2} />
          <View style={styles.card}>
            <View style={[styles.row, styles.tableHead]}>
              <SkeletonBlock width="28%" height={10} />
              <SkeletonBlock width="22%" height={10} />
              <SkeletonBlock width="18%" height={10} />
            </View>
            {items.map((i) => (
              <View key={i} style={[styles.row, styles.tableRow]}>
                <SkeletonBlock width="32%" height={10} />
                <SkeletonBlock width="20%" height={10} />
                <SkeletonBlock width={`${14 + (i % 3) * 4}%` as DimensionValue} height={10} />
              </View>
            ))}
          </View>
        </>
      );
      break;
    case "list":
    default:
      body = items.map((i) => <SkeletonListItem key={i} index={i} avatar={avatar} />);
      break;
  }

  return (
    <SkeletonGroup>
      <View
        testID={testID}
        style={[inset ? null : styles.screenPad, style]}
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={label}
        accessibilityState={{ busy: true }}
        importantForAccessibility="yes"
      >
        <View importantForAccessibility="no-hide-descendants">{body}</View>
      </View>
    </SkeletonGroup>
  );
};

const styles = StyleSheet.create({
  screenPad: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.borderLight,
    padding: spacing.lg,
    marginBottom: spacing.md,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
  },
  flex: {
    flex: 1,
  },
  avatar: {
    marginRight: spacing.md,
  },
  trailing: {
    marginLeft: spacing.md,
  },
  centerCol: {
    alignItems: "center",
    paddingVertical: spacing.xxl,
  },
  gapSm: {
    marginTop: spacing.sm,
  },
  gapMd: {
    marginTop: spacing.md,
  },
  gapLg: {
    marginTop: spacing.lg,
  },
  gapXl: {
    marginTop: spacing.xl,
  },
  chipGap: {
    marginLeft: spacing.sm,
  },
  chipRow: {
    marginBottom: spacing.md,
  },
  statRow: {
    flexDirection: "row",
    marginBottom: spacing.md,
  },
  statTile: {
    flex: 1,
    marginBottom: 0,
    padding: spacing.md,
  },
  statGap: {
    marginLeft: spacing.sm,
  },
  kvRow: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  tableHead: {
    justifyContent: "space-between",
    paddingBottom: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  tableRow: {
    justifyContent: "space-between",
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
});
