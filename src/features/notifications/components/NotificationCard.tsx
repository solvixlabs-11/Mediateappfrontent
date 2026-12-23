import React, { memo } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Feather, Ionicons } from "@expo/vector-icons";
import { NotificationDto } from "../api/notificationsApi";
import { formatDateIST, parseUtcDate } from "../../../shared/utils/date";
import { colors, radii, shadows, spacing, typography } from "../../../theme";
import { canAct, cardDetailLines, statusBadge } from "../utils";

/** A notification as the server sends it, including its `action` (the approval it is about, if any). */
export type NotificationItemExtended = NotificationDto;

export function getRelativeTime(dateString: string): string {
  try {
    const now = new Date();
    const date = parseUtcDate(dateString);
    if (!date) return "Recently";
    const diffMs = now.getTime() - date.getTime();
    const diffMin = Math.floor(diffMs / (1000 * 60));
    const diffHours = Math.floor(diffMin / 60);
    const diffDays = Math.floor(diffHours / 24);

    if (diffMin < 1) return "Just now";
    if (diffMin < 60) return `${diffMin} min ago`;
    if (diffHours < 24) return `${diffHours} hour${diffHours > 1 ? "s" : ""} ago`;
    if (diffDays === 1) return "Yesterday";
    if (diffDays < 7) return `${diffDays} days ago`;
    return formatDateIST(date);
  } catch {
    return "Recently";
  }
}

export function getNotificationIconMeta(item: NotificationItemExtended) {
  const type = (item.notification_type || "").toUpperCase();
  const text = `${item.title} ${item.body}`.toLowerCase();

  const decided = item.action?.status;
  if (decided === "APPROVED" || (!item.action && text.includes("approved"))) {
    return {
      iconName: "check-circle" as const,
      iconColor: colors.successGreen,
      bgColor: colors.successGreenPastel,
    };
  }
  if (decided === "REJECTED" || (!item.action && text.includes("rejected"))) {
    return {
      iconName: "alert-circle" as const,
      iconColor: colors.accentRed,
      bgColor: colors.accentRedPastel,
    };
  }
  if (type === "TASK" || text.includes("task")) {
    return {
      iconName: "clipboard" as const,
      iconColor: colors.brandBlue,
      bgColor: colors.bluePastel,
    };
  }
  if (type === "LEAVE" || type === "TOUR" || text.includes("leave") || text.includes("tour")) {
    return {
      iconName: "calendar" as const,
      iconColor: colors.purple,
      bgColor: colors.purplePastel,
    };
  }
  return {
    iconName: "bell" as const,
    iconColor: colors.navy,
    bgColor: colors.bluePastel,
  };
}

interface NotificationCardProps {
  item: NotificationItemExtended;
  /** Opens the request (the Tour Plan, the leave...) where the approver reads it all and decides. */
  onPress: (item: NotificationItemExtended) => void;
  /**
   * When the list was last read. Only there so a memoized card re-computes "5 min ago" on every re-read, even when
   * its notification itself did not change.
   */
  refreshedAt?: number;
}

/**
 * Memoized: a card re-renders only when its notification (or the press handler) changes. React Query keeps the
 * item objects of unchanged notifications identical across re-reads, and marking one as read replaces only that one.
 */
export const NotificationCard = memo(function NotificationCard({
  item,
  onPress,
}: NotificationCardProps) {
  const iconMeta = getNotificationIconMeta(item);
  const relativeTime = getRelativeTime(item.created_at);
  const badge = statusBadge(item);
  const actionable = canAct(item);

  return (
    <TouchableOpacity
      style={[styles.notifCard, !item.is_read && styles.notifCardUnread]}
      onPress={() => onPress(item)}
      activeOpacity={0.75}
      accessibilityRole="button"
    >
      <View style={styles.cardMainRow}>
        <View style={[styles.typeIconCircle, { backgroundColor: iconMeta.bgColor }]}>
          <Feather name={iconMeta.iconName as any} size={18} color={iconMeta.iconColor} />
        </View>

        <View style={styles.cardContentCol}>
          <View style={styles.titleRow}>
            <Text style={styles.cardTitle} numberOfLines={2}>
              {item.title}
            </Text>
            <View style={styles.timeWrapper}>
              {!item.is_read ? <View style={styles.unreadDot} /> : null}
              <Text style={styles.timeText}>{relativeTime}</Text>
            </View>
          </View>

          {item.body ? (
            <Text style={styles.cardBody} numberOfLines={3}>
              {item.body}
            </Text>
          ) : null}

          {actionable && item.action ? (
            <View style={styles.detailBox}>
              {item.action.requester_name ? (
                <Text style={styles.detailLine} numberOfLines={1}>
                  <Text style={styles.detailLabel}>From: </Text>
                  {item.action.requester_name}
                </Text>
              ) : null}
              {cardDetailLines(item.action).map((line) => (
                <Text key={line} style={styles.detailLine} numberOfLines={2}>
                  {line}
                </Text>
              ))}
            </View>
          ) : null}

          {badge ? (
            <View style={styles.chipsRow}>
              <View
                style={[
                  styles.statusChip,
                  badge.tone === "approved"
                    ? styles.statusChipApproved
                    : badge.tone === "rejected"
                    ? styles.statusChipRejected
                    : badge.tone === "pending"
                    ? styles.statusChipPending
                    : styles.statusChipNeutral,
                ]}
              >
                <Text
                  style={[
                    styles.statusChipText,
                    badge.tone === "approved"
                      ? styles.statusChipTextApproved
                      : badge.tone === "rejected"
                      ? styles.statusChipTextRejected
                      : badge.tone === "pending"
                      ? styles.statusChipTextPending
                      : styles.statusChipTextNeutral,
                  ]}
                >
                  {badge.text}
                </Text>
              </View>
            </View>
          ) : null}

          {/* Action Row for Pending Approvals */}
          {actionable ? (
            <TouchableOpacity
              style={styles.reviewBtn}
              onPress={() => onPress(item)}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Open and review"
            >
              <Text style={styles.reviewBtnText}>Open & review</Text>
              <Feather name="chevron-right" size={16} color={colors.surface} />
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    </TouchableOpacity>
  );
});

const styles = StyleSheet.create({
  notifCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: colors.borderLight,
    padding: spacing.md + 2,
    marginBottom: spacing.md,
    ...shadows.soft,
  },
  notifCardUnread: {
    borderLeftWidth: 3.5,
    borderLeftColor: colors.brandBlue,
  },
  cardMainRow: {
    flexDirection: "row",
    alignItems: "flex-start",
  },
  typeIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    marginRight: spacing.md,
  },
  cardContentCol: {
    flex: 1,
  },
  titleRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 2,
  },
  cardTitle: {
    ...typography.subheading,
    fontSize: 14,
    fontWeight: "700",
    color: colors.textInk,
    flex: 1,
    marginRight: spacing.sm,
  },
  timeWrapper: {
    flexDirection: "row",
    alignItems: "center",
    paddingTop: 2,
  },
  timeText: {
    ...typography.caption,
    fontSize: 11,
    color: colors.textFaint,
  },
  unreadDot: {
    width: 7,
    height: 7,
    borderRadius: radii.full,
    backgroundColor: colors.accentRed,
    marginRight: 5,
  },
  cardBody: {
    ...typography.body,
    fontSize: 13,
    color: colors.textMuted,
    lineHeight: 18,
    marginTop: 2,
  },
  chipsRow: {
    flexDirection: "row",
    marginTop: spacing.sm,
  },
  statusChip: {
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 3,
    borderRadius: radii.full,
  },
  statusChipApproved: {
    backgroundColor: colors.successGreenPastel,
  },
  statusChipRejected: {
    backgroundColor: colors.accentRedPastel,
  },
  statusChipPending: {
    backgroundColor: colors.orangePastel,
  },
  statusChipNeutral: {
    backgroundColor: colors.bluePastel,
  },
  statusChipText: {
    ...typography.caption,
    fontSize: 10,
    fontWeight: "700",
  },
  statusChipTextApproved: {
    color: colors.successGreen,
  },
  statusChipTextRejected: {
    color: colors.accentRed,
  },
  statusChipTextPending: {
    color: colors.orange,
  },
  statusChipTextNeutral: {
    color: colors.navy,
  },
  detailBox: {
    marginTop: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.inputBackground,
    gap: 2,
  },
  detailLine: {
    ...typography.caption,
    fontSize: 12,
    color: colors.textInk,
  },
  detailLabel: {
    fontWeight: "700",
    color: colors.textMuted,
  },
  reviewBtn: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: spacing.md,
    backgroundColor: colors.navy,
    paddingLeft: spacing.lg,
    paddingRight: spacing.md,
    paddingVertical: 8,
    borderRadius: radii.full,
  },
  reviewBtnText: {
    ...typography.caption,
    fontSize: 13,
    fontWeight: "700",
    color: colors.surface,
  },
});
