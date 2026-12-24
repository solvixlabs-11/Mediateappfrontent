import React, { memo, useCallback, useEffect, useState } from "react";
import {
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation, useRoute } from "@react-navigation/native";
import { Feather } from "@expo/vector-icons";
import { TaskDto, TaskSummaryDto, tasksApi } from "../api/tasksApi";
import { colors, radii, shadows, spacing, typography } from "../../../theme";
import { ScreenHeader } from "../../../shared/components/ScreenHeader";
import { TaskDetailModal } from "./TaskDetailScreen";
import { TaskFormModal } from "./TaskFormScreen";
import { useAuthStore } from "../../auth/store";
import { NotificationsModal } from "../../notifications/screens/NotificationsScreen";
import { notificationsApi } from "../../notifications/api/notificationsApi";
import { NOTIFICATION_SUMMARY_KEY } from "../../notifications/realtime/liveNotifications";
import { parseIsoDate, prettyDate, todayIso } from "../../tours/utils/dates";
import { ScreenSkeleton } from "../../../shared/components/Skeleton";
import { dcrApi, FollowUpDto } from "../../dcr/api/dcrApi";
import { getApiErrorMessage } from "../../../shared/utils/apiError";
import { AppAlert } from "../../../shared/components/alert";
import { nextStepHint, statusLabel } from "../utils/taskUi";
import { useQuery } from "@tanstack/react-query";
import { queryClient, screenQuery } from "../../../shared/query/queryClient";
import { useRefetchStaleOnFocus } from "../../../shared/query/useRefetchStaleOnFocus";

const ADMIN_ROLES = ["ADMIN", "ERP ADMIN", "SUPERADMIN"];

/** FOLLOW_UPS: the follow-ups created from the user's own DCR visits ("follow-up required" on the visit form).
 *  REVIEW: submitted tasks the signed-in Admin / Manager may approve or send back. */
type TabFilter = "OPEN" | "PENDING" | "IN_PROGRESS" | "SUBMITTED" | "OVERDUE" | "COMPLETED" | "ALL" | "REVIEW" | "FOLLOW_UPS";
type TaskView = "mine" | "assigned";

const PRIORITY_COLOR: Record<string, string> = {
  URGENT: colors.accentRed,
  HIGH: colors.orange,
  MEDIUM: colors.brandBlue,
  LOW: colors.teal,
};

/** "Today", "Tomorrow", "Overdue by 3 days" or a readable date. */
function dueLabel(due: string, done: boolean, today: string = todayIso()): { text: string; overdue: boolean } {
  const d = parseIsoDate(due.slice(0, 10));
  if (!d) return { text: due, overdue: false };
  const t = parseIsoDate(today);
  if (!t) return { text: prettyDate(due.slice(0, 10)), overdue: false };
  const diff = Math.round((d.getTime() - t.getTime()) / 86_400_000);
  if (diff === 0) return { text: "Due today", overdue: false };
  if (diff === 1) return { text: "Due tomorrow", overdue: false };
  if (diff < 0 && !done) return { text: `Overdue by ${-diff} ${-diff === 1 ? "day" : "days"}`, overdue: true };
  return { text: prettyDate(due.slice(0, 10)), overdue: false };
}

const FOLLOW_UPS_KEY = ["dcr", "follow-ups"] as const;
type FollowUpsResult = { rows: FollowUpDto[]; error: string | null };

/** Never fails: a failed read shows the error in the follow-up tab, as before. */
const loadFollowUps = (): Promise<FollowUpsResult> =>
  dcrApi.listFollowUps().then(
    (rows) => ({ rows, error: null }),
    (err) => ({ rows: [], error: getApiErrorMessage(err, "Could not load follow-ups.") })
  );

function PriorityBadge({ priority }: { priority: string }) {
  let bg: string = colors.border;
  let text: string = colors.textMuted;
  if (priority === "URGENT") {
    bg = colors.dangerPastel;
    text = colors.accentRed;
  } else if (priority === "HIGH") {
    bg = colors.orangePastel;
    text = colors.orange;
  } else if (priority === "MEDIUM") {
    bg = colors.bluePastel;
    text = colors.brandBlue;
  } else if (priority === "LOW") {
    bg = colors.tealPastel;
    text = colors.teal;
  }
  return (
    <View style={[styles.priorityBadge, { backgroundColor: bg }]}>
      <Text style={[styles.priorityText, { color: text }]}>{priority}</Text>
    </View>
  );
}

/** One follow-up row. Memoized: re-renders only when its follow-up or its own "saving" state changes. */
const FollowUpRow = memo(function FollowUpRow({
  item,
  saving,
  today,
  onComplete,
}: {
  item: FollowUpDto;
  saving: boolean;
  /** Today's date: "Due today" / "Overdue" change at midnight even when the follow-up does not. */
  today: string;
  onComplete: (id: number) => void;
}) {
  const isOpen = item.status === "PENDING";
  const due = dueLabel(String(item.due_date), !isOpen, today);
  return (
    <View
      style={[
        styles.taskCard,
        { borderLeftColor: PRIORITY_COLOR[item.priority] ?? colors.border },
        !isOpen && styles.taskCardCompleted,
      ]}
    >
      <View style={styles.cardHeader}>
        <View style={styles.cardTitleBox}>
          <Text style={[styles.taskTitle, !isOpen && styles.taskTitleCompleted]} numberOfLines={2}>
            {item.title}
          </Text>
          {item.notes ? (
            <Text style={styles.taskDesc} numberOfLines={2}>
              {item.notes}
            </Text>
          ) : null}
        </View>
        {isOpen ? <PriorityBadge priority={item.priority} /> : (
          <View style={[styles.priorityBadge, { backgroundColor: colors.tealPastel }]}>
            <Text style={[styles.priorityText, { color: colors.teal }]}>{item.status}</Text>
          </View>
        )}
      </View>

      <View style={styles.cardFooter}>
        <View style={styles.metaRow}>
          <View style={styles.customerChip}>
            <Feather name="briefcase" size={12} color={colors.navy} />
            <Text style={styles.customerChipText}>{item.customer_name || item.customer_type}</Text>
          </View>
          <View style={[styles.dateChip, due.overdue && styles.dateChipOverdue]}>
            <Feather name="calendar" size={12} color={due.overdue ? colors.accentRed : colors.textMuted} />
            <Text style={[styles.dateText, due.overdue && styles.dateTextOverdue]}>{due.text}</Text>
          </View>
        </View>
        {isOpen ? (
          <TouchableOpacity
            style={styles.followUpDoneBtn}
            onPress={() => onComplete(item.id)}
            disabled={saving}
            activeOpacity={0.8}
            accessibilityLabel="Mark follow-up done"
          >
            <Feather name="check" size={13} color={colors.surface} />
            <Text style={styles.followUpDoneText}>
              {saving ? "Saving..." : "Mark done"}
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
});

/** One task row. Memoized: re-renders only when its task (or the view / signed-in user) changes. */
const TaskRow = memo(function TaskRow({
  item,
  view,
  currentUserId,
  today,
  onOpen,
}: {
  item: TaskDto;
  view: TaskView;
  currentUserId: number | undefined;
  /** Today's date: "Due today" / "Overdue" change at midnight even when the task does not. */
  today: string;
  onOpen: (task: TaskDto) => void;
}) {
  const isCompleted = item.status === "COMPLETED" || item.status === "CANCELLED";
  const hint = nextStepHint(item.status, item.assigned_to_id === currentUserId);
  return (
    <TouchableOpacity
      style={[
        styles.taskCard,
        { borderLeftColor: PRIORITY_COLOR[item.priority] ?? colors.border },
        isCompleted && styles.taskCardCompleted,
      ]}
      activeOpacity={0.75}
      onPress={() => onOpen(item)}
    >
      <View style={styles.cardHeader}>
        <View style={styles.cardTitleBox}>
          <Text
            style={[styles.taskTitle, isCompleted && styles.taskTitleCompleted]}
            numberOfLines={2}
          >
            {item.title}
          </Text>
          {item.description ? (
            <Text style={styles.taskDesc} numberOfLines={2}>
              {item.description}
            </Text>
          ) : null}
          {view === "assigned" ? (
            <Text style={styles.taskDesc} numberOfLines={1}>
              To: {item.assigned_to_name ?? "—"}
              {item.assigned_to_code ? ` (${item.assigned_to_code})` : ""}
            </Text>
          ) : item.created_by_name ? (
            <Text style={styles.taskDesc} numberOfLines={1}>
              From: {item.created_by_name}
            </Text>
          ) : null}
        </View>

        <PriorityBadge priority={item.priority} />
      </View>

      <View style={styles.cardFooter}>
        <View style={styles.metaRow}>
          <View style={styles.customerChip}>
            <Text style={styles.customerChipText}>{statusLabel(item.status)}</Text>
          </View>

          {(() => {
            const due = dueLabel(String(item.due_date), isCompleted || item.status === "SUBMITTED", today);
            return (
              <View style={[styles.dateChip, due.overdue && styles.dateChipOverdue]}>
                <Feather name="calendar" size={12} color={due.overdue ? colors.accentRed : colors.textMuted} />
                <Text style={[styles.dateText, due.overdue && styles.dateTextOverdue]}>{due.text}</Text>
              </View>
            );
          })()}
        </View>

        {hint ? (
          <Text style={styles.commentCountText} numberOfLines={1}>
            {hint}
          </Text>
        ) : (
          <View style={styles.commentCount}>
            <Feather name="message-square" size={13} color={colors.textMuted} />
            <Text style={styles.commentCountText}>{item.comments_count || 0}</Text>
          </View>
        )}
      </View>
    </TouchableOpacity>
  );
});

export const TasksListScreen: React.FC = () => {
  const role = String(useAuthStore((s) => s.user?.role) ?? "").toUpperCase();
  const currentUserId = useAuthStore((s) => s.user?.id);
  const isAdmin = ADMIN_ROLES.includes(role);
  const canAssign = isAdmin || role === "MANAGER"; // the server checks who each one may assign to
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const [view, setView] = useState<TaskView>("mine");
  const [activeTab, setActiveTab] = useState<TabFilter>("OPEN");
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedPriority, setSelectedPriority] = useState<string | null>(null);
  const [completingFollowUpId, setCompletingFollowUpId] = useState<number | null>(null);

  // Modals
  const [selectedTaskId, setSelectedTaskId] = useState<number | null>(null);
  const [isFormVisible, setIsFormVisible] = useState<boolean>(false);
  const [isNotifsVisible, setIsNotifsVisible] = useState<boolean>(false);

  // Each part of the screen is its own cached query: changing the tab, priority or search re-reads only the task
  // list (the counters, the bell and the follow-ups are not downloaded again). Coming back shows the last data at
  // once; stale data (older than 30 s, or after a submit anywhere in the app) is re-read on focus.
  const summaryKey = ["tasks", "summary", view] as const;
  const summaryQuery = useQuery({
    queryKey: summaryKey,
    queryFn: () => tasksApi.getSummary(view === "mine" ? "mine" : undefined),
    ...screenQuery,
  });
  const notifsQuery = useQuery({ queryKey: NOTIFICATION_SUMMARY_KEY, queryFn: () => notificationsApi.getSummary(), ...screenQuery });
  const followUpsQuery = useQuery({ queryKey: FOLLOW_UPS_KEY, queryFn: loadFollowUps, ...screenQuery });

  const trimmedSearch = searchQuery.trim();
  const tasksKey = ["tasks", "list", view, activeTab, selectedPriority, trimmedSearch] as const;
  const tasksQuery = useQuery({
    queryKey: tasksKey,
    queryFn: () => {
      const params: Parameters<typeof tasksApi.list>[0] = { view, limit: 200 };
      if (activeTab === "OVERDUE") params.overdue_only = true;
      else if (activeTab === "REVIEW") params.awaiting_my_review = true;
      else if (activeTab !== "ALL") params.status = activeTab;

      if (selectedPriority) params.priority = selectedPriority;
      if (trimmedSearch) params.search = trimmedSearch;
      return tasksApi.list(params);
    },
    enabled: activeTab !== "FOLLOW_UPS", // the follow-up list is its own query
    ...screenQuery,
    // While a new search loads, keep the same list's previous results instead of a skeleton.
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[2] === view && previousQuery?.queryKey[3] === activeTab ? previous : undefined,
  });
  useEffect(() => {
    if (tasksQuery.error) console.error("Error loading tasks:", tasksQuery.error);
  }, [tasksQuery.error]);
  useRefetchStaleOnFocus([summaryKey, NOTIFICATION_SUMMARY_KEY, FOLLOW_UPS_KEY, tasksKey]);

  const summary: TaskSummaryDto | null = summaryQuery.data ?? null;
  const unreadNotifsCount = notifsQuery.data?.unread_count ?? 0;
  const followUps = followUpsQuery.data?.rows ?? [];
  const followUpsError = followUpsQuery.data?.error ?? null;
  const tasks: TaskDto[] = tasksQuery.data ?? [];
  const isLoading = activeTab === "FOLLOW_UPS" ? followUpsQuery.isPending : tasksQuery.isPending;

  const { refetch: refetchSummary } = summaryQuery;
  const { refetch: refetchNotifs } = notifsQuery;
  const { refetch: refetchFollowUps } = followUpsQuery;
  const { refetch: refetchTasks } = tasksQuery;
  const loadData = useCallback(async () => {
    await Promise.all([
      refetchSummary(),
      refetchNotifs(),
      refetchFollowUps(),
      activeTab === "FOLLOW_UPS" ? Promise.resolve() : refetchTasks(),
    ]);
  }, [activeTab, refetchSummary, refetchNotifs, refetchFollowUps, refetchTasks]);

  const handleRefresh = () => {
    setIsRefreshing(true);
    loadData().finally(() => setIsRefreshing(false));
  };

  // A TASK notification opens its task here (route param from the notification list)
  const openTaskId: number | undefined = route?.params?.openTaskId;
  useEffect(() => {
    if (openTaskId) {
      setSelectedTaskId(openTaskId);
      navigation.setParams?.({ openTaskId: undefined });
    }
  }, [openTaskId, navigation]);

  const refreshSummary = () => refetchSummary();

  const handleCompleteFollowUp = useCallback(async (id: number) => {
    setCompletingFollowUpId(id);
    try {
      const updated = await dcrApi.completeFollowUp(id);
      queryClient.setQueryData<FollowUpsResult>(FOLLOW_UPS_KEY, (prev) =>
        prev ? { ...prev, rows: prev.rows.map((f) => (f.id === id ? updated : f)) } : prev
      );
    } catch (err) {
      AppAlert.alert("Could not update", getApiErrorMessage(err, "Please try again."));
    } finally {
      setCompletingFollowUpId(null);
    }
  }, []);

  const pendingFollowUps = followUps.filter((f) => f.status === "PENDING").length;
  const shownFollowUps = followUps
    .filter((f) => {
      const q = searchQuery.trim().toLowerCase();
      return !q || [f.title, f.notes, f.customer_name].some((v) => (v || "").toLowerCase().includes(q));
    })
    // open ones first (earliest due first), then the done/cancelled ones
    .sort((a, b) =>
      a.status === b.status
        ? String(a.due_date).localeCompare(String(b.due_date))
        : a.status === "PENDING"
          ? -1
          : b.status === "PENDING"
            ? 1
            : 0,
    );

  const openDetail = useCallback((task: TaskDto) => setSelectedTaskId(task.id), []);
  const today = todayIso(); // read on every screen render, like the rows did before they were memoized
  const renderFollowUpItem = useCallback(
    ({ item }: { item: FollowUpDto }) => (
      <FollowUpRow item={item} saving={completingFollowUpId === item.id} today={today} onComplete={handleCompleteFollowUp} />
    ),
    [completingFollowUpId, today, handleCompleteFollowUp]
  );
  const renderTaskItem = useCallback(
    ({ item }: { item: TaskDto }) => (
      <TaskRow item={item} view={view} currentUserId={currentUserId} today={today} onOpen={openDetail} />
    ),
    [view, currentUserId, today, openDetail]
  );

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <ScreenHeader
        title="Tasks"
        subtitle={canAssign ? "Your tasks and the tasks you assigned" : "Tasks assigned to you"}
        variant="navy"
        onBack={navigation?.canGoBack && navigation.canGoBack() ? () => navigation.goBack() : undefined}
        rightElement={
          <TouchableOpacity
            style={styles.notifIconContainer}
            onPress={() => setIsNotifsVisible(true)}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityLabel="Notifications"
          >
            <Feather name="bell" size={20} color={colors.surface} />
            {unreadNotifsCount > 0 ? (
              <View style={styles.notifBadge}>
                <Text style={styles.notifBadgeText}>
                  {unreadNotifsCount > 99 ? "99+" : unreadNotifsCount}
                </Text>
              </View>
            ) : null}
          </TouchableOpacity>
        }
      />

      {/* Summary hero (tiles also act as quick filters) */}
      <View style={styles.hero}>
        <View style={styles.heroTop}>
          <View>
            <Text style={styles.heroKicker}>{view === "mine" ? "MY TASKS" : "ASSIGNED BY ME / MY TEAM"}</Text>
            <Text style={styles.heroTitle}>
              {(summary?.today_count ?? 0) === 0
                ? "Nothing due today"
                : `${summary?.today_count} due today`}
            </Text>
          </View>
          <View style={styles.heroIcon}>
            <Feather name="check-square" size={22} color={colors.surface} />
          </View>
        </View>
        <View style={styles.heroTiles}>
          {(
            [
              { key: "PENDING" as const, label: "Not started", count: summary?.pending_count ?? 0 },
              { key: "IN_PROGRESS" as const, label: "In progress", count: summary?.in_progress_count ?? 0 },
              { key: "OVERDUE" as const, label: "Overdue", count: summary?.overdue_count ?? 0 },
            ]
          ).map((tile) => (
            <TouchableOpacity
              key={tile.key}
              style={[
                styles.heroTile,
                activeTab === tile.key && styles.heroTileActive,
                tile.key === "OVERDUE" && tile.count > 0 && styles.heroTileOverdue,
              ]}
              onPress={() => setActiveTab(tile.key)}
              activeOpacity={0.8}
              accessibilityLabel={`${tile.label}: ${tile.count}`}
            >
              <Text style={styles.heroTileCount}>{tile.count}</Text>
              <Text style={styles.heroTileLabel}>{tile.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
        {canAssign ? (
          <View style={styles.viewToggle}>
            {(
              [
                { key: "mine" as const, label: "My Tasks" },
                { key: "assigned" as const, label: "Assigned Tasks" },
              ]
            ).map((v) => (
              <TouchableOpacity
                key={v.key}
                style={[styles.viewBtn, view === v.key && styles.viewBtnOn]}
                onPress={() => {
                  setView(v.key);
                  if (activeTab === "FOLLOW_UPS" && v.key === "assigned") setActiveTab("OPEN");
                }}
                accessibilityLabel={v.label}
              >
                <Text style={[styles.viewBtnText, view === v.key && styles.viewBtnTextOn]}>{v.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : null}
      </View>

      {/* Filter chips */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.chipScroll}
        contentContainerStyle={styles.chipRow}
      >
        {(
          [
            { key: "OPEN" as const, label: "Open" },
            { key: "PENDING" as const, label: "Pending" },
            { key: "IN_PROGRESS" as const, label: "In Progress" },
            { key: "SUBMITTED" as const, label: "Submitted" },
            { key: "OVERDUE" as const, label: "Overdue" },
            { key: "COMPLETED" as const, label: "Completed" },
            { key: "ALL" as const, label: "All" },
            ...(canAssign && view === "assigned"
              ? [{ key: "REVIEW" as const, label: `To review${summary?.awaiting_my_review_count ? ` (${summary.awaiting_my_review_count})` : ""}` }]
              : []),
            ...(view === "mine"
              ? [{ key: "FOLLOW_UPS" as const, label: `Follow-ups${pendingFollowUps > 0 ? ` (${pendingFollowUps})` : ""}` }]
              : []),
          ]
        ).map((c) => {
          const on = activeTab === c.key;
          return (
            <TouchableOpacity
              key={c.key}
              style={[styles.filterChip, on && styles.filterChipOn]}
              onPress={() => setActiveTab(c.key)}
              activeOpacity={0.8}
            >
              <Text style={[styles.filterChipText, on && styles.filterChipTextOn]}>{c.label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Search Bar */}
      <View style={styles.searchBarContainer}>
        <View style={styles.searchInputWrapper}>
          <Feather name="search" size={17} color={colors.textMuted} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search tasks, doctors, shops..."
            placeholderTextColor={colors.textFaint}
            value={searchQuery}
            onChangeText={setSearchQuery}
            returnKeyType="search"
          />
          {searchQuery ? (
            <TouchableOpacity onPress={() => setSearchQuery("")} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Feather name="x-circle" size={16} color={colors.textMuted} />
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      {/* Task List */}
      {isLoading ? (
        <ScreenSkeleton variant="cards" rows={4} label="Loading tasks" />
      ) : activeTab === "FOLLOW_UPS" ? (
        <FlatList
          data={followUpsError ? [] : shownFollowUps}
          keyExtractor={(item) => `fu-${item.id}`}
          renderItem={renderFollowUpItem}
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          windowSize={7}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={isRefreshing} onRefresh={handleRefresh} tintColor={colors.navy} />
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <View style={styles.emptyIconCircle}>
                <Feather name={followUpsError ? "wifi-off" : "clock"} size={32} color={colors.teal} />
              </View>
              <Text style={styles.emptyTitle}>
                {followUpsError ? "Follow-ups not loaded" : "No follow-ups"}
              </Text>
              <Text style={styles.emptySubtitle}>
                {followUpsError
                  ? `${followUpsError} Pull down to try again.`
                  : "When you tick \"follow-up required\" while recording a visit, the follow-up appears here."}
              </Text>
            </View>
          }
        />
      ) : (
        <FlatList
          data={tasks}
          keyExtractor={(item) => item.id.toString()}
          renderItem={renderTaskItem}
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          windowSize={7}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={handleRefresh}
              tintColor={colors.navy}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <View style={styles.emptyIconCircle}>
                <Feather name="check-square" size={32} color={colors.teal} />
              </View>
              <Text style={styles.emptyTitle}>No tasks found</Text>
              <Text style={styles.emptySubtitle}>
                {activeTab === "OVERDUE"
                  ? "No overdue tasks. Your schedule is up to date!"
                  : view === "assigned"
                  ? "Tasks you assign, and your team's tasks, appear here."
                  : "Tasks assigned to you appear here."}
              </Text>
            </View>
          }
        />
      )}

      {/* Assign a task: Admin (anyone) and Manager (own MRs). MRs cannot assign. */}
      {canAssign ? (
        <TouchableOpacity
          style={styles.fab}
          activeOpacity={0.85}
          onPress={() => setIsFormVisible(true)}
          accessibilityLabel="Assign task"
        >
          <Feather name="plus" size={26} color={colors.surface} />
        </TouchableOpacity>
      ) : null}

      {/* Modals */}
      <TaskDetailModal
        visible={selectedTaskId !== null}
        taskId={selectedTaskId}
        onClose={() => setSelectedTaskId(null)}
        onTaskUpdated={(updated) => {
          queryClient.setQueriesData<TaskDto[]>({ queryKey: ["tasks", "list"] }, (prev) =>
            prev?.map((t) => (t.id === updated.id ? updated : t))
          );
          void refreshSummary();
        }}
      />

      <TaskFormModal
        visible={isFormVisible}
        isAdmin={isAdmin}
        onClose={() => setIsFormVisible(false)}
        onTaskCreated={() => {
          setIsFormVisible(false);
          loadData();
        }}
      />

      <NotificationsModal
        visible={isNotifsVisible}
        onClose={() => {
          setIsNotifsVisible(false);
          void refetchNotifs();
        }}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  notifIconContainer: {
    width: 36,
    height: 36,
    borderRadius: radii.full,
    backgroundColor: "rgba(255, 255, 255, 0.15)",
    alignItems: "center",
    justifyContent: "center",
  },
  notifBadge: {
    position: "absolute",
    top: 2,
    right: 2,
    backgroundColor: colors.accentRed,
    borderRadius: radii.full,
    minWidth: 16,
    height: 16,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 3,
  },
  notifBadgeText: {
    color: colors.surface,
    fontSize: 9,
    fontWeight: "700",
  },
  hero: {
    backgroundColor: colors.navy,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.lg,
    paddingTop: spacing.xs,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
  },
  heroTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  heroKicker: { fontSize: 11, fontWeight: "800", letterSpacing: 1, color: "rgba(255,255,255,0.65)" },
  heroTitle: { fontSize: 22, fontWeight: "800", color: colors.surface, marginTop: 2 },
  heroIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(255,255,255,0.15)",
    alignItems: "center",
    justifyContent: "center",
  },
  heroTiles: { flexDirection: "row", gap: 10, marginTop: spacing.md },
  heroTile: {
    flex: 1,
    borderRadius: radii.lg,
    paddingVertical: 10,
    paddingHorizontal: 12,
    backgroundColor: "rgba(255,255,255,0.12)",
    borderWidth: 1,
    borderColor: "transparent",
  },
  heroTileActive: { borderColor: "rgba(255,255,255,0.8)", backgroundColor: "rgba(255,255,255,0.2)" },
  heroTileOverdue: { backgroundColor: "rgba(229,51,63,0.35)" },
  heroTileCount: { fontSize: 22, fontWeight: "800", color: colors.surface },
  heroTileLabel: { fontSize: 12, fontWeight: "600", color: "rgba(255,255,255,0.85)" },
  viewToggle: {
    flexDirection: "row",
    marginTop: spacing.md,
    backgroundColor: "rgba(255,255,255,0.12)",
    borderRadius: radii.full,
    padding: 3,
  },
  viewBtn: { flex: 1, paddingVertical: 8, borderRadius: radii.full, alignItems: "center" },
  viewBtnOn: { backgroundColor: colors.surface },
  viewBtnText: { fontSize: 13, fontWeight: "700", color: "rgba(255,255,255,0.85)" },
  viewBtnTextOn: { color: colors.navy },
  chipScroll: { flexGrow: 0 },
  chipRow: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, gap: 8 },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  filterChipOn: { backgroundColor: colors.brandBlue, borderColor: colors.brandBlue },
  filterChipText: { fontSize: 13, fontWeight: "700", color: colors.textMuted },
  filterChipTextOn: { color: colors.surface },
  tabsContainer: {
    flexDirection: "row",
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    gap: 6,
  },
  tabPill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 8,
    borderRadius: radii.md,
    backgroundColor: colors.background,
    gap: 4,
  },
  tabPillActive: {
    backgroundColor: colors.bluePastel,
  },
  tabPillOverdue: {
    backgroundColor: colors.dangerPastel,
  },
  tabLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.textMuted,
  },
  tabLabelActive: {
    color: colors.brandBlue,
    fontWeight: "700",
  },
  tabLabelOverdue: {
    color: colors.accentRed,
  },
  tabCountBadge: {
    backgroundColor: colors.border,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: radii.full,
  },
  tabCountBadgeActive: {
    backgroundColor: colors.brandBlue,
  },
  tabCountBadgeOverdue: {
    backgroundColor: colors.accentRed,
  },
  tabCountText: {
    fontSize: 10,
    fontWeight: "700",
    color: colors.textMuted,
  },
  tabCountTextActive: {
    color: colors.surface,
  },
  tabCountTextOverdue: {
    color: colors.surface,
  },
  searchBarContainer: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
  },
  searchInputWrapper: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.md,
    height: 44,
    gap: spacing.sm,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: colors.textInk,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    gap: 12,
  },
  loadingText: {
    fontSize: 14,
    color: colors.textMuted,
  },
  followUpDoneBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.teal,
    borderRadius: radii.full,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  followUpDoneText: {
    fontSize: 11,
    fontWeight: "700",
    color: colors.surface,
  },
  listContent: {
    padding: spacing.md,
    paddingBottom: 90,
  },
  taskCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.md,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderLeftWidth: 5,
    ...shadows.sm,
  },
  taskCardCompleted: {
    opacity: 0.6,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
  },
  cardTitleBox: {
    flex: 1,
  },
  taskTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: colors.textInk,
    lineHeight: 20,
  },
  taskTitleCompleted: {
    textDecorationLine: "line-through",
    color: colors.textMuted,
  },
  taskDesc: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 3,
    lineHeight: 16,
  },
  priorityBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.full,
    marginLeft: spacing.xs,
  },
  priorityText: {
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.5,
  },
  cardFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.background,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  customerChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.bluePastel,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.full,
  },
  customerChipText: {
    fontSize: 11,
    fontWeight: "600",
    color: colors.navy,
  },
  dateChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  dateChipOverdue: {
    backgroundColor: colors.accentRedPastel,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.full,
  },
  dateText: {
    fontSize: 12,
    color: colors.textMuted,
    fontWeight: "600",
  },
  dateTextOverdue: {
    color: colors.accentRed,
    fontWeight: "700",
  },
  commentCount: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  commentCountText: {
    fontSize: 11,
    color: colors.textMuted,
    fontWeight: "600",
  },
  emptyContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 60,
    paddingHorizontal: spacing.xl,
  },
  emptyIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.tealPastel,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.md,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: colors.textInk,
  },
  emptySubtitle: {
    fontSize: 13,
    color: colors.textMuted,
    textAlign: "center",
    marginTop: 6,
    lineHeight: 18,
  },
  fab: {
    position: "absolute",
    bottom: 24,
    right: 20,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.navy,
    alignItems: "center",
    justifyContent: "center",
    ...shadows.md,
  },
});
