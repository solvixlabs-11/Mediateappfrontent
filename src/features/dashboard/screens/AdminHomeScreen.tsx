import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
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
import { Feather, Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useAuthStore } from "../../auth/store";
import {
  AdminLiveActivityResponse,
  MrLiveActivityItem,
  dashboardApi,
} from "../api/dashboardApi";
import { RootStackParamList } from "../../../navigation/types";
import { ROUTES } from "../../../navigation/routes";
import { colors, radii, spacing, typography } from "../../../shared/theme/tokens";
import { NotificationsModal } from "../../notifications/screens/NotificationsScreen";
import { formatTimeIST } from "../../../shared/utils/date";

type FilterStatus = "ALL" | "VISITING" | "CHECKED_IN" | "IDLE" | "NOT_CHECKED_IN" | "ON_LEAVE";

function formatTimeAgo(minutes?: number | null): string {
  if (minutes === null || minutes === undefined) return "";
  if (minutes <= 0) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins > 0 ? `${hrs}h ${mins}m ago` : `${hrs}h ago`;
}

export function AdminHomeScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const user = useAuthStore((s) => s.user);

  const [data, setData] = useState<AdminLiveActivityResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedFilter, setSelectedFilter] = useState<FilterStatus>("ALL");
  const [isNotifsOpen, setIsNotifsOpen] = useState(false);

  const loadLiveActivity = useCallback(async () => {
    try {
      const res = await dashboardApi.getAdminLiveActivity();
      setData(res);
    } catch (err) {
      console.warn("Failed to load live field activity:", err);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadLiveActivity();
  }, [loadLiveActivity]);

  useFocusEffect(
    useCallback(() => {
      loadLiveActivity();
      const interval = setInterval(() => {
        loadLiveActivity();
      }, 60000);
      return () => clearInterval(interval);
    }, [loadLiveActivity])
  );

  const onRefresh = () => {
    setIsRefreshing(true);
    loadLiveActivity();
  };

  const filteredMrs = useMemo(() => {
    if (!data?.mr_activities) return [];
    return data.mr_activities.filter((item) => {
      if (selectedFilter !== "ALL" && item.status !== selectedFilter) {
        return false;
      }
      if (searchQuery.trim().length > 0) {
        const query = searchQuery.toLowerCase().trim();
        const matchesName = item.mr_name.toLowerCase().includes(query);
        const matchesCode = item.employee_code.toLowerCase().includes(query);
        const matchesTerritory = item.territory_name?.toLowerCase().includes(query);
        if (!matchesName && !matchesCode && !matchesTerritory) {
          return false;
        }
      }
      return true;
    });
  }, [data, selectedFilter, searchQuery]);

  const summary = data?.summary;
  const pending = data?.pending_approvals;
  const roleUpper = (user?.role || "").toUpperCase();
  const isAdmin = roleUpper === "ADMIN" || roleUpper === "ERP ADMIN";

  const getStatusColor = (status: string) => {
    switch (status) {
      case "VISITING":
        return "#10B981";
      case "CHECKED_IN":
        return "#0E8C7F";
      case "IDLE":
        return "#F59E0B";
      case "ON_LEAVE":
        return "#8B5CF6";
      case "NOT_CHECKED_IN":
      default:
        return "#64748B";
    }
  };

  const getStatusLabel = (status: string) => {
    switch (status) {
      case "VISITING":
        return "Visiting";
      case "CHECKED_IN":
        return "Checked In";
      case "IDLE":
        return "Idle (2h+)";
      case "ON_LEAVE":
        return "On Leave";
      case "NOT_CHECKED_IN":
      default:
        return "Not Checked In";
    }
  };

  const handleOpenApprovals = () => {
    try {
      navigation.navigate(ROUTES.ApprovalsInbox as any);
    } catch {
      navigation.navigate("Approvals" as any);
    }
  };

  const kpiCards = [
    {
      label: "MRs in Field",
      value: summary ? `${summary.checked_in_count}/${summary.total_mrs}` : "--",
      badge: `${summary?.attendance_pct ?? 0}% active`,
      accent: "#10B981",
      bg: "#ECFDF5",
      icon: "users" as const,
    },
    {
      label: "Total Calls Today",
      value: String(summary?.total_calls_today ?? 0),
      badge: "Verified visits",
      accent: "#2563EB",
      bg: "#EFF6FF",
      icon: "phone-call" as const,
    },
    {
      label: "Doctors Visited",
      value: String(summary?.doctors_visited ?? 0),
      badge: "Core & Tier-1",
      accent: "#0284C7",
      bg: "#F0F9FF",
      icon: "activity" as const,
    },
    {
      label: "Chemists Visited",
      value: String(summary?.chemists_visited ?? 0),
      badge: "Stock checks",
      accent: "#7C3AED",
      bg: "#F5F3FF",
      icon: "shopping-bag" as const,
    },
    {
      label: "Total POB Booked",
      value: `₹${summary ? summary.total_pob_today.toLocaleString("en-IN") : "0"}`,
      badge: "Order value",
      accent: "#059669",
      bg: "#ECFDF5",
      icon: "trending-up" as const,
    },
    {
      label: "Not Checked In",
      value: String(summary?.not_checked_in_count ?? 0),
      badge: "Pending start",
      accent: "#EF4444",
      bg: "#FEF2F2",
      icon: "alert-circle" as const,
    },
  ];

  const renderHeader = () => (
    <View style={styles.headerWrapper}>
      {/* Unified Navy Hero Header */}
      <View style={styles.navyHero}>
        <View style={styles.heroTopBar}>
          <View style={styles.heroLeft}>
            {navigation.canGoBack() && (
              <TouchableOpacity
                style={styles.heroIconBtn}
                onPress={() => navigation.goBack()}
                activeOpacity={0.75}
                accessibilityLabel="Go back"
              >
                <Feather name="arrow-left" size={18} color="#FFFFFF" />
              </TouchableOpacity>
            )}
            <View>
              <View style={styles.titleBadgeRow}>
                <Text style={styles.heroTitle}>
                  {isAdmin ? "Admin Live Overview" : "Field Command"}
                </Text>
                <View style={styles.rolePill}>
                  <Text style={styles.rolePillText}>{isAdmin ? "ADMIN" : "MANAGER"}</Text>
                </View>
              </View>
              <Text style={styles.heroSubtitle} numberOfLines={1}>
                {user?.fullName || "Administrator"} · Live Operations
              </Text>
            </View>
          </View>

          <View style={styles.heroActions}>
            <TouchableOpacity
              style={styles.heroIconBtn}
              onPress={onRefresh}
              activeOpacity={0.75}
              accessibilityLabel="Refresh"
            >
              <Feather name="refresh-cw" size={17} color="#FFFFFF" />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.heroIconBtn}
              onPress={() => setIsNotifsOpen(true)}
              activeOpacity={0.75}
              accessibilityLabel="Notifications"
            >
              <Feather name="bell" size={17} color="#FFFFFF" />
              {(pending?.total_pending ?? 0) > 0 && (
                <View style={styles.bellBadge}>
                  <Text style={styles.bellBadgeText}>
                    {pending!.total_pending > 99 ? "99+" : pending!.total_pending}
                  </Text>
                </View>
              )}
            </TouchableOpacity>
          </View>
        </View>

        {/* Quick Admin Shortcuts Strip */}
        <View style={styles.quickStrip}>
          {isAdmin && (
            <TouchableOpacity
              style={styles.quickChip}
              onPress={() => navigation.navigate("Users" as any)}
              activeOpacity={0.8}
            >
              <Feather name="users" size={13} color="#A7F3D0" />
              <Text style={styles.quickChipText}>Users</Text>
            </TouchableOpacity>
          )}
          {isAdmin && (
            <TouchableOpacity
              style={styles.quickChip}
              onPress={() => navigation.navigate("Masters" as any)}
              activeOpacity={0.8}
            >
              <Feather name="layers" size={13} color="#A7F3D0" />
              <Text style={styles.quickChipText}>Masters</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={styles.quickChip}
            onPress={() => navigation.navigate(ROUTES.LiveTracking as any)}
            activeOpacity={0.8}
          >
            <Feather name="navigation" size={13} color="#A7F3D0" />
            <Text style={styles.quickChipText}>Live Map</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.quickChip}
            onPress={() => navigation.navigate(ROUTES.ReportsCatalog as any)}
            activeOpacity={0.8}
          >
            <Feather name="bar-chart-2" size={13} color="#A7F3D0" />
            <Text style={styles.quickChipText}>Reports</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.quickChip}
            onPress={() => navigation.navigate("FieldTools" as any)}
            activeOpacity={0.8}
          >
            <Feather name="grid" size={13} color="#A7F3D0" />
            <Text style={styles.quickChipText}>Field Tools</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.quickChip}
            onPress={() => navigation.navigate("Profile" as any)}
            activeOpacity={0.8}
          >
            <Feather name="user" size={13} color="#A7F3D0" />
            <Text style={styles.quickChipText}>Profile</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* 2-Column KPI Grid (Zero Horizontal Clipping) */}
      <View style={styles.sectionContainer}>
        <Text style={styles.sectionLabel}>LIVE FIELD SNAPSHOT</Text>
        <View style={styles.kpiGrid}>
          {kpiCards.map((kpi) => (
            <View key={kpi.label} style={[styles.kpiCard, { borderTopColor: kpi.accent }]}>
              <View style={styles.kpiCardTop}>
                <View style={[styles.kpiIconWrap, { backgroundColor: kpi.bg }]}>
                  <Feather name={kpi.icon} size={15} color={kpi.accent} />
                </View>
                <View style={[styles.kpiBadge, { backgroundColor: kpi.bg }]}>
                  <Text style={[styles.kpiBadgeText, { color: kpi.accent }]} numberOfLines={1}>
                    {kpi.badge}
                  </Text>
                </View>
              </View>
              <Text style={styles.kpiValue}>{kpi.value}</Text>
              <Text style={styles.kpiLabel} numberOfLines={1}>
                {kpi.label}
              </Text>
            </View>
          ))}
        </View>

        {/* Pending Approvals Card */}
        <View style={styles.approvalsCard}>
          <View style={styles.approvalsHeader}>
            <View style={styles.approvalsTitleRow}>
              <View style={styles.approvalsIconWrap}>
                <Ionicons name="shield-checkmark" size={17} color="#0C5D46" />
              </View>
              <Text style={styles.approvalsTitle}>Pending Approvals</Text>
            </View>
            <TouchableOpacity
              style={styles.viewAllBtn}
              onPress={handleOpenApprovals}
              activeOpacity={0.75}
            >
              <Text style={styles.viewAllBtnText}>Inbox ({pending?.total_pending ?? 0})</Text>
              <Feather name="chevron-right" size={14} color="#0C5D46" />
            </TouchableOpacity>
          </View>

          <View style={styles.approvalsPillsRow}>
            <TouchableOpacity
              style={[styles.approvalPill, { backgroundColor: "#EFF6FF" }]}
              onPress={handleOpenApprovals}
              activeOpacity={0.75}
            >
              <Text style={[styles.approvalPillValue, { color: "#2563EB" }]}>
                {pending?.tours_count ?? 0}
              </Text>
              <Text style={styles.approvalPillLabel}>Tours</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.approvalPill, { backgroundColor: "#ECFDF5" }]}
              onPress={handleOpenApprovals}
              activeOpacity={0.75}
            >
              <Text style={[styles.approvalPillValue, { color: "#059669" }]}>
                {pending?.expenses_count ?? 0}
              </Text>
              <Text style={styles.approvalPillLabel}>Expenses</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.approvalPill, { backgroundColor: "#FEF3C7" }]}
              onPress={handleOpenApprovals}
              activeOpacity={0.75}
            >
              <Text style={[styles.approvalPillValue, { color: "#D97706" }]}>
                {pending?.leaves_count ?? 0}
              </Text>
              <Text style={styles.approvalPillLabel}>Leaves</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Live Field Activity Controls */}
        <View style={styles.activityHeader}>
          <View style={styles.activityTitleRow}>
            <Text style={styles.activitySectionTitle}>Live Field Activity</Text>
            <View style={styles.countBadge}>
              <Text style={styles.countBadgeText}>{filteredMrs.length} MRs</Text>
            </View>
          </View>

          <View style={styles.searchBar}>
            <Feather name="search" size={16} color={colors.grey} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search rep name, code, or territory..."
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholderTextColor={colors.grey}
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setSearchQuery("")}>
                <Feather name="x-circle" size={16} color={colors.grey} />
              </TouchableOpacity>
            )}
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterScroll}>
            {(
              [
                { key: "ALL", label: "All MRs" },
                { key: "VISITING", label: "Visiting" },
                { key: "CHECKED_IN", label: "Checked In" },
                { key: "IDLE", label: "Idle" },
                { key: "NOT_CHECKED_IN", label: "Not Checked In" },
                { key: "ON_LEAVE", label: "On Leave" },
              ] as const
            ).map((filter) => {
              const isSelected = selectedFilter === filter.key;
              return (
                <TouchableOpacity
                  key={filter.key}
                  style={[styles.filterChip, isSelected && styles.filterChipActive]}
                  onPress={() => setSelectedFilter(filter.key)}
                >
                  <Text style={[styles.filterChipText, isSelected && styles.filterChipTextActive]}>
                    {filter.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </View>
  );

  const renderMrCard = ({ item }: { item: MrLiveActivityItem }) => {
    const statusColor = getStatusColor(item.status);
    const progressPercent = Math.min(
      100,
      Math.round((item.calls_count / Math.max(1, item.calls_target)) * 100)
    );
    const timeAgoText = formatTimeAgo(item.last_activity_minutes_ago);

    return (
      <View style={styles.mrCard}>
        <View style={styles.mrCardHeader}>
          <View style={[styles.avatarRing, { borderColor: statusColor }]}>
            <View style={styles.avatarInner}>
              <Text style={styles.avatarText}>
                {item.mr_name
                  .split(" ")
                  .map((w) => w[0])
                  .join("")
                  .substring(0, 2)
                  .toUpperCase()}
              </Text>
            </View>
          </View>

          <View style={styles.mrInfoCol}>
            <View style={styles.nameRow}>
              <Text style={styles.mrName} numberOfLines={1}>
                {item.mr_name}
              </Text>
              <View style={[styles.statusChip, { backgroundColor: `${statusColor}1A` }]}>
                <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
                <Text style={[styles.statusChipText, { color: statusColor }]}>
                  {getStatusLabel(item.status)}
                </Text>
              </View>
            </View>

            <View style={styles.subInfoRow}>
              <Text style={styles.employeeCode}>{item.employee_code}</Text>
              <Text style={styles.bulletDot}>·</Text>
              <Text style={styles.territoryName} numberOfLines={1}>
                {item.territory_name || "Assigned Territory"}
              </Text>
              {item.check_in_time && (
                <>
                  <Text style={styles.bulletDot}>·</Text>
                  <Text style={styles.checkInTime}>In {formatTimeIST(item.check_in_time)}</Text>
                </>
              )}
            </View>
          </View>
        </View>

        <View style={styles.progressContainer}>
          <View style={styles.progressLabelRow}>
            <Text style={styles.progressLabel}>Daily Call Progress</Text>
            <Text style={styles.progressValue}>
              {item.calls_count}/{item.calls_target} ({progressPercent}%)
            </Text>
          </View>
          <View style={styles.progressBarTrack}>
            <View
              style={[
                styles.progressBarFill,
                {
                  width: `${progressPercent}%`,
                  backgroundColor: progressPercent >= 100 ? "#10B981" : "#0C5D46",
                },
              ]}
            />
          </View>
        </View>

        <View style={styles.statPillsRow}>
          <View style={styles.statPill}>
            <Feather name="user-plus" size={12} color="#16285A" />
            <Text style={styles.statPillText}>Doctors: {item.doctors_count}</Text>
          </View>
          <View style={styles.statPill}>
            <Feather name="shopping-bag" size={12} color="#7C3AED" />
            <Text style={styles.statPillText}>Chemists: {item.chemists_count}</Text>
          </View>
          <View style={styles.statPill}>
            <Feather name="gift" size={12} color="#059669" />
            <Text style={styles.statPillText}>Samples: {item.samples_count}</Text>
          </View>
        </View>

        <View style={styles.lastActivityRow}>
          <View style={styles.activityTextCol}>
            <Text style={styles.lastActivityText} numberOfLines={1}>
              {item.last_activity_text || "No activity logged yet"}
            </Text>
            {!!timeAgoText && <Text style={styles.timeAgoText}>{timeAgoText}</Text>}
          </View>

          <View style={styles.activityActions}>
            <View
              style={[
                styles.verifiedChip,
                { backgroundColor: item.is_verified ? "#ECFDF5" : "#FEF3C7" },
              ]}
            >
              <Ionicons
                name={item.is_verified ? "checkmark-circle" : "alert-circle"}
                size={12}
                color={item.is_verified ? "#059669" : "#D97706"}
              />
              <Text
                style={[
                  styles.verifiedChipText,
                  { color: item.is_verified ? "#059669" : "#D97706" },
                ]}
              >
                {item.is_verified ? "Verified" : "Unverified"}
              </Text>
            </View>

            {item.latitude && item.longitude && (
              <TouchableOpacity
                style={styles.locationPinBtn}
                onPress={() =>
                  Alert.alert(
                    `${item.mr_name} · Field Location`,
                    `Status: ${getStatusLabel(item.status)}\nCheck-In: ${
                      item.check_in_time ? formatTimeIST(item.check_in_time) : "N/A"
                    }\nLocation: ${item.last_activity_text || "Field Operations"}\nGPS: ${item.latitude?.toFixed(5)}, ${item.longitude?.toFixed(5)}`
                  )
                }
              >
                <Ionicons name="location" size={15} color="#0C5D46" />
              </TouchableOpacity>
            )}
          </View>
        </View>
      </View>
    );
  };

  const renderEmptyState = () => (
    <View style={styles.emptyContainer}>
      <Feather name="users" size={40} color={colors.grey} />
      <Text style={styles.emptyTitle}>No field representatives match</Text>
      <Text style={styles.emptySubtitle}>
        Try changing the active status filter or search query above.
      </Text>
    </View>
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <StatusBar style="light" />
      <View style={styles.bodyContainer}>

      {isLoading && !isRefreshing ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#0C5D46" />
          <Text style={styles.loadingText}>Loading live field activity...</Text>
        </View>
      ) : (
        <FlatList
          data={filteredMrs}
          keyExtractor={(item) => String(item.user_id)}
          renderItem={renderMrCard}
          ListHeaderComponent={renderHeader}
          ListEmptyComponent={renderEmptyState}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={onRefresh}
              colors={["#0C5D46"]}
              tintColor="#0C5D46"
            />
          }
        />
      )}

      <NotificationsModal
        visible={isNotifsOpen}
        onClose={() => setIsNotifsOpen(false)}
        roleMode="ADMIN"
      />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#0F172A",
  },
  bodyContainer: {
    flex: 1,
    backgroundColor: "#F3F7FA",
  },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  loadingText: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: spacing.sm,
  },
  listContent: {
    paddingBottom: 32,
  },
  headerWrapper: {
    marginBottom: spacing.sm,
  },
  navyHero: {
    backgroundColor: "#0F172A",
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.lg,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
  },
  heroTopBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  heroLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flex: 1,
  },
  heroIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: "rgba(255, 255, 255, 0.12)",
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  titleBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  heroTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: "#FFFFFF",
  },
  rolePill: {
    backgroundColor: "rgba(16, 185, 129, 0.22)",
    borderWidth: 1,
    borderColor: "rgba(52, 211, 153, 0.45)",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  rolePillText: {
    fontSize: 9,
    fontWeight: "800",
    color: "#6EE7B7",
    letterSpacing: 0.6,
  },
  heroSubtitle: {
    fontSize: 12,
    color: "#94A3B8",
    marginTop: 2,
  },
  heroActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  bellBadge: {
    position: "absolute",
    top: -4,
    right: -4,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: "#EF4444",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  bellBadgeText: {
    fontSize: 9,
    fontWeight: "800",
    color: "#FFFFFF",
  },
  quickStrip: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: spacing.md,
  },
  quickChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(16, 185, 129, 0.15)",
    borderWidth: 1,
    borderColor: "rgba(52, 211, 153, 0.3)",
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: radii.full,
  },
  quickChipText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#ECFDF5",
  },
  sectionContainer: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: "800",
    color: "#64748B",
    letterSpacing: 0.8,
    marginBottom: spacing.sm,
  },
  kpiGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: spacing.md,
  },
  kpiCard: {
    width: "48.5%",
    backgroundColor: "#FFFFFF",
    borderRadius: radii.lg,
    padding: 13,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderTopWidth: 3,
    shadowColor: "#0F172A",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  kpiCardTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
    gap: 6,
  },
  kpiIconWrap: {
    width: 30,
    height: 30,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  kpiBadge: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    maxWidth: "66%",
  },
  kpiBadgeText: {
    fontSize: 10,
    fontWeight: "700",
  },
  kpiValue: {
    fontSize: 21,
    fontWeight: "800",
    color: "#0F172A",
    marginBottom: 2,
  },
  kpiLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: "#64748B",
  },
  approvalsCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: radii.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    marginBottom: spacing.lg,
  },
  approvalsHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.sm,
  },
  approvalsTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  approvalsIconWrap: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: "#ECFDF5",
    alignItems: "center",
    justifyContent: "center",
  },
  approvalsTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: "#0F172A",
  },
  viewAllBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: "#ECFDF5",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.full,
  },
  viewAllBtnText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#0C5D46",
  },
  approvalsPillsRow: {
    flexDirection: "row",
    gap: 8,
  },
  approvalPill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    borderRadius: radii.md,
  },
  approvalPillValue: {
    fontSize: 15,
    fontWeight: "800",
  },
  approvalPillLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: "#475569",
  },
  activityHeader: {
    marginBottom: spacing.xs,
  },
  activityTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.sm,
  },
  activitySectionTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: "#0F172A",
  },
  countBadge: {
    backgroundColor: "#E2E8F0",
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: radii.full,
  },
  countBadgeText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#334155",
  },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: "#CBD5E1",
    paddingHorizontal: 12,
    height: 42,
    gap: 8,
    marginBottom: spacing.sm,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: "#0F172A",
  },
  filterScroll: {
    marginBottom: spacing.xs,
  },
  filterChip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: radii.full,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#CBD5E1",
    marginRight: 8,
  },
  filterChipActive: {
    backgroundColor: "#0F172A",
    borderColor: "#0F172A",
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#475569",
  },
  filterChipTextActive: {
    color: "#FFFFFF",
  },
  mrCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: radii.lg,
    padding: spacing.md,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    shadowColor: "#0F172A",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  mrCardHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 12,
  },
  avatarRing: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2,
    padding: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarInner: {
    width: "100%",
    height: "100%",
    borderRadius: 18,
    backgroundColor: "#EEF2FF",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    fontSize: 14,
    fontWeight: "800",
    color: "#16285A",
  },
  mrInfoCol: {
    flex: 1,
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginBottom: 3,
  },
  mrName: {
    fontSize: 15,
    fontWeight: "700",
    color: "#0F172A",
    flex: 1,
  },
  statusChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.full,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusChipText: {
    fontSize: 11,
    fontWeight: "700",
  },
  subInfoRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 4,
  },
  employeeCode: {
    fontSize: 12,
    fontWeight: "700",
    color: "#334155",
  },
  bulletDot: {
    fontSize: 12,
    color: "#94A3B8",
  },
  territoryName: {
    fontSize: 12,
    color: "#64748B",
    maxWidth: 145,
  },
  checkInTime: {
    fontSize: 12,
    fontWeight: "600",
    color: "#0C5D46",
  },
  progressContainer: {
    marginBottom: 10,
  },
  progressLabelRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 5,
  },
  progressLabel: {
    fontSize: 12,
    color: "#64748B",
    fontWeight: "500",
  },
  progressValue: {
    fontSize: 12,
    fontWeight: "700",
    color: "#0F172A",
  },
  progressBarTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: "#E2E8F0",
    overflow: "hidden",
  },
  progressBarFill: {
    height: "100%",
    borderRadius: 3,
  },
  statPillsRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 10,
  },
  statPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: radii.sm,
  },
  statPillText: {
    fontSize: 11,
    fontWeight: "600",
    color: "#334155",
  },
  lastActivityRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderTopWidth: 1,
    borderTopColor: "#F1F5F9",
    paddingTop: 9,
    gap: 8,
  },
  activityTextCol: {
    flex: 1,
  },
  lastActivityText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#334155",
  },
  timeAgoText: {
    fontSize: 11,
    color: "#94A3B8",
    marginTop: 1,
  },
  activityActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  verifiedChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  verifiedChipText: {
    fontSize: 11,
    fontWeight: "700",
  },
  locationPinBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "#ECFDF5",
    alignItems: "center",
    justifyContent: "center",
  },
  emptyContainer: {
    alignItems: "center",
    paddingVertical: 48,
    paddingHorizontal: spacing.xl,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: "#334155",
    marginTop: 12,
  },
  emptySubtitle: {
    fontSize: 13,
    color: "#64748B",
    textAlign: "center",
    marginTop: 4,
  },
});
