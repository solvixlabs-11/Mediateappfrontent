import React from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import { formatDateTimeIST } from "../../../shared/utils/date";
import { colors, radii, spacing, typography } from "../../../theme";
import { notificationTypeLabel, statusBadge } from "../utils";
import { getNotificationIconMeta, type NotificationItemExtended } from "./NotificationCard";

interface NotificationDetailModalProps {
  item: NotificationItemExtended | null;
  onClose: () => void;
}

/**
 * Full-message view opened when a notification is tapped, so long titles and messages are never cut off.
 * Works for every role; the text is scrollable and can be long-pressed to copy.
 */
export function NotificationDetailModal({ item, onClose }: NotificationDetailModalProps) {
  if (!item) return null;
  const meta = getNotificationIconMeta(item);
  const badge = statusBadge(item);
  const action = item.action;

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.overlay}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close notification" />
        <SafeAreaView edges={["bottom"]} style={styles.sheet}>
          <View style={styles.handle} />

          <View style={styles.headerRow}>
            <View style={[styles.iconCircle, { backgroundColor: meta.bgColor }]}>
              <Feather name={meta.iconName as never} size={20} color={meta.iconColor} />
            </View>
            <View style={styles.headerText}>
              <Text style={styles.typeLabel}>{notificationTypeLabel(item.notification_type)}</Text>
              <Text style={styles.timeLabel}>{formatDateTimeIST(item.created_at)}</Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeBtn}
              accessibilityRole="button"
              accessibilityLabel="Close"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Feather name="x" size={20} color={colors.textInk} />
            </TouchableOpacity>
          </View>

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator
          >
            <Text style={styles.title} selectable>
              {item.title}
            </Text>
            {item.body ? (
              <Text style={styles.body} selectable>
                {item.body}
              </Text>
            ) : (
              <Text style={styles.noBody}>No additional details.</Text>
            )}
            {action ? (
              <View style={styles.detailBox}>
                <Text style={styles.detailHeading}>{action.label}</Text>
                {action.requester_name ? (
                  <View style={styles.detailRow}>
                    <Text style={styles.detailLabel}>Requested by</Text>
                    <Text style={styles.detailValue} selectable>{action.requester_name}</Text>
                  </View>
                ) : null}
                {(action.fields ?? []).map((f) => (
                  <View key={f.label} style={styles.detailRow}>
                    <Text style={styles.detailLabel}>{f.label}</Text>
                    <Text style={styles.detailValue} selectable>{f.value}</Text>
                  </View>
                ))}
                {badge ? (
                  <View style={styles.detailRow}>
                    <Text style={styles.detailLabel}>Status</Text>
                    <View
                      style={[
                        styles.chip,
                        badge.tone === "approved" && styles.chipApproved,
                        badge.tone === "rejected" && styles.chipRejected,
                        badge.tone === "pending" && styles.chipPending,
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          badge.tone === "approved" && styles.chipTextApproved,
                          badge.tone === "rejected" && styles.chipTextRejected,
                          badge.tone === "pending" && styles.chipTextPending,
                        ]}
                      >
                        {badge.text}
                      </Text>
                    </View>
                  </View>
                ) : null}
              </View>
            ) : null}
          </ScrollView>

          <TouchableOpacity style={styles.doneBtn} onPress={onClose} activeOpacity={0.85} accessibilityRole="button">
            <Text style={styles.doneText}>Done</Text>
          </TouchableOpacity>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: "flex-end" },
  backdrop: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(15,21,56,0.55)" },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
    maxHeight: "85%",
  },
  handle: {
    alignSelf: "center",
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.border,
    marginBottom: spacing.md,
  },
  headerRow: { flexDirection: "row", alignItems: "center", marginBottom: spacing.md },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    marginRight: spacing.md,
  },
  headerText: { flex: 1 },
  typeLabel: { ...typography.caption, fontSize: 12, fontWeight: "700", color: colors.textMuted },
  timeLabel: { ...typography.caption, fontSize: 12, color: colors.textFaint, marginTop: 2 },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: radii.md,
    backgroundColor: colors.inputBackground,
    alignItems: "center",
    justifyContent: "center",
  },
  scroll: { flexGrow: 0 },
  scrollContent: { paddingBottom: spacing.md },
  title: { ...typography.heading, fontSize: 20, lineHeight: 27, fontWeight: "800", color: colors.textInk },
  body: { ...typography.body, fontSize: 16, lineHeight: 24, color: colors.textInk, marginTop: spacing.md },
  noBody: { ...typography.body, fontSize: 14, color: colors.textFaint, marginTop: spacing.md },
  detailBox: {
    marginTop: spacing.lg,
    padding: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: colors.inputBackground,
    gap: spacing.sm,
  },
  detailHeading: { ...typography.caption, fontSize: 12, fontWeight: "800", color: colors.textMuted, textTransform: "uppercase" },
  detailRow: { flexDirection: "row", alignItems: "flex-start", gap: spacing.md },
  detailLabel: { ...typography.caption, fontSize: 13, color: colors.textMuted, width: 104 },
  detailValue: { ...typography.body, fontSize: 14, fontWeight: "600", color: colors.textInk, flex: 1 },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: 3,
    borderRadius: radii.full,
    backgroundColor: colors.bluePastel,
  },
  chipApproved: { backgroundColor: colors.successGreenPastel },
  chipRejected: { backgroundColor: colors.accentRedPastel },
  chipPending: { backgroundColor: colors.orangePastel },
  chipText: { ...typography.caption, fontSize: 12, fontWeight: "700", color: colors.navy },
  chipTextApproved: { color: colors.successGreen },
  chipTextRejected: { color: colors.accentRed },
  chipTextPending: { color: colors.orange },
  doneBtn: {
    marginTop: spacing.sm,
    backgroundColor: colors.navy,
    borderRadius: radii.lg,
    paddingVertical: 14,
    alignItems: "center",
  },
  doneText: { ...typography.subheading, fontSize: 15, fontWeight: "700", color: colors.surface },
});
