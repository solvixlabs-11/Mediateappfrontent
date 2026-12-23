import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  FlatList,
  Linking,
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
  dashboardApi,
  AdminLiveActivityResponse,
  MrLiveActivityItem,
} from "../api/dashboardApi";
import { RootStackParamList } from "../../../navigation/types";
import { ROUTES } from "../../../navigation/routes";
import { colors, radii, shadows, spacing, typography } from "../../../theme";
import { HomeSectionHeader, ToolsGrid } from "../components/HomeCards";
import { homeTile, homeTileTarget, toHomeRole, type HomeTileKey } from "../utils/homeLayout";
import { NotificationsModal } from "../../notifications/screens/NotificationsScreen";
import { formatTimeIST } from "../../../shared/utils/date";
import { getApiErrorMessage } from "../../../shared/utils/apiError";
import {
  STATUS_LABEL,
  STATUS_ORDER,
  buildMapsUrl,
  callProgress,
  countByStatus,
  filterEmployees,
  formatTimeAgo,
  getInitials,
  normalizeStatus,
  type LiveFilter,
  type LiveStatus,
} from "../utils/liveOverview";
import { ScreenSkeleton } from "../../../shared/components/Skeleton";
import { AppAlert } from "../../../shared/components/alert";

const STATUS_COLOR: Record<LiveStatus, { fg: string; bg: string }> = {
  VISITING: { fg: colors.successGreen, bg: colors.successGreenPastel },
  CHECKED_IN: { fg: colors.teal, bg: colors.tealPastel },
  IDLE: { fg: colors.orange, bg: colors.orangePastel },
  NOT_CHECKED_IN: { fg: colors.textMuted, bg: colors.inputBackground },
  ON_LEAVE: { fg: colors.purple, bg: colors.purplePastel },
};

const REFRESH_MS = 60000;

export function AdminHomeScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const user = useAuthStore((s) => s.user);
  const roleUpper = (user?.role || "").toUpperCase();
  const isAdmin = roleUpper === "ADMIN" || roleUpper === "ERP ADMIN";

  const [data, setData] = useState<AdminLiveActivityResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedFilter, setSelectedFilter] = useState<LiveFilter>("ALL");
  const [isNotifsOpen, setIsNotifsOpen] = useState(false);

  const loadLiveActivity = useCallback(async () => {
    try {
      const res = await dashboardApi.getAdminLiveActivity();
      setData(res);
      setError(null);
      setUpdatedAt(new Date());
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not load live field activity."));
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadLiveActivity();
  }, [loadLiveActivity]);

  useFocusEffect(
    useCallback(() => {
      void loadLiveActivity();
      const interval = setInterval(() => void loadLiveActivity(), REFRESH_MS);
      return () => clearInterval(interval);
    }, [loadLiveActivity]),
  );

  const onRefresh = () => {
    setIsRefreshing(true);
    void loadLiveActivity();
  };

  const employees = data?.mr_activities ?? [];
  const counts = useMemo(() => countByStatus(employees), [employees]);
  const filtered = useMemo(
    () => filterEmployees(employees, selectedFilter, searchQuery),
    [employees, selectedFilter, searchQuery],
  );

  const summary = data?.summary;
  const pending = data?.pending_approvals;
  // Expenses are no longer part of the product: only tours and leaves count here.
  const pendingTotal = (pending?.tours_count ?? 0) + (pending?.leaves_count ?? 0);

  const openApprovals = () => navigation.navigate(ROUTES.ApprovalsInbox as any);

  const openLocation = async (item: MrLiveActivityItem) => {
    const url = buildMapsUrl(item.latitude, item.longitude);
    if (!url) return;
    try {
      await Linking.openURL(url);
    } catch {
      AppAlert.alert("Cannot open maps", "No maps application is available on this device.");
    }
  };

  // Quick links (same tiles and destinations as on Home). Approvals has its own card below.
  const homeRole = toHomeRole(user?.role);
  const quickLinks = (isAdmin
    ? (["live_tracker", "reports", "users", "masters"] as HomeTileKey[])
    : (["live_tracker", "reports"] as HomeTileKey[])
  ).map((k) => homeTile(k, homeRole));
  const openQuickLink = (key: HomeTileKey) => {
    const target = homeTileTarget(key, homeRole);
    if (target.kind === "navigate") navigation.navigate(target.route as any, target.params as any);
  };

  const checkedIn = summary?.checked_in_count ?? 0;
  const totalMrs = summary?.total_mrs ?? 0;
  const attendancePct = Math.round(summary?.attendance_pct ?? 0);
  const stats = [
    { label: "Calls today", value: summary?.total_calls_today ?? 0, color: colors.navy },
    { label: "Doctors", value: summary?.doctors_visited ?? 0, color: colors.teal },
    { label: "Chemists", value: summary?.chemists_visited ?? 0, color: colors.purple },
  ];

  const filterChips: { key: LiveFilter; label: string }[] = [
    { key: "ALL", label: "All" },
    ...STATUS_ORDER.map((s) => ({ key: s as LiveFilter, label: STATUS_LABEL[s] })),
  ];

  const renderHeader = () => (
    <View style={styles.headerWrap}>
      {/* In the field today */}
      <View style={styles.heroCard}>
        <View style={styles.heroWatermark} pointerEvents="none">
          <Feather name="activity" size={140} color="rgba(255, 255, 255, 0.07)" />
        </View>
        <Text style={styles.heroLabel}>TODAY · FIELD FORCE</Text>
        <View style={styles.heroRow}>
          <View style={{ flex: 1 }}>
            <View style={styles.heroCountRow}>
              <Text style={styles.heroCount}>{summary ? checkedIn : "—"}</Text>
              <Text style={styles.heroCountOf}>{summary ? ` / ${totalMrs} in the field` : " in the field"}</Text>
            </View>
            <View style={styles.heroTrack}>
              <View style={[styles.heroFill, { width: `${Math.min(100, Math.max(4, attendancePct))}%` }]} />
            </View>
          </View>
          <View style={styles.heroRing} accessibilityLabel={`${attendancePct} percent attendance`}>
            <Text style={styles.heroRingValue}>{attendancePct}%</Text>
          </View>
        </View>
        <View style={styles.heroChips}>
          <View style={styles.heroChip}>
            <View style={[styles.heroChipDot, { backgroundColor: "#FCA5A5" }]} />
            <Text style={styles.heroChipText}>{summary?.not_checked_in_count ?? 0} not checked in</Text>
          </View>
          <View style={styles.heroChip}>
            <View style={[styles.heroChipDot, { backgroundColor: "#86EFAC" }]} />
            <Text style={styles.heroChipText}>{counts.VISITING} visiting</Text>
          </View>
          {counts.ON_LEAVE > 0 && (
            <View style={styles.heroChip}>
              <View style={[styles.heroChipDot, { backgroundColor: "#C4B5FD" }]} />
              <Text style={styles.heroChipText}>{counts.ON_LEAVE} on leave</Text>
            </View>
          )}
        </View>
      </View>

      {!!error && (
        <View style={styles.errorBanner} accessibilityRole="alert">
          <Feather name="wifi-off" size={16} color={colors.accentRed} />
          <Text style={styles.errorText} numberOfLines={2}>
            {error}
            {data ? " Showing the last loaded data." : ""}
          </Text>
          <TouchableOpacity onPress={onRefresh} accessibilityRole="button" accessibilityLabel="Retry">
            <Text style={styles.errorRetry}>Retry</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Today's numbers: one compact card */}
      <View style={styles.statsCard}>
        {stats.map((st, i) => (
          <React.Fragment key={st.label}>
            {i > 0 && <View style={styles.statsDivider} />}
            <View style={styles.statItem}>
              <Text style={[styles.statValue, { color: st.color }]}>{st.value}</Text>
              <Text style={styles.statLabel}>{st.label}</Text>
            </View>
          </React.Fragment>
        ))}
      </View>

      {/* Pending approvals */}
      <TouchableOpacity
        style={styles.approvalsCard}
        onPress={openApprovals}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel={`Pending approvals: ${pendingTotal}. Open inbox`}
      >
        <View style={styles.approvalsIcon}>
          <Ionicons name="shield-checkmark-outline" size={22} color={colors.brandBlue} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.approvalsTitle}>Pending approvals</Text>
          <Text style={styles.approvalsSub}>
            {pending?.tours_count ?? 0} tour plans · {pending?.leaves_count ?? 0} leave requests
          </Text>
        </View>
        <View style={[styles.approvalsCount, pendingTotal === 0 && styles.approvalsCountZero]}>
          <Text style={[styles.approvalsCountText, pendingTotal === 0 && styles.approvalsCountTextZero]}>
            {pendingTotal > 99 ? "99+" : pendingTotal}
          </Text>
        </View>
        <Feather name="chevron-right" size={18} color={colors.textFaint} />
      </TouchableOpacity>

      {/* Quick links */}
      <HomeSectionHeader title="Quick links" />
      <ToolsGrid tiles={quickLinks} onPress={openQuickLink} />

      {/* Field team */}
      <HomeSectionHeader title="Field team" />
      <View style={styles.teamMetaRow}>
        <Text style={styles.teamCount}>
          Showing {filtered.length} of {employees.length}
        </Text>
      </View>

      {employees.length > 0 && (
        <View style={styles.distributionBar} accessibilityLabel="Team status distribution">
          {STATUS_ORDER.map((s) =>
            counts[s] > 0 ? (
              <View key={s} style={{ flex: counts[s], backgroundColor: STATUS_COLOR[s].fg }} />
            ) : null,
          )}
        </View>
      )}

      <View style={styles.searchBar}>
        <Feather name="search" size={16} color={colors.textFaint} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search name, code or territory"
          placeholderTextColor={colors.textFaint}
          value={searchQuery}
          onChangeText={setSearchQuery}
          returnKeyType="search"
          accessibilityLabel="Search field team"
        />
        {searchQuery.length > 0 && (
          <TouchableOpacity onPress={() => setSearchQuery("")} accessibilityRole="button" accessibilityLabel="Clear search">
            <Feather name="x-circle" size={16} color={colors.textFaint} />
          </TouchableOpacity>
        )}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
        {filterChips.map((chip) => {
          const active = selectedFilter === chip.key;
          const dot = chip.key === "ALL" ? colors.navy : STATUS_COLOR[chip.key as LiveStatus].fg;
          return (
            <TouchableOpacity
              key={chip.key}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => setSelectedFilter(chip.key)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
            >
              {chip.key !== "ALL" && <View style={[styles.chipDot, { backgroundColor: active ? colors.textLight : dot }]} />}
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {chip.label} {counts[chip.key]}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );

  const renderEmployee = ({ item }: { item: MrLiveActivityItem }) => {
    const status = normalizeStatus(item.status);
    const tone = STATUS_COLOR[status];
    const progress = callProgress(item.calls_count, item.calls_target);
    const ago = formatTimeAgo(item.last_activity_minutes_ago);
    const hasLocation = !!buildMapsUrl(item.latitude, item.longitude);

    return (
      <View style={styles.card}>
        <View style={styles.cardTop}>
          <View style={[styles.avatar, { borderColor: tone.fg, backgroundColor: tone.bg }]}>
            <Text style={[styles.avatarText, { color: tone.fg }]}>{getInitials(item.mr_name)}</Text>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.name} numberOfLines={1}>
              {item.mr_name}
            </Text>
            <Text style={styles.meta} numberOfLines={1}>
              {item.employee_code} · {item.territory_name || "No territory"}
            </Text>
          </View>
          <View style={[styles.statusChip, { backgroundColor: tone.bg }]}>
            <View style={[styles.statusDot, { backgroundColor: tone.fg }]} />
            <Text style={[styles.statusText, { color: tone.fg }]} numberOfLines={1}>
              {STATUS_LABEL[status]}
            </Text>
          </View>
        </View>

        <View style={styles.metricsRow}>
          <View style={styles.metric}>
            <Text style={styles.metricValue}>
              {item.calls_count}
              <Text style={styles.metricOf}>/{item.calls_target}</Text>
            </Text>
            <Text style={styles.metricLabel}>Calls</Text>
          </View>
          <View style={styles.metricDivider} />
          <View style={styles.metric}>
            <Text style={styles.metricValue}>{item.doctors_count}</Text>
            <Text style={styles.metricLabel}>Doctors</Text>
          </View>
          <View style={styles.metricDivider} />
          <View style={styles.metric}>
            <Text style={styles.metricValue}>{item.chemists_count}</Text>
            <Text style={styles.metricLabel}>Chemists</Text>
          </View>
          <View style={styles.metricDivider} />
          <View style={styles.metric}>
            <Text style={styles.metricValue}>{item.check_in_time ? formatTimeIST(item.check_in_time) : "—"}</Text>
            <Text style={styles.metricLabel}>Check-in</Text>
          </View>
        </View>

        <View style={styles.progressTrack} accessibilityLabel={`Call progress ${progress} percent`}>
          <View
            style={[
              styles.progressFill,
              { width: `${progress}%`, backgroundColor: progress >= 100 ? colors.successGreen : colors.brandBlue },
            ]}
          />
        </View>

        <View style={styles.cardFooter}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.activityText} numberOfLines={1}>
              {item.last_activity_text || "No activity logged yet"}
            </Text>
            {!!ago && <Text style={styles.agoText}>{ago}</Text>}
          </View>
          <View
            style={[
              styles.verified,
              { backgroundColor: item.is_verified ? colors.successGreenPastel : colors.warningPastel },
            ]}
          >
            <Ionicons
              name={item.is_verified ? "checkmark-circle" : "alert-circle"}
              size={12}
              color={item.is_verified ? colors.successGreen : colors.warning}
            />
            <Text style={[styles.verifiedText, { color: item.is_verified ? colors.successGreen : colors.warning }]}>
              {item.is_verified ? "Verified" : "Unverified"}
            </Text>
          </View>
          <TouchableOpacity
            style={[styles.mapBtn, !hasLocation && styles.mapBtnDisabled]}
            onPress={() => void openLocation(item)}
            disabled={!hasLocation}
            accessibilityRole="button"
            accessibilityLabel={hasLocation ? `Show ${item.mr_name} on map` : `${item.mr_name} location not available`}
          >
            <Ionicons name="location" size={15} color={hasLocation ? colors.navy : colors.textFaint} />
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  const renderEmpty = () => (
    <View style={styles.empty}>
      <Feather name="users" size={36} color={colors.textFaint} />
      <Text style={styles.emptyTitle}>
        {employees.length === 0 ? "No field staff to show yet" : "No one matches this view"}
      </Text>
      <Text style={styles.emptySub}>
        {employees.length === 0
          ? "Field representatives appear here as soon as they are assigned to you."
          : "Change the status filter or clear the search."}
      </Text>
      {(selectedFilter !== "ALL" || searchQuery.length > 0) && (
        <TouchableOpacity
          style={styles.clearBtn}
          onPress={() => {
            setSelectedFilter("ALL");
            setSearchQuery("");
          }}
          accessibilityRole="button"
        >
          <Text style={styles.clearBtnText}>Clear filters</Text>
        </TouchableOpacity>
      )}
    </View>
  );

  return (
    <SafeAreaView style={styles.safe} edges={["top", "left", "right"]}>
      <StatusBar style="dark" />
      <View style={styles.topBar}>
        <View style={styles.topLeft}>
          {navigation.canGoBack() && (
            <TouchableOpacity
              style={styles.roundBtn}
              onPress={() => navigation.goBack()}
              accessibilityRole="button"
              accessibilityLabel="Go back"
            >
              <Feather name="arrow-left" size={19} color={colors.textInk} />
            </TouchableOpacity>
          )}
          <View style={{ flexShrink: 1 }}>
            <Text style={styles.topTitle} numberOfLines={1}>
              Live Overview
            </Text>
            <Text style={styles.topSubtitle} numberOfLines={1}>
              {updatedAt ? `Updated ${formatTimeIST(updatedAt)} · refreshes every minute` : "Loading field activity…"}
            </Text>
          </View>
        </View>
        <View style={styles.topActions}>
          <TouchableOpacity
            style={styles.roundBtn}
            onPress={onRefresh}
            accessibilityRole="button"
            accessibilityLabel="Refresh live overview"
          >
            <Feather name="refresh-cw" size={17} color={colors.textInk} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.roundBtn}
            onPress={() => setIsNotifsOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="Open notifications"
          >
            <Feather name="bell" size={17} color={colors.textInk} />
          </TouchableOpacity>
        </View>
      </View>
      <View style={styles.body}>
        {isLoading && !isRefreshing ? (
          <ScreenSkeleton variant="list" rows={6} label="Loading live field activity" />
        ) : (
          <FlatList
            data={filtered}
            keyExtractor={(item) => String(item.user_id)}
            renderItem={renderEmployee}
            ListHeaderComponent={renderHeader}
            ListEmptyComponent={renderEmpty}
            contentContainerStyle={styles.listContent}
            keyboardShouldPersistTaps="handled"
            refreshControl={
              <RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} colors={[colors.navy]} tintColor={colors.navy} />
            }
          />
        )}
        <NotificationsModal visible={isNotifsOpen} onClose={() => setIsNotifsOpen(false)} roleMode={isAdmin ? "ADMIN" : "MANAGER"} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  body: { flex: 1, backgroundColor: colors.background },
  listContent: { paddingBottom: 48, width: "100%", maxWidth: 640, alignSelf: "center" },
  headerWrap: { paddingHorizontal: spacing.xl },

  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
  },
  topLeft: { flexDirection: "row", alignItems: "center", gap: spacing.md, flexShrink: 1 },
  topActions: { flexDirection: "row", gap: spacing.sm },
  roundBtn: {
    width: 42,
    height: 42,
    borderRadius: radii.full,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderLight,
    ...shadows.soft,
  },
  topTitle: { ...typography.heading, fontSize: 19, lineHeight: 24, fontWeight: "800" },
  topSubtitle: { ...typography.caption, fontSize: 11.5, color: colors.textMuted, marginTop: 1 },

  heroCard: {
    backgroundColor: colors.navy,
    borderRadius: radii.card,
    padding: spacing.lg + 2,
    marginTop: spacing.xs,
    overflow: "hidden",
    ...shadows.card,
  },
  heroWatermark: { position: "absolute", right: -18, top: -14 },
  heroLabel: { ...typography.label, color: "rgba(255, 255, 255, 0.7)" },
  heroRow: { flexDirection: "row", alignItems: "center", gap: spacing.lg, marginTop: 4 },
  heroCountRow: { flexDirection: "row", alignItems: "baseline", marginBottom: spacing.sm },
  heroCount: { ...typography.title, fontSize: 30, lineHeight: 36, color: colors.textLight },
  heroCountOf: { ...typography.bodyMedium, fontSize: 14, color: "rgba(255, 255, 255, 0.8)", flexShrink: 1 },
  heroTrack: {
    height: 5,
    borderRadius: radii.full,
    backgroundColor: "rgba(255, 255, 255, 0.18)",
    overflow: "hidden",
  },
  heroFill: { height: "100%", borderRadius: radii.full, backgroundColor: colors.textLight },
  heroRing: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 5,
    borderColor: "rgba(255, 255, 255, 0.15)",
    borderTopColor: colors.textLight,
    borderRightColor: colors.textLight,
    alignItems: "center",
    justifyContent: "center",
  },
  heroRingValue: { ...typography.bodyMedium, fontSize: 13, fontWeight: "800", color: colors.textLight },
  heroChips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginTop: spacing.lg },
  heroChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    height: 28,
    borderRadius: radii.full,
    backgroundColor: colors.translucentWhite,
  },
  heroChipDot: { width: 7, height: 7, borderRadius: 4 },
  heroChipText: { ...typography.caption, fontWeight: "700", color: colors.textLight },

  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.md,
    padding: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: colors.dangerPastel,
  },
  errorText: { flex: 1, color: colors.accentRed, fontSize: 12.5 },
  errorRetry: { color: colors.accentRed, fontWeight: "800", fontSize: 13 },

  statsCard: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: spacing.md,
    paddingVertical: spacing.md,
    borderRadius: 20,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderLight,
    ...shadows.soft,
  },
  statItem: { flex: 1, alignItems: "center" },
  statValue: { ...typography.heading, fontSize: 21, lineHeight: 27, fontWeight: "800" },
  statLabel: { ...typography.caption, fontSize: 11, color: colors.textMuted },
  statsDivider: { width: 1, height: 30, backgroundColor: colors.borderLight },

  approvalsCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginTop: spacing.md,
    padding: spacing.md + 2,
    borderRadius: 20,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderLight,
    ...shadows.soft,
  },
  approvalsIcon: {
    width: 44,
    height: 44,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.bluePastel,
  },
  approvalsTitle: { ...typography.subheading, fontWeight: "700" },
  approvalsSub: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  approvalsCount: {
    minWidth: 28,
    height: 28,
    borderRadius: 14,
    paddingHorizontal: 8,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.accentRed,
  },
  approvalsCountZero: { backgroundColor: colors.inputBackground },
  approvalsCountText: { color: colors.textLight, fontWeight: "800", fontSize: 13 },
  approvalsCountTextZero: { color: colors.textMuted },

  teamMetaRow: { marginTop: -spacing.sm, marginBottom: spacing.sm },
  teamCount: { ...typography.caption, color: colors.textMuted, fontWeight: "600" },
  distributionBar: {
    flexDirection: "row",
    height: 8,
    borderRadius: 4,
    overflow: "hidden",
    marginBottom: spacing.md,
    backgroundColor: colors.border,
  },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    height: 48,
    paddingHorizontal: spacing.md + 2,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderLight,
    ...shadows.soft,
  },
  searchInput: { flex: 1, color: colors.textInk, fontSize: 14, paddingVertical: 0 },
  chipRow: { gap: spacing.sm, paddingVertical: spacing.md },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 34,
    paddingHorizontal: 14,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: { backgroundColor: colors.navy, borderColor: colors.navy },
  chipDot: { width: 7, height: 7, borderRadius: 4 },
  chipText: { color: colors.textMuted, fontSize: 12.5, fontWeight: "600" },
  chipTextActive: { color: colors.textLight },

  card: {
    marginHorizontal: spacing.xl,
    marginBottom: spacing.md,
    padding: spacing.lg,
    borderRadius: 20,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderLight,
    ...shadows.soft,
  },
  cardTop: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { fontSize: 15, fontWeight: "800" },
  name: { ...typography.subheading, fontWeight: "700" },
  meta: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  statusChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    maxWidth: 120,
    paddingHorizontal: 10,
    height: 26,
    borderRadius: radii.full,
  },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  statusText: { fontSize: 11.5, fontWeight: "700" },

  metricsRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceSecondary,
  },
  metric: { flex: 1, alignItems: "center" },
  metricValue: { color: colors.textInk, fontSize: 15, fontWeight: "800" },
  metricOf: { color: colors.textFaint, fontSize: 12, fontWeight: "600" },
  metricLabel: { color: colors.textMuted, fontSize: 11, marginTop: 2 },
  metricDivider: { width: 1, height: 26, backgroundColor: colors.border },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    overflow: "hidden",
    marginTop: spacing.md,
    backgroundColor: colors.border,
  },
  progressFill: { height: "100%", borderRadius: 3 },
  cardFooter: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: spacing.md },
  activityText: { color: colors.textInk, fontSize: 12.5, fontWeight: "600" },
  agoText: { color: colors.textFaint, fontSize: 11, marginTop: 2 },
  verified: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    height: 26,
    paddingHorizontal: 8,
    borderRadius: radii.full,
  },
  verifiedText: { fontSize: 11, fontWeight: "700" },
  mapBtn: {
    width: 36,
    height: 36,
    borderRadius: radii.full,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.bluePastel,
  },
  mapBtnDisabled: { backgroundColor: colors.inputBackground },

  empty: { alignItems: "center", paddingVertical: 48, paddingHorizontal: spacing.xxl, gap: spacing.sm },
  emptyTitle: { color: colors.textInk, fontSize: 15, fontWeight: "700", textAlign: "center" },
  emptySub: { color: colors.textMuted, fontSize: 13, textAlign: "center" },
  clearBtn: {
    marginTop: spacing.sm,
    paddingHorizontal: 18,
    height: 38,
    borderRadius: radii.full,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.navy,
  },
  clearBtnText: { color: colors.textLight, fontWeight: "700", fontSize: 13 },
});
