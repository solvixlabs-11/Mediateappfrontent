import React from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { colors, radii, spacing } from "../../../theme";
import {
  CALL_PURPOSES,
  type CallPurposeKey,
  type VisitCustomerType,
} from "../utils/callPurposes";

interface Props {
  customerType: VisitCustomerType;
  value: CallPurposeKey;
  onChange: (key: CallPurposeKey) => void;
}

// One accent per purpose so the choice is recognisable at a glance
const ACCENT: Record<CallPurposeKey, { fg: string; bg: string }> = {
  GROUP: { fg: "#3B4CCA", bg: "#E8EBFB" },
  REGULAR: { fg: "#0E8A7D", bg: "#DDF3EF" },
  REMINDER: { fg: "#C26A10", bg: "#FDEBD3" },
};

/** Select call purpose: Group / Regular / Reminder, shared by the doctor, chemist and stockist visit flows. */
export function CallPurposePicker({ customerType, value, onChange }: Props) {
  return (
    <View style={styles.list} accessibilityRole="radiogroup">
      {CALL_PURPOSES[customerType].map((p) => {
        const selected = p.key === value;
        const accent = ACCENT[p.key];
        return (
          <TouchableOpacity
            key={p.key}
            activeOpacity={0.85}
            onPress={() => onChange(p.key)}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={`${p.title}. ${p.description}`}
            style={[
              styles.card,
              selected && { borderColor: accent.fg, backgroundColor: accent.bg },
            ]}
          >
            <View style={[styles.iconBox, { backgroundColor: selected ? accent.fg : accent.bg }]}>
              <Feather name={p.icon} size={20} color={selected ? colors.surface : accent.fg} />
            </View>

            <View style={styles.textCol}>
              <View style={styles.titleRow}>
                <Text style={[styles.title, selected && { color: accent.fg }]} numberOfLines={2}>
                  {p.title}
                </Text>
                <View style={[styles.codePill, { backgroundColor: selected ? colors.surface : accent.bg }]}>
                  <Text style={[styles.codeText, { color: accent.fg }]}>{p.code}</Text>
                </View>
              </View>
              <Text style={styles.description}>{p.description}</Text>
            </View>

            <View style={[styles.radio, selected && { backgroundColor: accent.fg, borderColor: accent.fg }]}>
              {selected ? <Feather name="check" size={13} color={colors.surface} /> : null}
            </View>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.md },
  card: {
    flexDirection: "row",
    alignItems: "center",
    padding: spacing.md,
    borderRadius: radii.lg,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  iconBox: {
    width: 46,
    height: 46,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    marginRight: spacing.md,
  },
  textCol: { flex: 1, paddingRight: spacing.sm },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { flexShrink: 1, fontSize: 15, fontWeight: "700", color: colors.textInk },
  codePill: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  codeText: { fontSize: 11, fontWeight: "800" },
  description: { marginTop: 3, fontSize: 12.5, lineHeight: 17, color: colors.textMuted },
  radio: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
});
