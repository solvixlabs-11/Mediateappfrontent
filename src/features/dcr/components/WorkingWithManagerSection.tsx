import React from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { colors, radii, spacing, typography } from "../../../theme";
import { SkeletonBlock, SkeletonCircle, SkeletonGroup } from "../../../shared/components/Skeleton";
import type { WorkingWithState } from "../hooks/useWorkingWithManager";
import { UNAVAILABLE_TEXT } from "../utils/workingWith";

interface Props {
  state: WorkingWithState;
  /** True when the MR has confirmed they worked with this manager on the visit. */
  selected: boolean;
  onToggle: (selected: boolean) => void;
  onRetry: () => void;
}

/**
 * "Working With Manager" box on the visit form. Shows only the MR's own assigned manager;
 * the MR taps it to record a joint call, or leaves it unselected for an independent call.
 */
export function WorkingWithManagerSection({ state, selected, onToggle, onRetry }: Props) {
  return (
    <View>
      <Text style={styles.label}>Working With Manager</Text>

      {state.status === "loading" ? (
        <SkeletonGroup>
          <View
            style={[styles.card, styles.cardIdle]}
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel="Loading your manager"
          >
            <SkeletonCircle size={36} />
            <View style={{ flex: 1, marginLeft: spacing.md }}>
              <SkeletonBlock width="55%" height={13} />
              <SkeletonBlock width="35%" height={10} style={{ marginTop: spacing.sm }} />
            </View>
          </View>
        </SkeletonGroup>
      ) : state.status === "error" ? (
        <View style={[styles.card, styles.cardIdle]}>
          <Feather name="wifi-off" size={16} color={colors.accentRed} />
          <Text style={[styles.note, { flex: 1, marginLeft: spacing.sm }]}>Couldn't load your manager.</Text>
          <TouchableOpacity onPress={onRetry} accessibilityRole="button" hitSlop={8}>
            <Text style={styles.retry}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : state.kind === "unavailable" ? (
        <View style={[styles.card, styles.cardIdle]}>
          <Feather name="user" size={16} color={colors.textFaint} />
          <Text style={[styles.note, { flex: 1, marginLeft: spacing.sm }]}>{UNAVAILABLE_TEXT[state.reason]}</Text>
        </View>
      ) : (
        <TouchableOpacity
          style={[styles.card, selected ? styles.cardSelected : styles.cardIdle]}
          onPress={() => onToggle(!selected)}
          activeOpacity={0.8}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: selected }}
          accessibilityLabel={`Working with ${state.manager.name}`}
          accessibilityHint={selected ? "Tap to make this an independent call" : "Tap to record a joint call with your manager"}
        >
          <View style={[styles.avatar, selected && { backgroundColor: colors.surface }]}>
            <Feather name={selected ? "user-check" : "user"} size={16} color={colors.brandBlue} />
          </View>
          <View style={{ flex: 1, marginLeft: spacing.md }}>
            <Text style={styles.name}>{state.manager.name}</Text>
            <Text style={styles.meta}>
              {["Your manager", state.manager.regCode, state.manager.territory].filter(Boolean).join(" • ")}
            </Text>
            <Text style={[styles.hint, selected && { color: colors.brandBlue }]}>
              {selected ? "Joint call with your manager" : "Tap if your manager joined this visit"}
            </Text>
          </View>
          <Feather
            name={selected ? "check-circle" : "circle"}
            size={22}
            color={selected ? colors.brandBlue : colors.textFaint}
          />
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  label: {
    ...typography.caption,
    fontSize: 12,
    fontWeight: "700",
    color: colors.navy,
    marginBottom: 6,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: radii.lg,
    padding: spacing.md,
    borderWidth: 1,
  },
  cardIdle: {
    backgroundColor: colors.inputBackground,
    borderColor: colors.borderLight,
  },
  cardSelected: {
    backgroundColor: colors.bluePastel,
    borderColor: colors.brandBlue,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.bluePastel,
    alignItems: "center",
    justifyContent: "center",
  },
  name: {
    ...typography.body,
    fontSize: 14,
    fontWeight: "700",
    color: colors.textInk,
  },
  meta: {
    ...typography.caption,
    fontSize: 12,
    color: colors.textMuted,
  },
  hint: {
    ...typography.caption,
    fontSize: 11,
    color: colors.textFaint,
    marginTop: 2,
  },
  note: {
    ...typography.body,
    fontSize: 13,
    color: colors.textMuted,
  },
  retry: {
    ...typography.body,
    fontSize: 13,
    fontWeight: "700",
    color: colors.brandBlue,
  },
});
