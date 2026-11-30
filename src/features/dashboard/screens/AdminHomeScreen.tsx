import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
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
import { colors, radii, shadows, spacing } from "../../../theme";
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
      Alert.alert("Cannot open maps", "No maps application is available on this device.");
    }
  };

  const shortcuts = [
    { key: "map", label: "Live Map", icon: "navigation" as const, onPress: () => navigation.navigate(ROUTES.LiveTracking as any) },
    { key: "reports", label: "Reports", icon: "bar-chart-2" as const, onPress: () => navigation.navigate(ROUTES.ReportsCatalog as any) },
    { key: "approvals", label: "Approvals", icon: "check-circle" as const, onPress: openApprovals, badge: pendingTotal },
    ...(isAdmin
      ? [
          { key: "users", label: "Users", icon: "users" as const, onPress: () => navigation.navigate("Users" as any) },
          { key: "masters", label: "Masters", icon: "layers" as const, onPress: () => navigation.navigate("Masters" as any) },
        ]
      : []),
  ];

  const kpis = [
    {
      label: "In the field",
      value: summary ? `${summary.checked_in_count}/${summary.total_mrs}` : "—",
      hint: summary ? `${Math.round(summary.attendance_pct)}% attendance` : "",
      icon: "users" as const,
      tint: colors.successGreen,
      bg: colors.successGreenPastel,
    },
    {
      label: "Calls today",
      value: String(summary?.total_calls_today ?? 0),
      hint: "Visits logged",
      icon: "phone-call" as const,
      tint: colors.brandBlue,
      bg: colors.bluePastel,
    },
    {
      label: "Doctors visited",
      value: String(summary?.doctors_visited ?? 0),
      hint: "Today",
      icon: "user-plus" as const,
      tint: colors.teal,
      bg: colors.tealPastel,
    },
    {
      label: "Chemists visited",
      value: String(summary?.chemists_visited ?? 0),
      hint: "Today",
      icon: "shopping-bag" as const,
      tint: colors.purple,
      bg: colors.purplePastel,
    },
    {
      label: "POB booked",
      value: `₹${(summary?.total_pob_today ?? 0).toLocaleString("en-IN")}`,
      hint: "Order value",
      icon: "trending-up" as const,
      tint: colors.orange,
      bg: colors.orangePastel,
    },
    {
      label: "Not checked in",
      value: String(summary?.not_checked_in_count ?? 0),
      hint: "Yet to start",
      icon: "alert-circle" as const,
      tint: colors.accentRed,
      bg: colors.accentRedPastel,
    },
  ];

  const filterChips: { key: LiveFilter; label: string }[] = [
    { key: "ALL", label: "All" },
    ...STATUS_ORDER.map((s) => ({ key: s as LiveFilter, label: STATUS_LABEL[s] })),
  ];

  const renderHeader = () => (
    <View>
      {/* Hero */}
      <View style={styles.hero}>
        <View style={styles.heroTop}>
          <View style={styles.heroLeft}>
            {navigation.canGoBack() && (
              <TouchableOpacity
                style={styles.heroIconBtn}
                onPress={() => navigation.goBack()}
                accessibilityRole="button"
                accessibilityLabel="Go back"
              >
                <Feather name="arrow-left" size={18} color={colors.textLight} />
              </TouchableOpacity>
            )}
            <View style={{ flexShrink: 1 }}>
              <Text style={styles.heroTitle} numberOfLines={1}>
                Live Overview
              </Text>
              <Text style={styles.heroSubtitle} numberOfLines={1}>
                {updatedAt ? `Updated ${formatTimeIST(updatedAt)} · refreshes every minute` : "Loading field activity…"}
              </Text>
            </View>
          </View>
          <View style={styles.heroActions}>
            <TouchableOpacity
              style={styles.heroIconBtn}
              onPress={onRefresh}
              accessibilityRole="button"
              accessibilityLabel="Refresh live overview"
            >
              <Feather name="refresh-cw" size={17} color={colors.textLight} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.heroIconBtn}
              onPress={() => setIsNotifsOpen(true)}
              accessibilityRole="button"
              accessibilityLabel="Open notifications"
            >
              <Feather name="bell" size={17} color={colors.textLight} />
            </TouchableOpacity>
          </View>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shortcutRow}>
          {shortcuts.map((s) => (
            <TouchableOpacity
              key={s.key}
              style={styles.shortcut}
              onPress={s.onPress}
              accessibilityRole="button"
              accessibilityLabel={s.label}
            >
              <Feather name={s.icon} size={14} color={colors.textLight} />
              <Text style={styles.shortcutText}>{s.label}</Text>
              {!!s.badge && s.badge > 0 && (
                <View style={styles.shortcutBadge}>
                  <Text style={styles.shortcutBadgeText}>{s.badge > 99 ? "99+" : s.badge}</Text>
                </View>
              )}
            </TouchableOpacity>
          ))}
        </ScrollView>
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

      {/* KPIs */}
      <Text style={styles.sectionLabel}>Today at a glance</Text>
      <View style={styles.kpiGrid}>
        {kpis.map((k) => (
          <View key={k.label} style={styles.kpiCard}>
            <View style={[styles.kpiIcon, { backgroundColor: k.bg }]}>
              <Feather name={k.icon} size={16} color={k.tint} />
            </View>
            <Text style={styles.kpiValue} numberOfLines={1} adjustsFontSizeToFit>
              {k.value}
            </Text>
            <Text style={styles.kpiLabel} numberOfLines={1}>
              {k.label}
            </Text>
            {!!k.hint && (
              <Text style={styles.kpiHint} numberOfLines={1}>
                {k.hint}
              </Text>
            )}
          </View>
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
          <Ionicons name="shield-checkmark" size={20} color={colors.navy} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.approvalsTitle}>Pending approvals</Text>
          <Text style={styles.approvalsSub}>
            {pending?.tours_count ?? 0} tour plans · {pending?.leaves_count ?? 0} leave requests
          </Text>
        </View>
        <View style={styles.approvalsCount}>
          <Text style={styles.approvalsCountText}>{pendingTotal}</Text>
        </View>
        <Feather name="chevron-right" size={18} color={colors.textFaint} />
      </TouchableOpacity>

      {/* Team status */}
      <View style={styles.teamHeader}>
        <Text style={styles.sectionLabelInline}>Field team</Text>
        <Text style={styles.teamCount}>
          {filtered.length} of {employees.length}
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
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <StatusBar style="light" />
      <View style={styles.body}>
        {isLoading && !isRefreshing ? (
          <View style={styles.loading}>
            <ActivityIndicator size="large" color={colors.navy} />
            <Text style={styles.loadingText}>Loading live field activity…</Text>
          </View>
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
  safe: { flex: 1, backgroundColor: colors.navy },
  body: { flex: 1, backgroundColor: colors.background },
  loading: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.sm },
  loadingText: { color: colors.textMuted, fontSize: 13 },
  listContent: { paddingBottom: 40 },

  hero: {
    backgroundColor: colors.navy,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.lg,
    borderBottomLeftRadius: radii.xl,
    borderBottomRightRadius: radii.xl,
  },
  heroTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  heroLeft: { flexDirection: "row", alignItems: "center", gap: spacing.md, flexShrink: 1 },
  heroActions: { flexDirection: "row", gap: spacing.sm },
  heroIconBtn: {
    width: 40,
    height: 40,
    borderRadius: radii.full,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.translucentWhite,
  },
  heroTitle: { color: colors.textLight, fontSize: 20, fontWeight: "800" },
  heroSubtitle: { color: colors.emailSubtitle, fontSize: 12, marginTop: 2 },
  shortcutRow: { gap: spacing.sm, paddingTop: spacing.lg },
  shortcut: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 36,
    paddingHorizontal: 14,
    borderRadius: radii.full,
    backgroundColor: colors.translucentWhite,
  },
  shortcutText: { color: colors.textLight, fontSize: 12.5, fontWeight: "600" },
  shortcutBadge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 5,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.accentRed,
  },
  shortcutBadgeText: { color: colors.textLight, fontSize: 10, fontWeight: "700" },

  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.dangerPastel,
  },
  errorText: { flex: 1, color: colors.accentRed, fontSize: 12.5 },
  errorRetry: { color: colors.accentRed, fontWeight: "800", fontSize: 13 },

  sectionLabel: {
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
    marginHorizontal: spacing.lg,
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  sectionLabelInline: {
    color: colors.textInk,
    fontSize: 16,
    fontWeight: "800",
  },
  kpiGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
  },
  kpiCard: {
    flexGrow: 1,
    flexBasis: "30%",
    minWidth: 100,
    padding: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    ...shadows.soft,
  },
  kpiIcon: { width: 32, height: 32, borderRadius: radii.sm, alignItems: "center", justifyContent: "center", marginBottom: 8 },
  kpiValue: { color: colors.textInk, fontSize: 20, fontWeight: "800" },
  kpiLabel: { color: colors.textMuted, fontSize: 12, fontWeight: "600", marginTop: 2 },
  kpiHint: { color: colors.textFaint, fontSize: 11, marginTop: 1 },

  approvalsCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    padding: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    ...shadows.soft,
  },
  approvalsIcon: {
    width: 40,
    height: 40,
    borderRadius: radii.md,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.bluePastel,
  },
  approvalsTitle: { color: colors.textInk, fontSize: 14, fontWeight: "700" },
  approvalsSub: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  approvalsCount: {
    minWidth: 28,
    height: 28,
    borderRadius: 14,
    paddingHorizontal: 8,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.navy,
  },
  approvalsCountText: { color: colors.textLight, fontWeight: "800", fontSize: 13 },

  teamHeader: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    marginHorizontal: spacing.lg,
    marginTop: spacing.xl,
    marginBottom: spacing.sm,
  },
  teamCount: { color: colors.textMuted, fontSize: 12, fontWeight: "600" },
  distributionBar: {
    flexDirection: "row",
    height: 8,
    borderRadius: 4,
    overflow: "hidden",
    marginHorizontal: spacing.lg,
    marginBottom: spacing.md,
    backgroundColor: colors.border,
  },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    height: 46,
    marginHorizontal: spacing.lg,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  searchInput: { flex: 1, color: colors.textInk, fontSize: 14, paddingVertical: 0 },
  chipRow: { gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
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
    marginHorizontal: spacing.lg,
    marginBottom: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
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
  name: { color: colors.textInk, fontSize: 15, fontWeight: "700" },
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
