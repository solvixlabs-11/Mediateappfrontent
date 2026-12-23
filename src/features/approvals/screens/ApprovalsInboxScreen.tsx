import { getApiErrorMessage, isStaleRequestError } from "../../../shared/utils/apiError";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import {
  ApprovalRequestDto,
  approvalsApi,
} from "../api/approvalsApi";
import { colors, radii, shadows, spacing, typography } from "../../../theme";
import { formatDateIST } from "../../../shared/utils/date";
import { ScreenHeader } from "../../../shared/components/ScreenHeader";
import { useAuthStore } from "../../auth/store";
import { ScreenSkeleton } from "../../../shared/components/Skeleton";
import { AppAlert } from "../../../shared/components/alert";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { LoadMoreFooter } from "../../../shared/components/LoadMoreFooter";
import { appendPage, hasMorePages, nextPageParams } from "../../../shared/utils/paging";
import { screenQuery } from "../../../shared/query/queryClient";
import { useRefetchStaleOnFocus } from "../../../shared/query/useRefetchStaleOnFocus";

const EMPTY_REQUESTS: ApprovalRequestDto[] = [];

export const ApprovalsInboxScreen: React.FC<any> = ({ navigation, route }) => {
  // Opened from a notification: the request to show first (switches to its tab, highlights it, scrolls to it)
  const focusId: number | undefined = route?.params?.focusId;
  const scrollRef = useRef<React.ElementRef<typeof ScrollView>>(null);
  const cardY = useRef<Record<number, number>>({});
  const focusDone = useRef(false);
  const user = useAuthStore((s) => s.user);
  const roleUpper = (user?.role || "").toUpperCase();
  const isAdmin = roleUpper === "ADMIN" || roleUpper === "ERP ADMIN";
  const isManager = roleUpper === "MANAGER";
  const canApprove = isAdmin || isManager;
  // MR and Manager can send their own requests (MR -> their Manager, Manager -> Admin)
  const canAddRequest = !isAdmin;

  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<"PENDING" | "APPROVED" | "REJECTED">("PENDING");
  // A Manager has two lists: requests from their team (to decide) and their own (sent to Admin)
  const [source, setSource] = useState<"TEAM" | "MINE">("TEAM");
  const [isAddOpen, setIsAddOpen] = useState(false);
  const showingMine = !canApprove || (isManager && source === "MINE");

  // Rejection modal state
  const [rejectingItem, setRejectingItem] = useState<ApprovalRequestDto | null>(null);
  const [rejectionComment, setRejectionComment] = useState<string>("");
  const [isProcessing, setIsProcessing] = useState<boolean>(false);

  // Cached per list (team inbox / own requests): coming back shows the last list at once; it is re-read when stale
  // (older than 30 s, or after a decision or any other submit in the app).
  const inboxMode = canApprove && !(isManager && source === "MINE") ? "inbox" : "mine";
  // Separate keys: the team inbox is one plain list, own requests are a paged (infinite) list.
  const inboxKey = ["approvals", inboxMode] as const;
  const teamQuery = useQuery({
    queryKey: ["approvals", "inbox"] as const,
    queryFn: async (): Promise<ApprovalRequestDto[]> => {
      // Pending items and decided history come from separate scopes so history is never empty
      const [pending, history] = await Promise.all([
        approvalsApi.getInbox("PENDING"),
        approvalsApi.getInbox("HISTORY"),
      ]);
      return [...pending, ...history];
    },
    enabled: inboxMode === "inbox",
    ...screenQuery,
  });
  // Own requests: one page at a time, newest first; older ones on "Load more" (P1-10).
  const mineQuery = useInfiniteQuery({
    queryKey: ["approvals", "mine"] as const,
    queryFn: ({ pageParam }) => approvalsApi.getMyRequests(nextPageParams(pageParam)),
    initialPageParam: 0,
    getNextPageParam: (lastPage, pages) =>
      hasMorePages(lastPage) ? pages.reduce((n, p) => n + p.length, 0) : undefined,
    enabled: inboxMode === "mine",
    ...screenQuery,
  });
  const inboxQuery = inboxMode === "inbox" ? teamQuery : mineQuery;
  useRefetchStaleOnFocus([inboxKey]);
  const minePages = mineQuery.data?.pages;
  const requests = useMemo(
    () =>
      inboxMode === "inbox"
        ? teamQuery.data ?? EMPTY_REQUESTS
        : (minePages ?? []).reduce<ApprovalRequestDto[]>((shown, page) => appendPage(shown, page), []),
    [inboxMode, teamQuery.data, minePages]
  );
  // While older own requests are not loaded yet, the tab counts are "at least" counts.
  const moreMine = inboxMode === "mine" && Boolean(mineQuery.hasNextPage);
  const isLoading = inboxQuery.isPending;
  const loadErrorText = showingMine ? "Could not load your requests." : "Could not load approvals inbox.";

  // First load failed (nothing to show): say so, as before. Background re-reads keep the list without an alert.
  useEffect(() => {
    if (inboxQuery.isError && inboxQuery.data === undefined) AppAlert.alert("Error", loadErrorText);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inboxQuery.errorUpdatedAt]);

  const { refetch } = inboxQuery;
  const loadInbox = useCallback(async () => {
    const result = await refetch();
    if (result.isError) AppAlert.alert("Error", loadErrorText);
  }, [refetch, loadErrorText]);

  const onRefresh = () => {
    setIsRefreshing(true);
    loadInbox().finally(() => setIsRefreshing(false));
  };

  const handleApprove = (req: ApprovalRequestDto) => {
    AppAlert.alert(
      "Confirm Approval",
      `Are you sure you want to approve "${req.title}" for ${req.requester_name || "MR"}?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Approve",
          style: "default",
          onPress: async () => {
            setIsProcessing(true);
            try {
              await approvalsApi.processDecision(req.id, {
                decision: "APPROVED",
                comments: "Approved by reporting manager",
              });
              AppAlert.alert("Success", "Request approved successfully.");
              loadInbox();
            } catch (err: any) {
              AppAlert.alert("Approval Failed", getApiErrorMessage(err, "Failed to approve request."));
              if (isStaleRequestError(err)) loadInbox();
            } finally {
              setIsProcessing(false);
            }
          },
        },
      ]
    );
  };

  const submitRejection = async () => {
    if (!rejectingItem) return;
    if (!rejectionComment.trim()) {
      AppAlert.alert("Comment Required", "Please enter a reason/comment for rejecting this request.");
      return;
    }

    setIsProcessing(true);
    try {
      await approvalsApi.processDecision(rejectingItem.id, {
        decision: "REJECTED",
        comments: rejectionComment.trim(),
      });
      AppAlert.alert("Rejected", "Request rejected with your comments.");
      setRejectingItem(null);
      setRejectionComment("");
      loadInbox();
    } catch (err: any) {
      AppAlert.alert("Rejection Failed", getApiErrorMessage(err, "Failed to reject request."));
      if (isStaleRequestError(err)) {
        setRejectingItem(null);
        loadInbox();
      }
    } finally {
      setIsProcessing(false);
    }
  };

  useEffect(() => {
    if (focusId === undefined || focusDone.current || isLoading) return;
    const target = requests.find((r) => r.id === focusId);
    if (!target) return;
    focusDone.current = true;
    setActiveTab(target.status === "PENDING" ? "PENDING" : target.status === "APPROVED" ? "APPROVED" : "REJECTED");
    // after the tab's list has rendered and its cards have been measured
    setTimeout(() => scrollRef.current?.scrollTo({ y: Math.max(0, (cardY.current[focusId] ?? 0) - 12), animated: true }), 350);
  }, [focusId, isLoading, requests]);

  const pendingList = requests.filter((r) => r.status === "PENDING");
  const approvedList = requests.filter((r) => r.status === "APPROVED");
  const rejectedList = requests.filter((r) => r.status === "REJECTED" || r.status === "CANCELLED");
  const displayedList = activeTab === "PENDING" ? pendingList : activeTab === "APPROVED" ? approvedList : rejectedList;

  const startRequest = (route: string) => {
    setIsAddOpen(false);
    navigation.navigate(route as any);
  };

  const getEntityIcon = (type: string) => {
    switch (type) {
      case "LEAVE":
        return { name: "calendar" as const, color: colors.accentRed, bg: colors.dangerPastel };
      case "TOUR_PROGRAM":
        return { name: "map-pin" as const, color: colors.brandBlue, bg: colors.bluePastel };
      default:
        return { name: "file-text" as const, color: colors.teal, bg: colors.tealPastel };
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      {/* Top Header with ScreenHeader */}
      <ScreenHeader
        title={showingMine ? "My Requests" : "Approvals"}
        subtitle={`${pendingList.length} pending request${pendingList.length === 1 ? "" : "s"}`}
        variant="navy"
        onBack={navigation?.canGoBack && navigation.canGoBack() ? () => navigation.goBack() : undefined}
        rightElement={
          <View style={{ flexDirection: "row", gap: 8 }}>
            {canAddRequest && (
              <TouchableOpacity
                style={styles.refreshBtn}
                onPress={() => setIsAddOpen(true)}
                activeOpacity={0.7}
                accessibilityLabel="Add request"
              >
                <Feather name="plus" size={20} color={colors.surface} />
              </TouchableOpacity>
            )}
            {isManager && (
              <TouchableOpacity
                style={styles.refreshBtn}
                onPress={() => navigation.navigate("TeamReview")}
                activeOpacity={0.7}
                accessibilityLabel="Review team visits and attendance"
              >
                <Feather name="check-square" size={18} color={colors.surface} />
              </TouchableOpacity>
            )}
            <TouchableOpacity style={styles.refreshBtn} onPress={onRefresh} activeOpacity={0.7} accessibilityLabel="Refresh list">
              <Feather name="refresh-cw" size={18} color={colors.surface} />
            </TouchableOpacity>
          </View>
        }
      />

      {/* Manager: team requests (to decide) vs the Manager's own requests (to Admin) */}
      {isManager && (
        <View style={styles.sourceRow}>
          {([["TEAM", "Team requests"], ["MINE", "My requests"]] as const).map(([key, label]) => (
            <TouchableOpacity
              key={key}
              style={[styles.sourceChip, source === key && styles.sourceChipActive]}
              onPress={() => {
                setSource(key);
                setActiveTab("PENDING"); // the other list shows from the cache, or a skeleton while it loads
              }}
              activeOpacity={0.8}
            >
              <Text style={[styles.sourceChipText, source === key && styles.sourceChipTextActive]}>{label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {/* Tabs */}
      <View style={styles.tabsContainer}>
        <View style={styles.tabsRow}>
          {([
            ["PENDING", "Pending", `${pendingList.length}${moreMine ? "+" : ""}`],
            ["APPROVED", "Approved", `${approvedList.length}${moreMine ? "+" : ""}`],
            ["REJECTED", "Rejected", `${rejectedList.length}${moreMine ? "+" : ""}`],
          ] as const).map(([key, label, count]) => (
            <TouchableOpacity
              key={key}
              style={[styles.tabButton, activeTab === key && styles.tabButtonActive]}
              onPress={() => setActiveTab(key)}
              activeOpacity={0.8}
            >
              <Text style={[styles.tabButtonText, activeTab === key && styles.tabButtonTextActive]}>{label}</Text>
              <View style={[styles.tabBadge, activeTab === key && styles.tabBadgeActive]}>
                <Text style={[styles.tabBadgeText, activeTab === key && styles.tabBadgeTextActive]}>{count}</Text>
              </View>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {isLoading ? (
        <ScreenSkeleton variant="cards" rows={4} label="Loading requests" />
      ) : (
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.scrollList}
          refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} tintColor={colors.navy} />}
          showsVerticalScrollIndicator={false}
        >
          {displayedList.length === 0 ? (
            <View style={styles.emptyContainer}>
              <View style={styles.emptyIconCircle}>
                <Feather name="check" size={32} color={colors.teal} />
              </View>
              <Text style={styles.emptyTitle}>
                {activeTab === "PENDING"
                  ? showingMine ? "No pending requests" : "Inbox All Clear"
                  : activeTab === "APPROVED" ? "Nothing approved yet" : "Nothing rejected"}
              </Text>
              <Text style={styles.emptySubtitle}>
                {showingMine
                  ? canAddRequest ? "Tap + to send a new request." : "Requests will appear here."
                  : activeTab === "PENDING"
                    ? "You have reviewed all pending tour and leave requests."
                    : "Decided requests will appear here."}
              </Text>
            </View>
          ) : (
            displayedList.map((item) => {
              const iconMeta = getEntityIcon(item.entity_type);
              const isPending = item.status === "PENDING";

              return (
                <View
                  key={item.id}
                  style={[styles.card, item.id === focusId && styles.cardFocused]}
                  onLayout={(e) => {
                    cardY.current[item.id] = e.nativeEvent.layout.y;
                  }}
                >
                  <View style={styles.cardHeader}>
                    <View style={styles.typeBadgeRow}>
                      <View style={[styles.iconCircle, { backgroundColor: iconMeta.bg }]}>
                        <Feather name={iconMeta.name} size={15} color={iconMeta.color} />
                      </View>
                      <Text style={styles.entityTypeText}>{item.entity_type.replace(/_/g, " ")}</Text>
                    </View>

                    <View
                      style={[
                        styles.statusBadge,
                        item.status === "APPROVED"
                          ? styles.statusApproved
                          : item.status === "REJECTED"
                            ? styles.statusRejected
                            : item.status === "CANCELLED"
                              ? styles.statusCancelled
                              : styles.statusPending,
                      ]}
                    >
                      <Text
                        style={[
                          styles.statusBadgeText,
                          item.status === "APPROVED"
                            ? styles.statusApprovedText
                            : item.status === "REJECTED"
                              ? styles.statusRejectedText
                              : item.status === "CANCELLED"
                                ? styles.statusCancelledText
                                : styles.statusPendingText,
                        ]}
                      >
                        {item.status}
                      </Text>
                    </View>
                  </View>

                  <Text style={styles.cardTitle}>{item.title}</Text>

                  {item.details ? (
                    <View style={styles.cardDetailsBox}>
                      <Text style={styles.cardDetails} numberOfLines={3}>
                        {item.details}
                      </Text>
                    </View>
                  ) : null}

                  <View style={styles.cardFooterRow}>
                    <View style={styles.requesterInfo}>
                      <Feather name="user" size={14} color={colors.textMuted} />
                      <Text style={styles.requesterName}>
                        {item.requester_name || `MR #${item.requester_id}`}
                      </Text>
                    </View>
                    <Text style={styles.dateText}>
                      {formatDateIST(item.created_at)}
                    </Text>
                  </View>

                  {/* Actions for Pending Requests (Manager / Admin only) */}
                  {isPending && canApprove && !showingMine && item.requester_id !== user?.id && (
                    <View style={styles.actionButtonsRow}>
                      <TouchableOpacity
                        style={styles.rejectBtn}
                        activeOpacity={0.8}
                        onPress={() => {
                          setRejectingItem(item);
                          setRejectionComment("");
                        }}
                      >
                        <Feather name="x-circle" size={15} color={colors.accentRed} />
                        <Text style={styles.rejectBtnText}>Reject</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={styles.approveBtn}
                        activeOpacity={0.8}
                        onPress={() => handleApprove(item)}
                      >
                        <Feather name="check-circle" size={15} color={colors.surface} />
                        <Text style={styles.approveBtnText}>Approve</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              );
            })
          )}
          <LoadMoreFooter
            visible={moreMine}
            loading={mineQuery.isFetchingNextPage}
            onPress={() => void mineQuery.fetchNextPage()}
          />
        </ScrollView>
      )}

      {/* Add request: choose what to ask for */}
      <Modal visible={isAddOpen} transparent animationType="fade" onRequestClose={() => setIsAddOpen(false)}>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setIsAddOpen(false)}>
          <View style={styles.modalContent}>
            <Text style={styles.addTitle}>Add request</Text>
            <Text style={styles.addSubtitle}>
              {isManager ? "Your request goes to Admin for approval." : "Your request goes to your Manager for approval."}
            </Text>
            <TouchableOpacity style={styles.addOption} activeOpacity={0.8} onPress={() => startRequest("LeaveApply")}>
              <View style={[styles.iconCircle, { backgroundColor: colors.dangerPastel }]}>
                <Feather name="calendar" size={16} color={colors.accentRed} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.addOptionTitle}>Leave request</Text>
                <Text style={styles.addOptionDesc}>Casual, sick or earned leave</Text>
              </View>
              <Feather name="chevron-right" size={18} color={colors.textFaint} />
            </TouchableOpacity>
            <TouchableOpacity style={styles.addOption} activeOpacity={0.8} onPress={() => startRequest("MonthlyTourPlan")}>
              <View style={[styles.iconCircle, { backgroundColor: colors.bluePastel }]}>
                <Feather name="map-pin" size={16} color={colors.brandBlue} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.addOptionTitle}>Monthly tour plan</Text>
                <Text style={styles.addOptionDesc}>Plan your month and submit it for approval</Text>
              </View>
              <Feather name="chevron-right" size={18} color={colors.textFaint} />
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Rejection Modal with Mandatory Comments */}
      <Modal visible={!!rejectingItem} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Reject Request</Text>
              <TouchableOpacity
                onPress={() => setRejectingItem(null)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Feather name="x" size={22} color={colors.textMuted} />
              </TouchableOpacity>
            </View>

            <Text style={styles.modalSubtext}>
              Rejecting &quot;{rejectingItem?.title}&quot;. Please provide feedback for the executive.
            </Text>

            <Text style={styles.inputLabel}>REASON / REMARKS (REQUIRED)</Text>
            <TextInput
              style={styles.commentInput}
              placeholder="e.g. Please attach missing receipts or clarify date..."
              placeholderTextColor={colors.textFaint}
              value={rejectionComment}
              onChangeText={setRejectionComment}
              multiline
              numberOfLines={4}
              textAlignVertical="top"
            />

            <View style={styles.modalFooter}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setRejectingItem(null)}
                disabled={isProcessing}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.confirmRejectBtn}
                onPress={submitRejection}
                disabled={isProcessing}
              >
                {isProcessing ? (
                  <ActivityIndicator size="small" color={colors.surface} />
                ) : (
                  <Text style={styles.confirmRejectBtnText}>Confirm Rejection</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  cardFocused: { borderWidth: 2, borderColor: colors.brandBlue },
  sourceRow: { flexDirection: "row", gap: spacing.sm, paddingHorizontal: spacing.lg, paddingTop: spacing.md, backgroundColor: colors.surface },
  sourceChip: { paddingHorizontal: spacing.lg, paddingVertical: 8, borderRadius: radii.full, backgroundColor: colors.background },
  sourceChipActive: { backgroundColor: colors.navy },
  sourceChipText: { fontSize: 13, color: colors.textMuted, fontWeight: "600" },
  sourceChipTextActive: { color: colors.surface },
  addTitle: { fontSize: 18, fontWeight: "800", color: colors.textPrimary, marginBottom: 4 },
  addSubtitle: { fontSize: 13, color: colors.textMuted, marginBottom: spacing.lg },
  addOption: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.md, borderTopWidth: 1, borderTopColor: colors.border },
  addOptionTitle: { fontSize: 15, fontWeight: "700", color: colors.textPrimary },
  addOptionDesc: { fontSize: 12.5, color: colors.textMuted, marginTop: 2 },
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  refreshBtn: {
    width: 36,
    height: 36,
    borderRadius: radii.full,
    backgroundColor: "rgba(255, 255, 255, 0.15)",
    alignItems: "center",
    justifyContent: "center",
  },
  tabsContainer: {
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  tabsRow: {
    flexDirection: "row",
    backgroundColor: colors.background,
    borderRadius: radii.xl,
    padding: 4,
    gap: 6,
  },
  tabButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 9,
    borderRadius: radii.lg,
  },
  tabButtonActive: {
    backgroundColor: colors.bluePastel,
  },
  tabButtonText: {
    fontSize: 13,
    fontWeight: "600",
    color: colors.textMuted,
  },
  tabButtonTextActive: {
    color: colors.brandBlue,
    fontWeight: "700",
  },
  tabBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radii.full,
    backgroundColor: colors.border,
  },
  tabBadgeActive: {
    backgroundColor: colors.brandBlue,
  },
  tabBadgeText: {
    fontSize: 11,
    fontWeight: "700",
    color: colors.textMuted,
  },
  tabBadgeTextActive: {
    color: colors.surface,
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
  scrollList: {
    padding: spacing.md,
    paddingBottom: 40,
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
  card: {
    backgroundColor: colors.surface,
    borderRadius: 24,
    padding: 16,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.card,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  typeBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  iconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  entityTypeText: {
    fontSize: 11,
    fontWeight: "700",
    color: colors.textInk,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: "700",
  },
  statusPending: {
    backgroundColor: colors.orangePastel,
  },
  statusPendingText: {
    color: colors.orange,
  },
  statusApproved: {
    backgroundColor: colors.tealPastel,
  },
  statusApprovedText: {
    color: colors.teal,
  },
  statusRejected: {
    backgroundColor: colors.dangerPastel,
  },
  statusRejectedText: {
    color: colors.accentRed,
  },
  statusCancelled: {
    backgroundColor: colors.inputBackground,
  },
  statusCancelledText: {
    color: colors.textMuted,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.textInk,
    marginBottom: 4,
  },
  cardDetailsBox: {
    backgroundColor: colors.inputBackground,
    borderRadius: radii.md,
    padding: 10,
    marginTop: 6,
    marginBottom: 8,
  },
  cardDetails: {
    fontSize: 12,
    color: colors.textMuted,
    lineHeight: 18,
  },
  cardFooterRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.background,
  },
  requesterInfo: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  requesterName: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.textInk,
  },
  dateText: {
    fontSize: 12,
    color: colors.textFaint,
  },
  actionButtonsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  rejectBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 12,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: "#FECACA",
    backgroundColor: "#FEF2F2",
  },
  rejectBtnText: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.accentRed,
  },
  approveBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 12,
    borderRadius: radii.lg,
    backgroundColor: colors.navy,
  },
  approveBtnText: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.surface,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(15, 21, 56, 0.6)",
    justifyContent: "center",
    alignItems: "center",
    padding: spacing.lg,
  },
  modalContent: {
    width: "100%",
    backgroundColor: colors.surface,
    borderRadius: radii.xxl,
    padding: spacing.lg,
    ...shadows.lg,
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: colors.textInk,
  },
  modalSubtext: {
    fontSize: 13,
    color: colors.textMuted,
    lineHeight: 18,
    marginBottom: spacing.md,
  },
  inputLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: colors.textMuted,
    letterSpacing: 0.8,
    marginBottom: 6,
  },
  commentInput: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: spacing.md,
    fontSize: 14,
    color: colors.textInk,
    backgroundColor: colors.inputBackground,
    minHeight: 100,
    marginBottom: spacing.lg,
  },
  modalFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 12,
  },
  cancelBtn: {
    paddingVertical: 12,
    paddingHorizontal: 18,
    borderRadius: radii.lg,
  },
  cancelBtnText: {
    fontSize: 14,
    fontWeight: "600",
    color: colors.textMuted,
  },
  confirmRejectBtn: {
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: radii.lg,
    backgroundColor: colors.accentRed,
  },
  confirmRejectBtnText: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.surface,
  },
});
