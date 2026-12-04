import React from "react";
import { ActivityIndicator, Linking, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { colors, radii, spacing } from "../../../shared/theme/tokens";
import { useLastVisit } from "../hooks/useLastVisit";
import {
  buildDirectionsUrl,
  formatVisitDate,
  humanizeCode,
  type DirectionsTarget,
  type VisitCustomerType,
} from "../utils/lastVisit";

interface Props {
  customerType: VisitCustomerType;
  customerId: number | null | undefined;
  customerName: string;
  /** Real stored location of the customer, used for Get Directions. */
  target: DirectionsTarget;
}

/** "Last Visit" card + Get Directions for the customer chosen on the visit form. */
export function SelectedCustomerVisitInfo({ customerType, customerId, customerName, target }: Props) {
  const last = useLastVisit(customerType, customerId);
  const directionsUrl = buildDirectionsUrl(target);

  const openDirections = () => {
    if (directionsUrl) void Linking.openURL(directionsUrl).catch(() => undefined);
  };

  const date = formatVisitDate(last.data?.dcr_date);
  const status = humanizeCode(last.data?.status);
  const outcome = humanizeCode(last.data?.call_outcome);
  const purpose = humanizeCode(last.data?.call_purpose);

  return (
    <View style={styles.wrap} accessibilityLabel={`Visit information for ${customerName}`}>
      <View style={styles.card}>
        <View style={styles.header}>
          <View style={styles.iconBox}>
            <Feather name="clock" size={16} color={colors.brandBlue} />
          </View>
          <Text style={styles.title}>Last Visit</Text>
        </View>

        {last.status === "loading" && (
          <View style={styles.row}>
            <ActivityIndicator size="small" color={colors.brandBlue} />
            <Text style={styles.muted}>Checking visit history…</Text>
          </View>
        )}

        {last.status === "error" && (
          <View>
            <Text style={styles.error}>{last.message}</Text>
            <TouchableOpacity onPress={last.retry} style={styles.retry} accessibilityRole="button">
              <Feather name="refresh-cw" size={14} color={colors.brandBlue} />
              <Text style={styles.retryText}>Retry</Text>
            </TouchableOpacity>
          </View>
        )}

        {last.status === "ready" && !last.data?.has_previous_visit && (
          <Text style={styles.muted}>No previous visit recorded</Text>
        )}

        {last.status === "ready" && last.data?.has_previous_visit && (
          <View style={{ gap: spacing.xs }}>
            <Text style={styles.date}>{date ?? "Date unavailable"}</Text>
            <View style={styles.chips}>
              {status ? <Text style={styles.chip}>{status}</Text> : null}
              {outcome ? <Text style={styles.chip}>{outcome}</Text> : null}
              {purpose ? <Text style={styles.chip}>{purpose} call</Text> : null}
            </View>
            {last.data.visited_by ? <Text style={styles.muted}>Visited by {last.data.visited_by}</Text> : null}
            {last.data.remarks ? (
              <Text style={styles.remarks} numberOfLines={3}>
                {last.data.remarks}
              </Text>
            ) : null}
          </View>
        )}
      </View>

      <TouchableOpacity
        style={[styles.directions, !directionsUrl && styles.directionsDisabled]}
        onPress={openDirections}
        disabled={!directionsUrl}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel="Get directions to the selected customer"
        accessibilityState={{ disabled: !directionsUrl }}
      >
        <Feather name="navigation" size={16} color={directionsUrl ? "#fff" : colors.textFaint} />
        <Text style={[styles.directionsText, !directionsUrl && { color: colors.textFaint }]}>
          {directionsUrl ? "Get Directions" : "No address or location on file"}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm, marginTop: spacing.sm },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  header: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  iconBox: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.bluePastel,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontSize: 14, fontWeight: "700", color: colors.navy },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  muted: { fontSize: 13, color: colors.textMuted, flexShrink: 1 },
  error: { fontSize: 13, color: colors.accentRed },
  retry: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: spacing.sm, minHeight: 44 },
  retryText: { fontSize: 13, fontWeight: "700", color: colors.brandBlue },
  date: { fontSize: 18, fontWeight: "800", color: colors.navy },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
  chip: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.brandBlue,
    backgroundColor: colors.bluePastel,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radii.full,
    overflow: "hidden",
  },
  remarks: { fontSize: 13, color: colors.textSecondary },
  directions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    minHeight: 46,
    borderRadius: radii.md,
    backgroundColor: colors.brandBlue,
    paddingHorizontal: spacing.md,
  },
  directionsDisabled: { backgroundColor: colors.border },
  directionsText: { fontSize: 14, fontWeight: "700", color: "#fff", flexShrink: 1 },
});
