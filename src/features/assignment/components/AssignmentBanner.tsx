import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, radii, spacing } from "../../../shared/theme/tokens";
import type { AssignmentStatusDto } from "../api/assignmentApi";
import { assignmentMessage, isAssignmentPending } from "../utils/assignment";

interface Props {
  status: AssignmentStatusDto | null;
}

/** Pending banner while unassigned; otherwise a compact "your manager / territory" line. */
export const AssignmentBanner: React.FC<Props> = ({ status }) => {
  if (!status || status.status === "NOT_REQUIRED") return null;

  if (isAssignmentPending(status)) {
    return (
      <View style={[styles.box, styles.pending]} accessibilityRole="alert" testID="assignment-pending">
        <Ionicons name="alert-circle" size={20} color="#B45309" />
        <Text style={styles.pendingText}>{assignmentMessage(status)}</Text>
      </View>
    );
  }

  return (
    <View style={[styles.box, styles.ok]} testID="assignment-active">
      <Ionicons name="location" size={18} color={colors.primary} />
      <View style={{ flex: 1 }}>
        <Text style={styles.okTitle}>
          {status.territory ? `${status.territory.name} (${status.territory.code})` : "Territory assigned"}
        </Text>
        {status.manager ? <Text style={styles.okSub}>Manager: {status.manager.name}</Text> : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  box: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  pending: { backgroundColor: "#FEF3C7", borderColor: "#FDE68A" },
  pendingText: { flex: 1, color: "#92400E", fontSize: 13, fontWeight: "600" },
  ok: { backgroundColor: "#ECFDF5", borderColor: "#A7F3D0" },
  okTitle: { color: "#065F46", fontSize: 13, fontWeight: "700" },
  okSub: { color: "#047857", fontSize: 12, marginTop: 2 },
});
