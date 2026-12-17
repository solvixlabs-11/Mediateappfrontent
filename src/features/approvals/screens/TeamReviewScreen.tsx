import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { colors, radii, spacing } from "../../../theme";
import { ScreenHeader } from "../../../shared/components/ScreenHeader";
import { formatDateIST, formatDateTimeIST } from "../../../shared/utils/date";
import { getApiErrorMessage } from "../../../shared/utils/apiError";
import { attendanceApi, type AttendanceDto } from "../../attendance/api/attendanceApi";
import { dcrApi, type DcrVisitDto } from "../../dcr/api/dcrApi";
import { useAuthStore } from "../../auth/store";
import {
  reviewsApi,
  type ReviewDecision,
  type ReviewEntityType,
} from "../api/reviewsApi";
import { canShowReviewActions, isReviewer, reviewLabel } from "../utils/reviewRules";
import { ScreenSkeleton } from "../../../shared/components/Skeleton";
import { AppAlert } from "../../../shared/components/alert";

type Tab = "VISIT" | "ATTENDANCE";

interface Row {
  id: number;
  ownerId: number;
  title: string;
  subtitle: string;
  detail: string;
  flagged: boolean;
}

function visitRow(v: DcrVisitDto): Row {
  return {
    id: v.id,
    ownerId: v.user_id,
    title: v.customer_name || `${v.customer_type} visit`,
    subtitle: `${v.user_name || `Employee #${v.user_id}`} • ${formatDateTimeIST(v.call_time)}`,
    detail: v.is_geofence_verified
      ? "Inside geofence"
      : `Outside range${v.distance_to_customer_meters != null ? ` (${Math.round(v.distance_to_customer_meters)} m)` : ""}`,
    flagged: v.is_mock_location || !v.is_geofence_verified,
  };
}

function attendanceRow(a: AttendanceDto): Row {
  const out = a.check_out_time ? formatDateTimeIST(a.check_out_time) : "still on field";
  return {
    id: a.id,
    ownerId: a.user_id,
    title: a.user_name || `Employee #${a.user_id}`,
    subtitle: `${formatDateIST(a.date)} • In ${a.check_in_time ? formatDateTimeIST(a.check_in_time) : "—"}`,
    detail: `Out: ${out}`,
    flagged: Boolean(a.check_in_mock_flag || a.check_out_mock_flag),
  };
}

export const TeamReviewScreen: React.FC = () => {
  const navigation = useNavigation<{ canGoBack: () => boolean; goBack: () => void }>();
  const user = useAuthStore((s) => s.user);
  const [tab, setTab] = useState<Tab>("VISIT");
  const [rows, setRows] = useState<Row[]>([]);
  const [decisions, setDecisions] = useState<Record<number, ReviewDecision | null>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [rejecting, setRejecting] = useState<Row | null>(null);
  const [reason, setReason] = useState("");

  const load = useCallback(
    async (which: Tab) => {
      try {
        const list =
          which === "VISIT"
            ? (await dcrApi.listVisits({ limit: 100 })).map(visitRow)
            : (await attendanceApi.getHistory({ limit: 100 })).map(attendanceRow);
        const own = list.filter((r) => r.ownerId !== user?.id);
        setRows(own);
        const statuses = await reviewsApi.statuses(which as ReviewEntityType, own.map((r) => r.id));
        setDecisions(Object.fromEntries(statuses.map((s) => [s.entity_id, s.decision])));
      } catch (err) {
        AppAlert.alert("Could not load", getApiErrorMessage(err, "Please try again."));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [user?.id],
  );

  useEffect(() => {
    setLoading(true);
    setRows([]);
    setDecisions({});
    void load(tab);
  }, [tab, load]);

  const decide = async (row: Row, decision: ReviewDecision, comments?: string) => {
    setBusyId(row.id);
    try {
      await reviewsApi.decide(tab, row.id, decision, comments);
      setDecisions((prev) => ({ ...prev, [row.id]: decision }));
      setRejecting(null);
      setReason("");
    } catch (err) {
      AppAlert.alert("Not saved", getApiErrorMessage(err, "The decision could not be saved."));
    } finally {
      setBusyId(null);
    }
  };

  const pending = useMemo(() => rows.filter((r) => decisions[r.id] === null).length, [rows, decisions]);

  if (!isReviewer(user?.role)) {
    return (
      <SafeAreaView style={styles.container} edges={["top"]}>
        <ScreenHeader title="Team review" variant="navy" />
        <Text style={styles.empty}>Only managers and admins can review submissions.</Text>
      </SafeAreaView>
    );
  }

  const renderItem = ({ item }: { item: Row }) => {
    const decision = decisions[item.id];
    const showActions = canShowReviewActions({
      role: user?.role,
      viewerId: user?.id,
      ownerId: item.ownerId,
      decision,
    });
    const tone =
      decision === "APPROVED" ? styles.badgeOk : decision === "REJECTED" ? styles.badgeBad : styles.badgeWait;
    return (
      <View style={styles.card}>
        <View style={styles.cardTop}>
          <Text style={styles.cardTitle} numberOfLines={1}>
            {item.title}
          </Text>
          <View style={[styles.badge, tone]}>
            <Text style={styles.badgeText}>{reviewLabel(decision)}</Text>
          </View>
        </View>
        <Text style={styles.cardSub}>{item.subtitle}</Text>
        <Text style={[styles.cardDetail, item.flagged && styles.flagged]}>
          {item.flagged ? "⚠ " : ""}
          {item.detail}
        </Text>
        {showActions && (
          <View style={styles.actions}>
            <TouchableOpacity
              style={[styles.btn, styles.approve]}
              disabled={busyId === item.id}
              onPress={() => void decide(item, "APPROVED")}
              accessibilityLabel={`Approve ${item.title}`}
            >
              {busyId === item.id ? (
                <ActivityIndicator color={colors.surface} />
              ) : (
                <Text style={styles.btnText}>Approve</Text>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.btn, styles.reject]}
              disabled={busyId === item.id}
              onPress={() => setRejecting(item)}
              accessibilityLabel={`Reject ${item.title}`}
            >
              <Text style={[styles.btnText, styles.rejectText]}>Reject</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <ScreenHeader
        title="Team review"
        subtitle={`${pending} awaiting your decision`}
        variant="navy"
        onBack={navigation.canGoBack() ? () => navigation.goBack() : undefined}
      />
      <View style={styles.tabs}>
        {(["VISIT", "ATTENDANCE"] as Tab[]).map((t) => (
          <TouchableOpacity
            key={t}
            style={[styles.tab, tab === t && styles.tabActive]}
            onPress={() => setTab(t)}
            accessibilityRole="tab"
          >
            <Text style={[styles.tabText, tab === t && styles.tabTextActive]}>
              {t === "VISIT" ? "Visits" : "Attendance"}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {loading ? (
        <ScreenSkeleton variant="cards" rows={4} label="Loading team submissions" />
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(r) => String(r.id)}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void load(tab);
              }}
            />
          }
          ListEmptyComponent={<Text style={styles.empty}>Nothing to review right now.</Text>}
        />
      )}

      <Modal visible={rejecting !== null} transparent animationType="fade" onRequestClose={() => setRejecting(null)}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.backdrop}>
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>Reject submission</Text>
            <Text style={styles.cardSub}>Tell the MR why (required).</Text>
            <TextInput
              style={styles.input}
              value={reason}
              onChangeText={setReason}
              placeholder="Reason"
              multiline
              maxLength={500}
            />
            <View style={styles.actions}>
              <TouchableOpacity style={[styles.btn, styles.cancel]} onPress={() => setRejecting(null)}>
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.btn, styles.reject, reason.trim().length < 3 && styles.disabled]}
                disabled={reason.trim().length < 3 || busyId !== null}
                onPress={() => rejecting && void decide(rejecting, "REJECTED", reason)}
              >
                <Text style={[styles.btnText, styles.rejectText]}>Reject</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  tabs: { flexDirection: "row", margin: spacing.md, backgroundColor: colors.surface, borderRadius: radii.lg, padding: 4 },
  tab: { flex: 1, paddingVertical: 10, alignItems: "center", borderRadius: radii.md },
  tabActive: { backgroundColor: colors.primary },
  tabText: { color: colors.textMuted, fontWeight: "700" },
  tabTextActive: { color: colors.surface },
  list: { paddingHorizontal: spacing.md, paddingBottom: spacing.xl, gap: spacing.sm },
  card: { backgroundColor: colors.surface, borderRadius: radii.lg, padding: spacing.md, borderWidth: 1, borderColor: colors.border },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  cardTitle: { flex: 1, fontSize: 16, fontWeight: "700", color: colors.textInk },
  cardSub: { marginTop: 4, color: colors.textMuted, fontSize: 13 },
  cardDetail: { marginTop: 4, color: colors.textMuted, fontSize: 13 },
  flagged: { color: colors.danger, fontWeight: "600" },
  badge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  badgeText: { fontSize: 12, fontWeight: "700", color: colors.textInk },
  badgeOk: { backgroundColor: colors.tealPastel },
  badgeBad: { backgroundColor: colors.accentRedPastel },
  badgeWait: { backgroundColor: colors.borderLight },
  actions: { flexDirection: "row", gap: 10, marginTop: spacing.md },
  btn: { flex: 1, paddingVertical: 11, borderRadius: radii.md, alignItems: "center", justifyContent: "center" },
  approve: { backgroundColor: colors.primary },
  reject: { backgroundColor: colors.accentRedPastel, borderWidth: 1, borderColor: colors.danger },
  cancel: { backgroundColor: colors.borderLight },
  disabled: { opacity: 0.5 },
  btnText: { color: colors.surface, fontWeight: "700" },
  rejectText: { color: colors.danger },
  cancelText: { color: colors.textInk, fontWeight: "700" },
  empty: { textAlign: "center", color: colors.textMuted, marginTop: spacing.xl, fontSize: 15 },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "center", padding: spacing.lg },
  sheet: { backgroundColor: colors.surface, borderRadius: 20, padding: spacing.lg },
  sheetTitle: { fontSize: 18, fontWeight: "800", color: colors.textInk },
  input: {
    marginTop: spacing.sm,
    minHeight: 80,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    padding: spacing.sm,
    textAlignVertical: "top",
    color: colors.textInk,
  },
});
