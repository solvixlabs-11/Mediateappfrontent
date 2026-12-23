/**
 * Building blocks of the role Home screens (MR, Manager, Admin): one visual language for all three.
 * Presentational only: every tap is reported through `onPress(key)` and the screen decides what happens.
 */
import React from "react";
import { StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from "react-native";
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import { colors, radii, shadows, spacing, typography } from "../../../theme";
import {
  VISIT_TILES,
  chunkRows,
  homeTile,
  type HomeIconSpec,
  type HomeRole,
  type HomeTile,
  type HomeTileKey,
  type HomeTone,
} from "../utils/homeLayout";

const NARROW_WIDTH = 350;

export const TONES: Record<HomeTone, { fg: string; bg: string; solid: string }> = {
  navy: { fg: colors.navy, bg: colors.bluePastel, solid: colors.navy },
  blue: { fg: colors.brandBlue, bg: colors.bluePastel, solid: colors.brandBlue },
  teal: { fg: colors.teal, bg: colors.tealPastel, solid: colors.teal },
  orange: { fg: colors.orange, bg: colors.orangePastel, solid: colors.orange },
  purple: { fg: colors.purple, bg: colors.purplePastel, solid: colors.purple },
  red: { fg: colors.accentRed, bg: colors.accentRedPastel, solid: colors.accentRed },
  green: { fg: colors.successGreen, bg: colors.successGreenPastel, solid: colors.successGreen },
};

export function useIsNarrow(): boolean {
  const { width } = useWindowDimensions();
  return width < NARROW_WIDTH;
}

export function HomeIcon({ icon, size, color }: { icon: HomeIconSpec; size: number; color: string }) {
  if (icon.family === "mci") {
    return (
      <MaterialCommunityIcons
        name={icon.name as keyof typeof MaterialCommunityIcons.glyphMap}
        size={size}
        color={color}
      />
    );
  }
  return <Feather name={icon.name as keyof typeof Feather.glyphMap} size={size} color={color} />;
}

export function HomeSectionHeader({
  title,
  actionLabel,
  onAction,
}: {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {actionLabel && onAction ? (
        <TouchableOpacity onPress={onAction} activeOpacity={0.7} hitSlop={8} accessibilityRole="button">
          <Text style={styles.sectionAction}>{actionLabel}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

/** The big navy card: Doctor Visit for field roles, Live Overview for Admin. */
export function SpotlightCard({ tile, onPress }: { tile: HomeTile; onPress: (key: HomeTileKey) => void }) {
  const narrow = useIsNarrow();
  return (
    <TouchableOpacity
      style={[styles.spotlight, narrow && styles.spotlightNarrow]}
      onPress={() => onPress(tile.key)}
      activeOpacity={0.88}
      accessibilityRole="button"
      accessibilityLabel={tile.a11y}
    >
      {/* Decorative watermark */}
      <View style={styles.spotlightWatermark} pointerEvents="none">
        <HomeIcon icon={tile.icon} size={narrow ? 120 : 140} color="rgba(255, 255, 255, 0.09)" />
      </View>

      <View style={styles.spotlightIconBox}>
        <HomeIcon icon={tile.icon} size={24} color={colors.navy} />
      </View>

      <View style={styles.spotlightBottom}>
        <View style={styles.spotlightTextCol}>
          <Text style={[styles.spotlightTitle, narrow && styles.spotlightTitleNarrow]} numberOfLines={1}>
            {tile.title}
          </Text>
          {tile.subtitle ? (
            <Text style={styles.spotlightSubtitle} numberOfLines={1}>
              {tile.subtitle}
            </Text>
          ) : null}
        </View>
        <View style={styles.spotlightArrow}>
          <Feather name="arrow-right" size={20} color={colors.navy} />
        </View>
      </View>
    </TouchableOpacity>
  );
}

/** Chemist / Stockist: pastel card with a solid icon chip. */
export function VisitMiniCard({ tile, onPress }: { tile: HomeTile; onPress: (key: HomeTileKey) => void }) {
  const tone = TONES[tile.tone];
  return (
    <TouchableOpacity
      style={[styles.miniCard, { backgroundColor: tone.bg }]}
      onPress={() => onPress(tile.key)}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={tile.a11y}
    >
      <View style={[styles.miniIconBox, { backgroundColor: tone.solid }]}>
        <HomeIcon icon={tile.icon} size={18} color={colors.surface} />
      </View>
      <Text style={styles.miniTitle} numberOfLines={2}>
        {tile.title.replace(" ", "\n")}
      </Text>
    </TouchableOpacity>
  );
}

/** "+ New Doctor" style pills for unlisted customers. */
export function AddNewRow({ tiles, onPress }: { tiles: HomeTile[]; onPress: (key: HomeTileKey) => void }) {
  return (
    <View style={styles.addRow}>
      {tiles.map((t) => (
        <TouchableOpacity
          key={t.key}
          style={styles.addPill}
          onPress={() => onPress(t.key)}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel={t.a11y}
        >
          <Feather name="plus" size={14} color={TONES[t.tone].fg} />
          <Text style={styles.addPillText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
            {t.title}
          </Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

/** "Start a visit": Doctor Visit spotlight, Chemist + Stockist side by side, then the add-new pills. */
export function VisitLauncher({ role, onPress }: { role: HomeRole; onPress: (key: HomeTileKey) => void }) {
  return (
    <View>
      <SpotlightCard tile={homeTile(VISIT_TILES.primary, role)} onPress={onPress} />
      <View style={[styles.miniRow, { marginTop: spacing.md }]}>
        {VISIT_TILES.secondary.map((k) => (
          <VisitMiniCard key={k} tile={homeTile(k, role)} onPress={onPress} />
        ))}
      </View>
      <AddNewRow tiles={VISIT_TILES.addNew.map((k) => homeTile(k, role))} onPress={onPress} />
    </View>
  );
}

/** White cards with a pastel icon chip. Rows follow `rows` ([2, 3] = two wide, then three compact). */
export function HubGrid({
  tiles,
  rows,
  onPress,
}: {
  tiles: HomeTile[];
  rows: number[];
  onPress: (key: HomeTileKey) => void;
}) {
  const narrow = useIsNarrow();
  // Small phones: never more than two cards per row, so titles stay readable.
  const pattern = narrow ? rows.map((n) => Math.min(n, 2)) : rows;
  return (
    <View style={styles.hubGrid}>
      {chunkRows(tiles, pattern).map((row, i) => {
        const compact = row.length >= 3;
        return (
          <View key={i} style={styles.hubRow}>
            {row.map((t) => {
              const tone = TONES[t.tone];
              return (
                <TouchableOpacity
                  key={t.key}
                  style={[styles.hubCard, compact && styles.hubCardCompact]}
                  onPress={() => onPress(t.key)}
                  activeOpacity={0.82}
                  accessibilityRole="button"
                  accessibilityLabel={t.a11y}
                >
                  <View style={[styles.hubIconBox, compact && styles.hubIconBoxCompact, { backgroundColor: tone.bg }]}>
                    <HomeIcon icon={t.icon} size={compact ? 20 : 22} color={tone.fg} />
                  </View>
                  <Text style={[styles.hubTitle, compact && styles.hubTitleCompact]} numberOfLines={1}>
                    {t.title}
                  </Text>
                  {t.subtitle ? (
                    <Text style={[styles.hubSubtitle, compact && styles.hubSubtitleCompact]} numberOfLines={2}>
                      {t.subtitle}
                    </Text>
                  ) : null}
                </TouchableOpacity>
              );
            })}
            {/* Keep card widths equal on a short last row */}
            {row.length < (pattern[Math.min(i, pattern.length - 1)] ?? row.length)
              ? Array.from({ length: (pattern[Math.min(i, pattern.length - 1)] ?? 0) - row.length }).map((_, k) => (
                  <View key={`pad-${k}`} style={styles.hubPad} />
                ))
              : null}
          </View>
        );
      })}
    </View>
  );
}

/** Compact icon grid inside one card, for the less frequent tools. */
export function ToolsGrid({ tiles, onPress }: { tiles: HomeTile[]; onPress: (key: HomeTileKey) => void }) {
  const narrow = useIsNarrow();
  const width = narrow ? "33.333%" : "25%";
  return (
    <View style={styles.toolsCard}>
      {tiles.map((t) => {
        const tone = TONES[t.tone];
        return (
          <TouchableOpacity
            key={t.key}
            style={[styles.toolItem, { width }]}
            onPress={() => onPress(t.key)}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel={t.a11y}
          >
            <View style={[styles.toolIconBox, { backgroundColor: tone.bg }]}>
              <HomeIcon icon={t.icon} size={20} color={tone.fg} />
            </View>
            <Text style={styles.toolLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
              {t.title}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: spacing.xl,
    marginBottom: spacing.md,
  },
  sectionTitle: {
    ...typography.sectionTitle,
    fontSize: 17,
  },
  sectionAction: {
    ...typography.caption,
    fontSize: 13,
    fontWeight: "700",
    color: colors.brandBlue,
  },

  spotlight: {
    backgroundColor: colors.navy,
    borderRadius: radii.card,
    padding: spacing.lg + 2,
    minHeight: 148,
    justifyContent: "space-between",
    overflow: "hidden",
    ...shadows.card,
  },
  spotlightNarrow: {
    minHeight: 132,
    padding: spacing.lg,
  },
  spotlightWatermark: {
    position: "absolute",
    right: -14,
    top: -18,
  },
  spotlightIconBox: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  spotlightBottom: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    marginTop: spacing.lg,
  },
  spotlightTextCol: {
    flex: 1,
    marginRight: spacing.md,
  },
  spotlightTitle: {
    ...typography.title,
    fontSize: 23,
    lineHeight: 29,
    color: colors.surface,
  },
  spotlightTitleNarrow: {
    fontSize: 20,
    lineHeight: 26,
  },
  spotlightSubtitle: {
    ...typography.caption,
    color: colors.emailSubtitle,
    marginTop: 2,
  },
  spotlightArrow: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },

  miniRow: {
    flexDirection: "row",
    gap: spacing.md,
  },
  miniCard: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 18,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    minHeight: 72,
  },
  miniIconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    marginRight: spacing.sm + 2,
  },
  miniTitle: {
    ...typography.bodyMedium,
    flex: 1,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "700",
  },

  addRow: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  addPill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 9,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  addPillText: {
    ...typography.caption,
    fontSize: 12,
    fontWeight: "700",
    color: colors.textInk,
    flexShrink: 1,
  },

  hubGrid: {
    gap: spacing.md,
  },
  hubRow: {
    flexDirection: "row",
    gap: spacing.md,
  },
  hubPad: {
    flex: 1,
  },
  hubCard: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: 20,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.borderLight,
    ...shadows.soft,
  },
  hubCardCompact: {
    padding: spacing.md,
    borderRadius: 18,
  },
  hubIconBox: {
    width: 44,
    height: 44,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.md,
  },
  hubIconBoxCompact: {
    width: 40,
    height: 40,
    borderRadius: 12,
    marginBottom: spacing.sm + 2,
  },
  hubTitle: {
    ...typography.subheading,
    fontSize: 16,
    fontWeight: "700",
  },
  hubTitleCompact: {
    fontSize: 14,
    lineHeight: 19,
  },
  hubSubtitle: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: 2,
  },
  hubSubtitleCompact: {
    fontSize: 11,
    lineHeight: 15,
  },

  toolsCard: {
    flexDirection: "row",
    flexWrap: "wrap",
    backgroundColor: colors.surface,
    borderRadius: 20,
    paddingTop: spacing.lg,
    paddingHorizontal: spacing.xs,
    borderWidth: 1,
    borderColor: colors.borderLight,
    ...shadows.soft,
  },
  toolItem: {
    alignItems: "center",
    paddingHorizontal: 2,
    marginBottom: spacing.lg,
  },
  toolIconBox: {
    width: 48,
    height: 48,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },
  toolLabel: {
    ...typography.caption,
    fontWeight: "600",
    color: colors.textInk,
    textAlign: "center",
  },
});
