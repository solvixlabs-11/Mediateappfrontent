import React, { useCallback, useMemo, useState } from "react";
import {
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import { Feather, Ionicons } from "@expo/vector-icons";
import { notificationsApi } from "../api/notificationsApi";
import { NOTIFICATIONS_LIST_KEY, NOTIFICATION_SUMMARY_KEY, applyAllRead } from "../realtime/liveNotifications";
import { belongsToTab, notificationTarget, type NotificationTab } from "../utils";
import {
  NotificationCard,
  NotificationItemExtended,
} from "../components/NotificationCard";
import { NotificationDetailModal } from "../components/NotificationDetailModal";
import { colors, radii, shadows, spacing, typography } from "../../../theme";
import { Chip } from "../../../shared/components/Chip";
import { ScreenSkeleton } from "../../../shared/components/Skeleton";
import { AppAlert } from "../../../shared/components/alert";
import { useQuery } from "@tanstack/react-query";
import { queryClient, screenQuery } from "../../../shared/query/queryClient";

export interface NotificationsScreenProps {
  visible?: boolean;
  onClose?: () => void;
  roleMode?: "MR" | "ADMIN" | "MANAGER";
}

type MainTabType = "Approval" | "SMS";
type StatusChipType = NotificationTab;

export const NotificationsScreen: React.FC<NotificationsScreenProps> = ({
  visible,
  onClose,
}) => {
  const navigation = useNavigation<any>();

  // Tabs & Filters
  const [activeTab, setActiveTab] = useState<MainTabType>("Approval");
  const [activeStatusChip, setActiveStatusChip] = useState<StatusChipType>("Received");
  const [searchQuery, setSearchQuery] = useState<string>("");

  // Notifications: cached, so opening the sheet again shows the last list at once while it is re-read (every
  // opening still asks the server, as before; nothing is downloaded while the sheet is closed).
  const isOpen = visible === undefined || visible;
  const listQuery = useQuery({
    queryKey: NOTIFICATIONS_LIST_KEY,
    queryFn: async (): Promise<NotificationItemExtended[]> => {
      try {
        return (await notificationsApi.list({ limit: 50 })) || [];
      } catch (err) {
        console.warn("Failed to load notifications:", err);
        throw err;
      }
    },
    retry: false,
    staleTime: 0,
    enabled: isOpen,
  });
  // As before: a failed read shows the error state (not an older list); a new attempt shows the skeleton.
  const hasError = listQuery.isError && !listQuery.isFetching;
  const isLoading = listQuery.isPending || (listQuery.isError && listQuery.isFetching);
  const notifications = useMemo(() => (hasError ? [] : listQuery.data ?? []), [hasError, listQuery.data]);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  // The list holds the latest 50 only; the shared unread count also covers older ones.
  const summaryQuery = useQuery({
    queryKey: NOTIFICATION_SUMMARY_KEY,
    queryFn: () => notificationsApi.getSummary(),
    ...screenQuery,
    enabled: isOpen,
  });
  const hasUnread = (summaryQuery.data?.unread_count ?? 0) > 0 || notifications.some((n) => !n.is_read);
  const [isMarkingAll, setIsMarkingAll] = useState<boolean>(false);

  const handleMarkAllRead = async () => {
    setIsMarkingAll(true);
    try {
      await notificationsApi.markAllRead();
      applyAllRead();
    } catch {
      AppAlert.alert("Could not mark as read", "Please check your connection and try again.");
    } finally {
      setIsMarkingAll(false);
    }
  };

  // Full-message detail sheet
  const [detailItem, setDetailItem] = useState<NotificationItemExtended | null>(null);

  const handleRefresh = () => {
    setIsRefreshing(true);
    listQuery.refetch().finally(() => setIsRefreshing(false));
  };

  // Stable, so the memoized cards are not re-rendered on every keystroke in the search box.
  const handleItemPress = useCallback((item: NotificationItemExtended) => {
    // Opening it counts as read (in the background; a failure here is harmless)
    if (!item.is_read) {
      notificationsApi.markRead(item.id).catch(() => {});
      queryClient.setQueryData<NotificationItemExtended[]>(NOTIFICATIONS_LIST_KEY, (prev) =>
        prev?.map((n) => (n.id === item.id ? { ...n, is_read: true } : n))
      );
    }
    // A request waiting on the approver opens its own screen (the full plan / leave / area change) where they decide
    const target = notificationTarget(item);
    if (target) {
      onClose?.();
      navigation.navigate(target.route as never, target.params as never);
      return;
    }
    // Everything else: the complete message first, so long titles are never cut off
    setDetailItem(item);
  }, [navigation, onClose]);

  // Filtered Notifications based on Tab, Status, and Search Query
  const filteredNotifications = useMemo(() => {
    return notifications.filter((item) => {
      const type = (item.notification_type || "").toUpperCase();
      const text = `${item.title} ${item.body}`.toLowerCase();

      // Tab filtering
      if (activeTab === "Approval") {
        if (!type.includes("APPROVAL") && !text.includes("approval") && !text.includes("request") && !text.includes("leave")) {
          // Allow general notifications unless they are SMS
          if (type.includes("SMS")) return false;
        }
      } else if (activeTab === "SMS") {
        if (!type.includes("SMS") && !text.includes("sms") && !text.includes("message")) {
          return false;
        }
      }

      // Received / Applied / Resolved (decided requests leave Received and move to Resolved)
      if (!belongsToTab(item, activeStatusChip)) return false;

      // Search Query
      if (searchQuery.trim()) {
        const query = searchQuery.trim().toLowerCase();
        if (!text.includes(query)) return false;
      }

      return true;
    });
  }, [notifications, activeTab, activeStatusChip, searchQuery]);

  const mainTabs: MainTabType[] = ["Approval", "SMS"];
  const statusChips: StatusChipType[] = ["Received", "Applied", "Resolved"];

  const content = (
    <View style={styles.container}>
      <StatusBar style="light" />

      {/* Navy Rounded Header */}
      <View style={styles.navyHeader}>
        <SafeAreaView edges={["top"]} style={styles.headerSafe}>
          <View style={styles.headerTopRow}>
            {onClose ? (
              <TouchableOpacity
                style={styles.backButton}
                onPress={onClose}
                activeOpacity={0.7}
                accessibilityLabel="Go back"
              >
                <Feather name="chevron-left" size={24} color={colors.surface} />
              </TouchableOpacity>
            ) : (
              <View style={styles.backPlaceholder} />
            )}

            <Text style={styles.headerTitle}>Notifications</Text>
            <View style={styles.backPlaceholder} />
          </View>

          {/* Top Tabs: Approval / SMS */}
          <View style={styles.tabsRow}>
            {mainTabs.map((tab) => {
              const isActive = activeTab === tab;
              return (
                <TouchableOpacity
                  key={tab}
                  style={styles.tabItem}
                  onPress={() => setActiveTab(tab)}
                  activeOpacity={0.75}
                >
                  <Text style={[styles.tabLabel, isActive && styles.tabLabelActive]}>
                    {tab}
                  </Text>
                  {isActive ? <View style={styles.tabUnderline} /> : null}
                </TouchableOpacity>
              );
            })}
          </View>
        </SafeAreaView>
      </View>

      {/* Body Content */}
      <View style={styles.body}>
        {/* Status Filter Chips Row */}
        <View style={styles.chipsRow}>
          {statusChips.map((chip) => {
            const isSelected = activeStatusChip === chip;
            return (
              <TouchableOpacity
                key={chip}
                style={[styles.statusChip, isSelected && styles.statusChipSelected]}
                onPress={() => setActiveStatusChip(chip)}
                activeOpacity={0.75}
              >
                <Text
                  style={[
                    styles.statusChipText,
                    isSelected && styles.statusChipTextSelected,
                  ]}
                >
                  {chip}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Search Field */}
        <View style={styles.searchBox}>
          <Feather name="search" size={18} color={colors.textFaint} style={styles.searchIcon} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search"
            placeholderTextColor={colors.textFaint}
            value={searchQuery}
            onChangeText={setSearchQuery}
            autoCapitalize="none"
          />
          {searchQuery ? (
            <TouchableOpacity onPress={() => setSearchQuery("")} activeOpacity={0.7}>
              <Feather name="x" size={16} color={colors.textFaint} />
            </TouchableOpacity>
          ) : null}
        </View>

        {hasUnread && !isLoading && !hasError ? (
          <TouchableOpacity
            style={[styles.markAllButton, isMarkingAll && styles.markAllButtonBusy]}
            onPress={() => void handleMarkAllRead()}
            disabled={isMarkingAll}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Mark all notifications as read"
          >
            <Ionicons name="checkmark-done" size={18} color={colors.navy} />
            <Text style={styles.markAllText}>Mark all as read</Text>
          </TouchableOpacity>
        ) : null}

        {/* Scrollable Notifications List or Empty State */}
        <ScrollView
          style={styles.listScrollView}
          contentContainerStyle={styles.listScrollContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={handleRefresh}
              colors={[colors.navy]}
              tintColor={colors.navy}
            />
          }
        >
          {isLoading ? (
            <ScreenSkeleton variant="list" rows={6} inset label="Loading notifications" />
          ) : hasError ? (
            <View style={styles.emptyContainer}>
              <View style={styles.emptyIconCircle}>
                <Feather name="alert-circle" size={32} color={colors.accentRed} />
              </View>
              <Text style={styles.emptyTitle}>Unable to load</Text>
              <Text style={styles.emptySubtitle}>
                Please check your network connection and try again.
              </Text>
            </View>
          ) : filteredNotifications.length === 0 ? (
            /* Empty State Matching Screenshot 8 exactly */
            <View style={styles.emptyContainer}>
              <View style={styles.emptyIconCircle}>
                <Feather name="bell" size={34} color={colors.navy} />
              </View>
              <Text style={styles.emptyTitle}>You are all caught up</Text>
              <Text style={styles.emptySubtitle}>
                No approvals waiting for you right now.
              </Text>
            </View>
          ) : (
            filteredNotifications.map((item) => (
              <NotificationCard
                key={item.id}
                item={item}
                onPress={handleItemPress}
                refreshedAt={listQuery.dataUpdatedAt}
              />
            ))
          )}
        </ScrollView>
      </View>

      {/* Full message */}
      <NotificationDetailModal item={detailItem} onClose={() => setDetailItem(null)} />
    </View>
  );

  if (visible !== undefined) {
    return (
      <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
        {content}
      </Modal>
    );
  }

  return content;
};

export const NotificationsModal = NotificationsScreen;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  navyHeader: {
    backgroundColor: colors.navy,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.sm,
  },
  headerSafe: {
    paddingTop: spacing.xs,
  },
  headerTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    height: 52,
  },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: radii.md,
    backgroundColor: colors.translucentWhite,
    alignItems: "center",
    justifyContent: "center",
  },
  backPlaceholder: {
    width: 44,
  },
  headerTitle: {
    ...typography.heading,
    fontSize: 22,
    fontWeight: "800",
    color: colors.surface,
  },
  tabsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: spacing.md,
    paddingHorizontal: spacing.sm,
  },
  tabItem: {
    paddingVertical: spacing.sm,
    position: "relative",
    alignItems: "center",
  },
  tabLabel: {
    ...typography.subheading,
    fontSize: 15,
    fontWeight: "600",
    color: "rgba(255, 255, 255, 0.7)",
  },
  tabLabelActive: {
    color: colors.surface,
    fontWeight: "800",
  },
  tabUnderline: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    height: 3,
    backgroundColor: colors.surface,
    borderRadius: radii.full,
  },
  body: {
    flex: 1,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.lg,
  },
  chipsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  statusChip: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.borderLight,
  },
  statusChipSelected: {
    backgroundColor: colors.navy,
    borderColor: colors.navy,
  },
  statusChipText: {
    ...typography.caption,
    fontSize: 13,
    fontWeight: "600",
    color: colors.textMuted,
  },
  statusChipTextSelected: {
    color: colors.surface,
    fontWeight: "700",
  },
  searchBox: {
    height: 48,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.lg,
    borderWidth: 1,
    borderColor: colors.borderLight,
    ...shadows.soft,
  },
  searchIcon: {
    marginRight: spacing.sm,
  },
  searchInput: {
    flex: 1,
    height: "100%",
    ...typography.bodyMedium,
    color: colors.textInk,
  },
  markAllButton: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-end",
    gap: 6,
    minHeight: 44,
    paddingHorizontal: spacing.sm,
    marginTop: -spacing.sm,
    marginBottom: spacing.xs,
  },
  markAllButtonBusy: {
    opacity: 0.5,
  },
  markAllText: {
    ...typography.caption,
    fontSize: 13,
    fontWeight: "700",
    color: colors.navy,
  },
  listScrollView: {
    flex: 1,
  },
  listScrollContent: {
    paddingBottom: spacing.xxxl,
    flexGrow: 1,
  },
  loadingBox: {
    paddingVertical: spacing.xxxl,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: spacing.xxxl * 1.5,
    paddingHorizontal: spacing.xl,
  },
  emptyIconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: colors.bluePastel,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.xl,
  },
  emptyTitle: {
    ...typography.heading,
    fontSize: 20,
    lineHeight: 26,
    fontWeight: "800",
    color: colors.textInk,
    textAlign: "center",
    marginBottom: 6,
  },
  emptySubtitle: {
    ...typography.body,
    fontSize: 14,
    color: colors.textMuted,
    textAlign: "center",
  },
});
