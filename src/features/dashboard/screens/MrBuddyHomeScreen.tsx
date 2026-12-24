import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  PanResponder,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { SafeAreaView } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useAuthStore } from "../../auth/store";
import { useQuery } from "@tanstack/react-query";
import { fetchTodayAttendance, todayAttendanceQuery } from "../../attendance/api/todayAttendance";
import { screenQuery } from "../../../shared/query/queryClient";
import { useRefetchStaleOnFocus } from "../../../shared/query/useRefetchStaleOnFocus";
import { formatTimeIST } from "../../../shared/utils/date";
import { dashboardApi } from "../api/dashboardApi";
import { ROUTES } from "../../../navigation/routes";
import { RootStackParamList } from "../../../navigation/types";
import { HomeSectionHeader, HubGrid, SpotlightCard, ToolsGrid, VisitLauncher } from "../components/HomeCards";
import { buildHomeLayout, homeTileTarget, toHomeRole, type HomeTileKey } from "../utils/homeLayout";
import { MrBuddyDrawer } from "../components/MrBuddyDrawer";
import { BiometricAttendanceModal } from "../components/BiometricAttendanceModal";
import { territoriesApi } from "../../territories/api/territoriesApi";
import { ChangeTerritoryModal } from "../components/ChangeTerritoryModal";
import {
  EmployeeLiveTrackerModal,
  InductionModal,
  SMSBroadcastModal,
  WhatsNewModal,
} from "../components/QuickActionModals";
import { NotificationsModal } from "../../notifications/screens/NotificationsScreen";
import { notificationsApi } from "../../notifications/api/notificationsApi";
import { NOTIFICATION_SUMMARY_KEY } from "../../notifications/realtime/liveNotifications";
import { colors, radii, shadows, spacing, typography } from "../../../theme";
import { AppAlert } from "../../../shared/components/alert";

const HOME_KPIS_KEY = ["dashboard", "mr"] as const;
const HOME_FOCUS_KEYS = [todayAttendanceQuery.queryKey, HOME_KPIS_KEY, NOTIFICATION_SUMMARY_KEY] as const;

export function MrBuddyHomeScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const user = useAuthStore((s) => s.user);
  const homeRole = toHomeRole(user?.role);
  const homeSections = useMemo(() => buildHomeLayout(homeRole), [homeRole]);

  // States
  const [activeTerritory, setActiveTerritory] = useState("");

  // Default to the user's real assigned territory instead of a hard-coded city
  useEffect(() => {
    let cancelled = false;
    territoriesApi
      .getMyTerritories()
      .then((list) => {
        if (!cancelled && list && list.length > 0) setActiveTerritory(list[0].name);
      })
      .catch(() => { });
    return () => {
      cancelled = true;
    };
  }, []);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isAttendanceModalOpen, setIsAttendanceModalOpen] = useState(false);
  const [isTerritoryModalOpen, setIsTerritoryModalOpen] = useState(false);
  const [isNotifsOpen, setIsNotifsOpen] = useState(false);

  // Real unread count, shared with the other screens and kept current by the live connection; also read again
  // whenever the notifications sheet closes
  const { data: notifSummary, refetch: refetchUnread } = useQuery({
    queryKey: NOTIFICATION_SUMMARY_KEY,
    queryFn: () => notificationsApi.getSummary(),
    ...screenQuery,
  });
  const unreadCount = notifSummary?.unread_count ?? 0;
  const closeNotifs = useCallback(() => {
    setIsNotifsOpen(false);
    void refetchUnread();
  }, [refetchUnread]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showAllModules, setShowAllModules] = useState(false);

  // Attendance Status & Floating Toast
  const [showPunchInToast, setShowPunchInToast] = useState(false);
  const toastTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Slider animation state for slide-to-punch
  const [sliderWidth, setSliderWidth] = useState(240);
  const slideAnim = useRef(new Animated.Value(0)).current;
  const isDraggingRef = useRef(false);

  // Attendance and the day's KPIs are independent queries, loaded together. Today's attendance is the shared
  // query (also read by the punch sheet and DutyTrackerSync: one request when they ask at the same time). Today's
  // call count comes from the dashboard (visits_today), the same counted-visit rule as the call averages below.
  const attendanceQuery = useQuery(todayAttendanceQuery);
  const kpisQuery = useQuery({ queryKey: HOME_KPIS_KEY, queryFn: () => dashboardApi.getMrDashboard(), ...screenQuery });
  // As before: a failed attendance read shows "not punched in"; failed KPIs keep the last numbers shown.
  const attendance = attendanceQuery.status === "error" ? null : attendanceQuery.data ?? null;
  const mrKpis = kpisQuery.data ?? null;
  const callsDone = mrKpis?.visits_today ?? 0;
  // Daily call target from the server dashboard (0 until loaded: then only the calls done are shown)
  const callsTarget = mrKpis?.visits_target ?? 0;

  // Back on the screen: re-read what is stale (older than its fresh time, or changed by a submit anywhere).
  useRefetchStaleOnFocus(HOME_FOCUS_KEYS);

  // Pull-to-refresh and the punch sheet: always ask the server again.
  const { refetch: refetchKpis } = kpisQuery;
  const loadAttendanceAndStats = useCallback(async () => {
    await Promise.all([fetchTodayAttendance({ fresh: true }).catch(() => null), refetchKpis()]);
  }, [refetchKpis]);

  const triggerPunchInRequiredToast = () => {
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    setShowPunchInToast(true);
    toastTimeoutRef.current = setTimeout(() => {
      setShowPunchInToast(false);
    }, 2800);
  };

  // Quick Action Sub-Modals
  const [isInductionOpen, setIsInductionOpen] = useState(false);
  const [isWhatsNewOpen, setIsWhatsNewOpen] = useState(false);
  const [isSMSOpen, setIsSMSOpen] = useState(false);
  const [isLiveTrackerOpen, setIsLiveTrackerOpen] = useState(false);

  // The pull-to-refresh spinner stays until the data has actually arrived (no fixed delay).
  const onRefresh = useCallback(() => {
    setIsRefreshing(true);
    loadAttendanceAndStats().finally(() => setIsRefreshing(false));
  }, [loadAttendanceAndStats]);

  // Every Home tile goes through here: the destination comes from the role layout (utils/homeLayout),
  // and visits, deviation, meeting and induction still need an open shift, as before.
  const handleTilePress = (key: HomeTileKey) => {
    const target = homeTileTarget(key, homeRole);
    const isCheckedIn = !!attendance?.check_in_time && !attendance?.check_out_time;
    const isCheckedOut = !!attendance?.check_out_time;

    if (target.requiresShift && isCheckedOut) {
      AppAlert.alert("Shift Completed", "You have already punched out for today.");
      return;
    }
    if (target.requiresShift && !isCheckedIn) {
      triggerPunchInRequiredToast();
      return;
    }

    if (target.kind === "modal") {
      if (target.modal === "sms") setIsSMSOpen(true);
      else setIsInductionOpen(true);
      return;
    }
    if (target.params) navigation.navigate(target.route as any, target.params as any);
    else navigation.navigate(target.route as any);
  };

  const handleDrawerAction = (action: string) => {
    switch (action) {
      case "admin_dashboard":
        navigation.navigate(ROUTES.AdminHome as any);
        break;
      case "users_mgmt":
        navigation.navigate("Users" as any);
        break;
      case "masters":
        navigation.navigate("Masters" as any);
        break;
      case "my_team":
        navigation.navigate("Team" as any);
        break;
      case "approvals":
      case "my_requests":
        navigation.navigate("Approvals" as any);
        break;
      case "live_tracking":
        navigation.navigate(ROUTES.LiveTracking as any);
        break;
      case "change_territory":
        // Territories are assigned by Admin: a Manager cannot open this, whatever the menu sent
        if ((user?.role || "").toUpperCase() !== "MANAGER") setIsTerritoryModalOpen(true);
        break;
      case "reports":
        navigation.navigate(ROUTES.ReportsCatalog as any);
        break;
      case "near_by_me":
        navigation.navigate(ROUTES.Nearby as any);
        break;
      case "settings":
        navigation.navigate("More" as any);
        break;
      case "employee_route":
        if (isManagerOrAdmin) {
          navigation.navigate(ROUTES.LiveTracking as any);
        }
        break;
      case "whats_new":
        setIsWhatsNewOpen(true);
        break;
      default:
        break;
    }
  };

  // Date and user details
  const todayDate = new Date();
  const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const formattedTodayHeader = `${dayNames[todayDate.getDay()]}, ${todayDate.getDate()} ${monthNames[todayDate.getMonth()]}`;

  const isManagerOrAdmin = homeRole !== "MR";

  const userName = user?.fullName || "Representative";
  const firstName = userName.split(" ")[0];
  const initials = userName
    .split(" ")
    .map((n) => n[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase() || "MR";

  const isCheckedIn = !!attendance?.check_in_time && !attendance?.check_out_time;
  const isCheckedOut = !!attendance?.check_out_time;
  const punchTimeFormatted = attendance?.check_in_time
    ? formatTimeIST(attendance.check_in_time)
    : null;
  const punchOutTimeFormatted = attendance?.check_out_time
    ? formatTimeIST(attendance.check_out_time)
    : null;

  const callsPercentage = callsTarget > 0 ? Math.round((callsDone / callsTarget) * 100) : 0;

  // Swipe-to-punch PanResponder with gesture claiming and drag limits
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, gestureState) =>
          Math.abs(gestureState.dx) > 3,
        onPanResponderGrant: () => {
          isDraggingRef.current = false;
        },
        onPanResponderMove: (_, gestureState) => {
          if (gestureState.dx > 4) {
            isDraggingRef.current = true;
          }
          const clampedX = Math.max(0, Math.min(sliderWidth, gestureState.dx));
          slideAnim.setValue(clampedX);
        },
        onPanResponderRelease: (_, gestureState) => {
          // If tap without significant drag, open attendance modal directly
          if (!isDraggingRef.current || Math.abs(gestureState.dx) < 8) {
            slideAnim.setValue(0);
            setIsAttendanceModalOpen(true);
            return;
          }

          // If slid more than 35% of the travel distance
          if (gestureState.dx > sliderWidth * 0.35) {
            Animated.timing(slideAnim, {
              toValue: sliderWidth,
              duration: 150,
              useNativeDriver: true,
            }).start(() => {
              setIsAttendanceModalOpen(true);
              setTimeout(() => {
                slideAnim.setValue(0);
              }, 400);
            });
          } else {
            Animated.spring(slideAnim, {
              toValue: 0,
              friction: 6,
              tension: 60,
              useNativeDriver: true,
            }).start();
          }
        },
        onPanResponderTerminate: () => {
          Animated.spring(slideAnim, {
            toValue: 0,
            useNativeDriver: true,
          }).start();
        },
      }),
    [sliderWidth, slideAnim]
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <StatusBar style="dark" />

      {/* Header Matching Page 5 */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <TouchableOpacity
            style={styles.avatarButton}
            onPress={() => setIsDrawerOpen(true)}
            activeOpacity={0.8}
            accessibilityLabel="Open side profile menu"
          >
            <Text style={styles.avatarText}>{initials}</Text>
          </TouchableOpacity>

          <View style={styles.userCol}>
            <View style={styles.dateRow}>
              <Text style={styles.greetingDate}>{formattedTodayHeader}</Text>
              {homeRole !== "MR" && (
                <View style={styles.roleChip}>
                  <Text style={styles.roleChipText}>{homeRole === "ADMIN" ? "Admin" : "Manager"}</Text>
                </View>
              )}
            </View>
            <Text style={styles.userNameText} numberOfLines={1}>
              Hi, {firstName}
            </Text>
          </View>
        </View>

        <TouchableOpacity
          style={styles.bellButton}
          onPress={() => setIsNotifsOpen(true)}
          activeOpacity={0.7}
          accessibilityLabel="Notifications"
        >
          <Feather name="bell" size={20} color={colors.textInk} />
          {unreadCount > 0 && <View style={styles.unreadDot} />}
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={onRefresh}
            colors={[colors.navy]}
            tintColor={colors.navy}
          />
        }
      >
        {/* Navy Hero Card (Rounded 28) */}
        <View style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <View style={styles.heroLeftCol}>
              <Text style={styles.heroTerritoryLabel}>
                TODAY · {(activeTerritory || "All territories").toUpperCase()}
              </Text>
              <View style={styles.callsRow}>
                <Text style={styles.callsBigNumber}>{callsDone}</Text>
                <Text style={styles.callsTotalTarget}>
                  {callsTarget > 0 ? ` / ${callsTarget} calls` : ` call${callsDone === 1 ? "" : "s"}`}
                </Text>
              </View>

              {/* Progress Line */}
              <View style={styles.progressTrack}>
                <View
                  style={[
                    styles.progressFill,
                    { width: `${Math.min(100, Math.max(8, callsPercentage))}%` },
                  ]}
                />
              </View>
            </View>

            {/* Circular Progress Ring */}
            <View style={styles.progressRingOuter}>
              <View style={styles.progressRingInner}>
                <Text style={styles.progressRingPercent}>{callsPercentage}%</Text>
              </View>
            </View>
          </View>

          {/* Slide To Punch Slider Capsule (replaced by clean summary strip once punched out) */}
          {isCheckedOut ? (
            <View style={styles.shiftDoneCapsule}>
              <View style={styles.shiftDoneLeft}>
                <View style={styles.shiftDoneBadge}>
                  <Feather name="check" size={14} color="#064E3B" />
                </View>
                <Text style={styles.shiftDoneTitle}>Day Done</Text>
              </View>

              <View style={styles.shiftDoneTimes}>
                <View style={styles.shiftTimeItem}>
                  <Text style={styles.shiftTimeLabel}>IN</Text>
                  <Text style={styles.shiftTimeValue}>{punchTimeFormatted || "--:--"}</Text>
                </View>
                <View style={styles.shiftTimeDivider} />
                <View style={styles.shiftTimeItem}>
                  <Text style={styles.shiftTimeLabel}>OUT</Text>
                  <Text style={styles.shiftTimeValue}>{punchOutTimeFormatted || "--:--"}</Text>
                </View>
              </View>
            </View>
          ) : (
            <View
              style={styles.sliderCapsule}
              onLayout={(e) => {
                const capsuleW = e.nativeEvent.layout.width;
                if (capsuleW > 0) {
                  setSliderWidth(Math.max(120, capsuleW - 54));
                }
              }}
            >
              <Animated.View
                style={[
                  styles.sliderKnob,
                  { transform: [{ translateX: slideAnim }] },
                ]}
                {...panResponder.panHandlers}
              >
                <View style={styles.knobInner} pointerEvents="none">
                  <Feather name="chevron-right" size={22} color={colors.surface} />
                </View>
              </Animated.View>

              <TouchableOpacity
                style={styles.sliderTextTouch}
                onPress={() => setIsAttendanceModalOpen(true)}
                activeOpacity={0.8}
              >
                <Text style={styles.sliderText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                  {isCheckedIn
                    ? `${punchTimeFormatted ? `In at ${punchTimeFormatted}` : "Shift active"} · Slide to Punch Out`
                    : "Slide to punch in"}
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        {/* Today's call averages: one compact card, each stat opens its activity detail */}
        <View style={styles.statsCard}>
          <View style={styles.statsHeaderRow}>
            <Text style={styles.statsTitle}>
              Call averages <Text style={styles.statsTitleMuted}>· target {mrKpis?.call_average_target ?? 8}</Text>
            </Text>
            <TouchableOpacity
              onPress={() => navigation.navigate(ROUTES.MrActivityDetail as any, { initialSection: "daily" })}
              activeOpacity={0.75}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Open full activity"
            >
              <Text style={styles.statsViewAll}>Full activity</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.statsRow}>
            {(
              [
                { key: "doctor" as const, label: "Doctor", val: mrKpis?.doctor_call_average ?? 0, color: colors.navy },
                { key: "chemist" as const, label: "Chemist", val: mrKpis?.chemist_call_average ?? 0, color: colors.teal },
                { key: "stockist" as const, label: "Stockist", val: mrKpis?.stockist_call_average ?? 0, color: colors.orange },
              ]
            ).map((stat, i) => (
              <React.Fragment key={stat.key}>
                {i > 0 && <View style={styles.statsDivider} />}
                <TouchableOpacity
                  style={styles.statItem}
                  onPress={() => navigation.navigate(ROUTES.MrActivityDetail as any, { initialSection: stat.key })}
                  activeOpacity={0.75}
                  accessibilityRole="button"
                  accessibilityLabel={`${stat.label} call average details`}
                >
                  <Text style={[styles.statValue, { color: stat.color }]}>{Number(stat.val).toFixed(1)}</Text>
                  <Text style={styles.statLabel}>{stat.label}</Text>
                </TouchableOpacity>
              </React.Fragment>
            ))}
          </View>
        </View>

        {/* Role sections (utils/homeLayout): MR, Manager and Admin share these building blocks */}
        {homeSections.map((section) => {
          if (section.kind === "visits") {
            return (
              <View key={section.id}>
                <HomeSectionHeader title={section.title} />
                <VisitLauncher role={homeRole} onPress={handleTilePress} />
              </View>
            );
          }
          if (section.kind === "spotlight") {
            return (
              <View key={section.id}>
                <HomeSectionHeader title={section.title} />
                <SpotlightCard tile={section.tile} onPress={handleTilePress} />
                <View style={styles.spotlightGrid}>
                  <HubGrid tiles={section.tiles} rows={section.rows} onPress={handleTilePress} />
                </View>
              </View>
            );
          }
          if (section.kind === "hub") {
            return (
              <View key={section.id}>
                <HomeSectionHeader title={section.title} />
                <HubGrid tiles={section.tiles} rows={section.rows} onPress={handleTilePress} />
              </View>
            );
          }
          const hasExtras = section.extraTiles.length > 0;
          return (
            <View key={section.id}>
              <HomeSectionHeader
                title={section.title}
                actionLabel={hasExtras ? (showAllModules ? "Show less" : "See all") : undefined}
                onAction={hasExtras ? () => setShowAllModules((prev) => !prev) : undefined}
              />
              <ToolsGrid
                tiles={showAllModules ? [...section.tiles, ...section.extraTiles] : section.tiles}
                onPress={handleTilePress}
              />
            </View>
          );
        })}
      </ScrollView>

      {/* Slide-Out Drawer Menu */}
      <MrBuddyDrawer
        visible={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        onSelectAction={handleDrawerAction}
        activeTerritory={activeTerritory}
      />

      {/* Punch In / Attendance Modal */}
      <BiometricAttendanceModal
        visible={isAttendanceModalOpen}
        onClose={() => setIsAttendanceModalOpen(false)}
        onAttendanceUpdated={loadAttendanceAndStats}
      />

      {/* Change Territory Modal */}
      <ChangeTerritoryModal
        visible={isTerritoryModalOpen}
        onClose={() => setIsTerritoryModalOpen(false)}
        currentTerritory={activeTerritory}
        onSelectTerritory={(terr) => setActiveTerritory(terr)}
      />

      {/* Quick Action Sub-Modals */}
      <InductionModal visible={isInductionOpen} onClose={() => setIsInductionOpen(false)} />
      <WhatsNewModal visible={isWhatsNewOpen} onClose={() => setIsWhatsNewOpen(false)} />
      <SMSBroadcastModal visible={isSMSOpen} onClose={() => setIsSMSOpen(false)} />
      <EmployeeLiveTrackerModal visible={isLiveTrackerOpen} onClose={() => setIsLiveTrackerOpen(false)} />

      {/* Notifications Modal */}
      <NotificationsModal visible={isNotifsOpen} onClose={closeNotifs} />

      {/* Floating "Please PunchIn to Proceed" Toast Banner */}
      {showPunchInToast && (
        <View style={styles.floatingToastOverlay} pointerEvents="box-none">
          <TouchableOpacity
            style={styles.floatingToastPill}
            activeOpacity={0.85}
            onPress={() => {
              setShowPunchInToast(false);
              setIsAttendanceModalOpen(true);
            }}
          >
            <Text style={styles.floatingToastText}>Please PunchIn to Proceed</Text>
          </TouchableOpacity>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    height: 64,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.xl,
    backgroundColor: colors.background,
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
  },
  avatarButton: {
    width: 44,
    height: 44,
    borderRadius: radii.full,
    backgroundColor: colors.navy,
    alignItems: "center",
    justifyContent: "center",
    marginRight: spacing.md,
    shadowColor: colors.navy,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 3,
  },
  avatarText: {
    ...typography.heading,
    fontSize: 16,
    fontWeight: "800",
    color: colors.surface,
  },
  userCol: {
    justifyContent: "center",
  },
  greetingDate: {
    ...typography.caption,
    fontSize: 12,
    color: colors.textMuted,
    fontWeight: "500",
  },
  userNameText: {
    ...typography.heading,
    fontSize: 18,
    fontWeight: "800",
    color: colors.textInk,
  },
  bellButton: {
    width: 44,
    height: 44,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.borderLight,
    position: "relative",
    ...shadows.soft,
  },
  unreadDot: {
    position: "absolute",
    top: 10,
    right: 11,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.accentRed,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    width: "100%",
    maxWidth: 640,
    alignSelf: "center",
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xs,
    paddingBottom: 48,
  },
  heroCard: {
    backgroundColor: colors.navy,
    borderRadius: radii.card,
    padding: spacing.lg + 2,
    marginBottom: spacing.md,
    ...shadows.card,
  },
  heroTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: spacing.lg,
  },
  heroLeftCol: {
    flex: 1,
  },
  heroTerritoryLabel: {
    ...typography.label,
    fontSize: 11,
    color: "rgba(255, 255, 255, 0.7)",
    fontWeight: "700",
    letterSpacing: 0.8,
    marginBottom: 4,
  },
  callsRow: {
    flexDirection: "row",
    alignItems: "baseline",
    marginBottom: spacing.sm,
  },
  callsBigNumber: {
    fontSize: 30,
    lineHeight: 36,
    fontWeight: "800",
    color: colors.surface,
  },
  callsTotalTarget: {
    fontSize: 16,
    fontWeight: "700",
    color: "rgba(255, 255, 255, 0.8)",
  },
  progressTrack: {
    height: 4,
    backgroundColor: "rgba(255, 255, 255, 0.2)",
    borderRadius: radii.full,
    width: "80%",
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    backgroundColor: colors.surface,
    borderRadius: radii.full,
  },
  progressRingOuter: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 5,
    borderColor: "rgba(255, 255, 255, 0.15)",
    borderTopColor: colors.surface,
    borderRightColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  progressRingInner: {
    alignItems: "center",
    justifyContent: "center",
  },
  progressRingPercent: {
    fontSize: 14,
    fontWeight: "800",
    color: colors.surface,
  },
  sliderCapsule: {
    height: 54,
    borderRadius: 27,
    backgroundColor: "rgba(255, 255, 255, 0.12)",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 5,
    position: "relative",
  },
  shiftDoneCapsule: {
    height: 54,
    borderRadius: 27,
    backgroundColor: "rgba(16, 185, 129, 0.14)",
    borderWidth: 1,
    borderColor: "rgba(74, 222, 128, 0.32)",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
  },
  shiftDoneLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  shiftDoneBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "#4ADE80",
    alignItems: "center",
    justifyContent: "center",
  },
  shiftDoneTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: "#ECFDF5",
  },
  shiftDoneTimes: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  shiftTimeItem: {
    alignItems: "flex-end",
  },
  shiftTimeLabel: {
    fontSize: 9,
    fontWeight: "700",
    letterSpacing: 0.6,
    color: "#86EFAC",
  },
  shiftTimeValue: {
    fontSize: 12,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  shiftTimeDivider: {
    width: 1,
    height: 22,
    backgroundColor: "rgba(255, 255, 255, 0.2)",
  },
  sliderKnob: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.accentRed,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 2,
    ...shadows.soft,
  },
  knobInner: {
    width: "100%",
    height: "100%",
    alignItems: "center",
    justifyContent: "center",
  },
  sliderTextTouch: {
    position: "absolute",
    left: 54,
    right: 14,
    top: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  sliderText: {
    ...typography.button,
    fontSize: 14,
    fontWeight: "700",
    color: colors.surface,
  },
  floatingToastOverlay: {
    position: "absolute",
    bottom: 24,
    left: 0,
    right: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  floatingToastPill: {
    backgroundColor: colors.accentRed,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderRadius: radii.full,
    ...shadows.sheet,
  },
  floatingToastText: {
    ...typography.button,
    fontSize: 13,
    color: colors.surface,
    fontWeight: "700",
  },
  dateRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  roleChip: {
    paddingHorizontal: 7,
    paddingVertical: 1,
    borderRadius: radii.full,
    backgroundColor: colors.bluePastel,
  },
  roleChipText: {
    ...typography.caption,
    fontSize: 10,
    lineHeight: 14,
    fontWeight: "700",
    color: colors.brandBlue,
  },
  statsCard: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.borderLight,
    ...shadows.soft,
  },
  statsHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  statsTitle: {
    ...typography.bodyMedium,
    fontSize: 13,
    fontWeight: "700",
  },
  statsTitleMuted: {
    ...typography.caption,
    color: colors.textMuted,
  },
  statsViewAll: {
    ...typography.caption,
    fontWeight: "700",
    color: colors.brandBlue,
  },
  statsRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: spacing.xs,
  },
  statItem: {
    flex: 1,
    alignItems: "center",
    paddingVertical: spacing.sm,
  },
  statValue: {
    ...typography.heading,
    fontSize: 20,
    lineHeight: 26,
    fontWeight: "800",
  },
  statLabel: {
    ...typography.caption,
    fontSize: 11,
    color: colors.textMuted,
  },
  statsDivider: {
    width: 1,
    height: 28,
    backgroundColor: colors.borderLight,
  },
  spotlightGrid: {
    marginTop: spacing.md,
  },
});
