import React from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import { formatDateTimeIST } from "../../../shared/utils/date";
import { colors, radii, spacing, typography } from "../../../theme";
import { notificationTypeLabel } from "../utils";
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
            {item.status_chip ? (
              <View style={styles.chip}>
                <Text style={styles.chipText}>{item.status_chip}</Text>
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
  chip: {
    alignSelf: "flex-start",
    marginTop: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
    borderRadius: radii.full,
    backgroundColor: colors.bluePastel,
  },
  chipText: { ...typography.caption, fontSize: 12, fontWeight: "700", color: colors.navy },
  doneBtn: {
    marginTop: spacing.sm,
    backgroundColor: colors.navy,
    borderRadius: radii.lg,
    paddingVertical: 14,
    alignItems: "center",
  },
  doneText: { ...typography.subheading, fontSize: 15, fontWeight: "700", color: colors.surface },
});
