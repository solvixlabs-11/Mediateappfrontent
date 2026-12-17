import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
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
import { StatusBar } from "expo-status-bar";
import { Feather } from "@expo/vector-icons";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { useAuthStore } from "../../auth/store";
import { meetingsApi, type MeetingDto, type MeetingSummaryDto, type MeetingTypeDto } from "../api/meetingsApi";
import {
  MEETING_STATUS_LABEL,
  MEETING_TYPES,
  availableMeetingActions,
  buildMeetingPayload,
  formatMeetingRange,
  meetingTypeLabel,
  normalizeMeetingStatus,
  type MeetingFormInput,
  type MeetingStatus,
  type MeetingTab,
} from "../utils/meetings";
import { ScreenHeader } from "../../../shared/components/ScreenHeader";
import { EmptyState, ErrorState } from "../../../shared/components/StateViews";
import { ScreenSkeleton } from "../../../shared/components/Skeleton";
import { useToastStore } from "../../../shared/components/Toast";
import { getApiErrorMessage } from "../../../shared/utils/apiError";
import { KeyboardSafeSheet } from "../../../shared/components/KeyboardSafeSheet";
import { colors, radii, shadows, spacing } from "../../../theme";
import { AppAlert } from "../../../shared/components/alert";

const STATUS_TONE: Record<MeetingStatus, { fg: string; bg: string }> = {
  DRAFT: { fg: colors.textMuted, bg: colors.inputBackground },
  APPLIED: { fg: colors.orange, bg: colors.orangePastel },
  APPROVED: { fg: colors.successGreen, bg: colors.successGreenPastel },
  REJECTED: { fg: colors.accentRed, bg: colors.dangerPastel },
};

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function shiftDay(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, m - 1, d + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}

const EMPTY_FORM: MeetingFormInput = {
  agenda: "",
  meetingType: "CYCLE_MEETING",
  date: "",
  startTime: "10:00",
  endTime: "11:00",
  location: "",
  remarks: "",
  details: {},
};

export function MeetingsScreen() {
  const navigation = useNavigation<any>();
  const showToast = useToastStore((s) => s.showToast);
  const user = useAuthStore((s) => s.user);
  const role = (user?.role || "").toUpperCase();
  const userId = Number(user?.id ?? 0);
  const canReview = role === "ADMIN" || role === "ERP ADMIN" || role === "MANAGER";

  const [tab, setTab] = useState<MeetingTab>("ALL");
  const [search, setSearch] = useState("");
  const [meetings, setMeetings] = useState<MeetingDto[]>([]);
  const [summary, setSummary] = useState<MeetingSummaryDto | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [form, setForm] = useState<MeetingFormInput>(EMPTY_FORM);
  const [formErrors, setFormErrors] = useState<Partial<Record<keyof MeetingFormInput, string>>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [types, setTypes] = useState<MeetingTypeDto[]>([]);
  const [detailErrors, setDetailErrors] = useState<Record<string, string>>({});

  const [rejecting, setRejecting] = useState<MeetingDto | null>(null);
  const [rejectRemarks, setRejectRemarks] = useState("");

  const load = useCallback(async () => {
    try {
      const [list, sum] = await Promise.all([meetingsApi.list(tab, search), meetingsApi.getSummary()]);
      setMeetings(list);
      setSummary(sum);
      setError(null);
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not load meetings."));
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [tab, search]);

  // Reload when the tab changes, and (debounced) while searching
  useEffect(() => {
    setIsLoading(true);
    const handle = setTimeout(() => void load(), search ? 350 : 0);
    return () => clearTimeout(handle);
  }, [load, search]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  useEffect(() => {
    meetingsApi.getTypes().then(setTypes).catch(() => setTypes([]));
  }, []);

  // Falls back to the original four types if the types call failed; the server still enforces who may create what.
  const creatableTypes = useMemo(
    () =>
      types.length > 0
        ? types.filter((t) => t.can_create)
        : MEETING_TYPES.slice(0, 4).map((t) => ({ ...t, can_create: true, fields: [] })),
    [types],
  );
  const typeFields = useMemo(() => types.find((t) => t.value === form.meetingType)?.fields ?? [], [types, form.meetingType]);

  const tabs: { key: MeetingTab; label: string; count?: number }[] = useMemo(
    () => [
      { key: "ALL", label: "All", count: summary?.total },
      { key: "DRAFTS", label: "Drafts", count: summary?.drafts },
      { key: "APPLIED", label: "Applied", count: summary?.applied },
      ...(canReview ? [{ key: "RECEIVED" as MeetingTab, label: "To review", count: summary?.received }] : []),
    ],
    [summary, canReview],
  );

  const openForm = () => {
    setForm({ ...EMPTY_FORM, date: todayIso() });
    setFormErrors({});
    setDetailErrors({});
    setIsFormOpen(true);
  };

  const setField = <K extends keyof MeetingFormInput>(key: K, value: MeetingFormInput[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setFormErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  const save = async (status: "DRAFT" | "APPLIED") => {
    const { payload, errors, detailErrors: dErrors } = buildMeetingPayload(form, status, typeFields);
    if (!payload) {
      setFormErrors(errors);
      setDetailErrors(dErrors);
      return;
    }
    setIsSaving(true);
    try {
      await meetingsApi.create(payload);
      showToast(status === "APPLIED" ? "Meeting sent for approval" : "Draft saved", "success");
      setIsFormOpen(false);
      await load();
    } catch (err) {
      AppAlert.alert("Could not save meeting", getApiErrorMessage(err, "Please check the details and try again."));
    } finally {
      setIsSaving(false);
    }
  };

  const runAction = async (item: MeetingDto, action: () => Promise<unknown>, success: string) => {
    setBusyId(item.id);
    try {
      await action();
      showToast(success, "success");
    } catch (err) {
      AppAlert.alert("Action failed", getApiErrorMessage(err, "Please try again."));
    } finally {
      setBusyId(null);
      await load();
    }
  };

  const confirmSubmit = (item: MeetingDto) =>
    AppAlert.alert("Submit for approval?", `"${item.agenda}" will be sent for review.`, [
      { text: "Cancel", style: "cancel" },
      { text: "Submit", onPress: () => void runAction(item, () => meetingsApi.submit(item.id), "Meeting submitted") },
    ]);

  const confirmApprove = (item: MeetingDto) =>
    AppAlert.alert("Approve meeting?", `"${item.agenda}"`, [
      { text: "Cancel", style: "cancel" },
      { text: "Approve", onPress: () => void runAction(item, () => meetingsApi.decide(item.id, "approve"), "Meeting approved") },
    ]);

  const submitRejection = () => {
    const item = rejecting;
    if (!item) return;
    if (!rejectRemarks.trim()) {
      AppAlert.alert("Reason required", "Please add a short reason for rejecting this meeting.");
      return;
    }
    const remarks = rejectRemarks;
    setRejecting(null);
    setRejectRemarks("");
    void runAction(item, () => meetingsApi.decide(item.id, "reject", remarks), "Meeting rejected");
  };

  const renderItem = ({ item }: { item: MeetingDto }) => {
    const status = normalizeMeetingStatus(item.status);
    const tone = STATUS_TONE[status];
    const actions = availableMeetingActions({
      status: item.status,
      createdById: item.created_by_id,
      currentUserId: userId,
      role,
    });
    const busy = busyId === item.id;

    return (
      <View style={styles.card}>
        <View style={styles.cardTop}>
          <View style={styles.typeChip}>
            <Text style={styles.typeChipText}>{meetingTypeLabel(item.meeting_type)}</Text>
          </View>
          <View style={[styles.statusChip, { backgroundColor: tone.bg }]}>
            <Text style={[styles.statusChipText, { color: tone.fg }]}>{MEETING_STATUS_LABEL[status]}</Text>
          </View>
        </View>

        <Text style={styles.agenda} numberOfLines={3}>
          {item.agenda}
        </Text>

        <View style={styles.metaRow}>
          <Feather name="clock" size={14} color={colors.textFaint} />
          <Text style={styles.metaText}>{formatMeetingRange(item.start_date, item.end_date)}</Text>
        </View>
        {!!item.location && (
          <View style={styles.metaRow}>
            <Feather name="map-pin" size={14} color={colors.textFaint} />
            <Text style={styles.metaText} numberOfLines={1}>
              {item.location}
            </Text>
          </View>
        )}
        <View style={styles.metaRow}>
          <Feather name="user" size={14} color={colors.textFaint} />
          <Text style={styles.metaText} numberOfLines={1}>
            {item.created_by_id === userId ? "Created by you" : `By ${item.created_by_name ?? "a colleague"}`}
            {item.organiser_name && item.organiser_id !== item.created_by_id ? ` · Organiser ${item.organiser_name}` : ""}
          </Text>
        </View>
        {(types.find((t) => t.value === item.meeting_type)?.fields ?? [])
          .filter((f) => item.details?.[f.key] !== undefined)
          .map((f) => (
            <Text key={f.key} style={styles.detailText}>
              <Text style={styles.detailLabel}>{f.label}: </Text>
              {String(item.details?.[f.key])}
            </Text>
          ))}
        {!!item.remarks && (
          <Text style={styles.remarks} numberOfLines={3}>
            “{item.remarks}”
          </Text>
        )}

        {(actions.submit || actions.decide) && (
          <View style={styles.actionsRow}>
            {busy ? (
              <ActivityIndicator color={colors.navy} />
            ) : (
              <>
                {actions.submit && (
                  <TouchableOpacity
                    style={[styles.btn, styles.btnPrimary]}
                    onPress={() => confirmSubmit(item)}
                    accessibilityRole="button"
                    accessibilityLabel={`Submit ${item.agenda} for approval`}
                  >
                    <Feather name="send" size={14} color={colors.textLight} />
                    <Text style={styles.btnPrimaryText}>Submit</Text>
                  </TouchableOpacity>
                )}
                {actions.decide && (
                  <>
                    <TouchableOpacity
                      style={[styles.btn, styles.btnDanger]}
                      onPress={() => {
                        setRejectRemarks("");
                        setRejecting(item);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Reject ${item.agenda}`}
                    >
                      <Feather name="x" size={14} color={colors.accentRed} />
                      <Text style={styles.btnDangerText}>Reject</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.btn, styles.btnPrimary]}
                      onPress={() => confirmApprove(item)}
                      accessibilityRole="button"
                      accessibilityLabel={`Approve ${item.agenda}`}
                    >
                      <Feather name="check" size={14} color={colors.textLight} />
                      <Text style={styles.btnPrimaryText}>Approve</Text>
                    </TouchableOpacity>
                  </>
                )}
              </>
            )}
          </View>
        )}
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <StatusBar style="light" />
      <ScreenHeader
        title="Meetings"
        subtitle="Plan, submit and review field meetings"
        variant="navy"
        onBack={navigation?.canGoBack?.() ? () => navigation.goBack() : undefined}
        rightElement={
          <TouchableOpacity style={styles.addBtn} onPress={openForm} accessibilityRole="button" accessibilityLabel="Schedule a meeting">
            <Feather name="plus" size={20} color={colors.textLight} />
          </TouchableOpacity>
        }
      />

      <View style={styles.body}>
        <View style={styles.searchBar}>
          <Feather name="search" size={16} color={colors.textFaint} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search by agenda"
            placeholderTextColor={colors.textFaint}
            value={search}
            onChangeText={setSearch}
            returnKeyType="search"
            accessibilityLabel="Search meetings"
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => setSearch("")} accessibilityRole="button" accessibilityLabel="Clear search">
              <Feather name="x-circle" size={16} color={colors.textFaint} />
            </TouchableOpacity>
          )}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabRow}>
          {tabs.map((t) => {
            const active = tab === t.key;
            return (
              <TouchableOpacity
                key={t.key}
                style={[styles.tab, active && styles.tabActive]}
                onPress={() => setTab(t.key)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.tabText, active && styles.tabTextActive]}>
                  {t.label}
                  {t.count !== undefined ? ` ${t.count}` : ""}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {isLoading && meetings.length === 0 ? (
          <ScreenSkeleton variant="cards" rows={4} label="Loading meetings" />
        ) : error && meetings.length === 0 ? (
          <ErrorState title="Unable to load meetings" message={error} onRetry={() => void load()} />
        ) : (
          <FlatList
            data={meetings}
            keyExtractor={(m) => String(m.id)}
            renderItem={renderItem}
            contentContainerStyle={styles.listContent}
            refreshControl={
              <RefreshControl
                refreshing={isRefreshing}
                onRefresh={() => {
                  setIsRefreshing(true);
                  void load();
                }}
                tintColor={colors.navy}
              />
            }
            ListHeaderComponent={
              error ? (
                <View style={styles.banner}>
                  <Feather name="wifi-off" size={14} color={colors.accentRed} />
                  <Text style={styles.bannerText}>{error} Showing the last loaded list.</Text>
                </View>
              ) : undefined
            }
            ListEmptyComponent={
              <EmptyState
                title={search ? "No meetings match" : "No meetings here"}
                message={
                  search
                    ? "Try a different search term."
                    : tab === "RECEIVED"
                      ? "Nothing is waiting for your review."
                      : "Schedule a meeting to see it here."
                }
                actionLabel={search ? "Clear search" : "Schedule meeting"}
                onAction={search ? () => setSearch("") : openForm}
              />
            }
          />
        )}
      </View>

      {/* Create meeting */}
      <KeyboardSafeSheet
        visible={isFormOpen}
        title="Schedule a meeting"
        onClose={() => setIsFormOpen(false)}
        footer={
          <>
              <TouchableOpacity
                style={[styles.btn, styles.btnGhost, isSaving && { opacity: 0.6 }]}
                onPress={() => void save("DRAFT")}
                disabled={isSaving}
                accessibilityRole="button"
              >
                <Text style={styles.btnGhostText}>Save draft</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.btn, styles.btnPrimary, { flex: 1 }, isSaving && { opacity: 0.6 }]}
                onPress={() => void save("APPLIED")}
                disabled={isSaving}
                accessibilityRole="button"
              >
                {isSaving ? <ActivityIndicator color={colors.textLight} /> : <Text style={styles.btnPrimaryText}>Submit for approval</Text>}
              </TouchableOpacity>
          </>
        }
      >
              <Field label="Agenda *" error={formErrors.agenda}>
                <TextInput
                  style={[styles.input, formErrors.agenda && styles.inputError]}
                  value={form.agenda}
                  onChangeText={(v) => setField("agenda", v)}
                  placeholder="What is this meeting about?"
                  placeholderTextColor={colors.textFaint}
                  maxLength={255}
                />
              </Field>

              <Field label="Type">
                <View style={styles.pillRow}>
                  {creatableTypes.map((t) => {
                    const active = form.meetingType === t.value;
                    return (
                      <TouchableOpacity
                        key={t.value}
                        style={[styles.pill, active && styles.pillActive]}
                        onPress={() => {
                          setField("meetingType", t.value);
                          setForm((prev) => ({ ...prev, details: {} }));
                          setDetailErrors({});
                        }}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                      >
                        <Text style={[styles.pillText, active && styles.pillTextActive]}>{t.label}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </Field>

              {typeFields.map((f) => (
                <Field key={f.key} label={`${f.label}${f.required ? " *" : ""}`} error={detailErrors[f.key]}>
                  <TextInput
                    style={[
                      styles.input,
                      f.kind === "textarea" && { height: 80, textAlignVertical: "top" },
                      !!detailErrors[f.key] && styles.inputError,
                    ]}
                    value={form.details?.[f.key] ?? ""}
                    onChangeText={(v) => {
                      setForm((prev) => ({ ...prev, details: { ...prev.details, [f.key]: v } }));
                      setDetailErrors((prev) => ({ ...prev, [f.key]: "" }));
                    }}
                    placeholder={f.placeholder ?? undefined}
                    placeholderTextColor={colors.textFaint}
                    keyboardType={f.kind === "number" ? "number-pad" : "default"}
                    multiline={f.kind === "textarea"}
                    maxLength={f.kind === "number" ? 7 : f.max_length}
                  />
                </Field>
              ))}

              <Field label="Date *" error={formErrors.date}>
                <TextInput
                  style={[styles.input, formErrors.date && styles.inputError]}
                  value={form.date}
                  onChangeText={(v) => setField("date", v)}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor={colors.textFaint}
                  keyboardType="numbers-and-punctuation"
                  maxLength={10}
                />
                <View style={styles.pillRow}>
                  <TouchableOpacity style={styles.pill} onPress={() => setField("date", todayIso())}>
                    <Text style={styles.pillText}>Today</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.pill} onPress={() => setField("date", shiftDay(todayIso(), 1))}>
                    <Text style={styles.pillText}>Tomorrow</Text>
                  </TouchableOpacity>
                </View>
              </Field>

              <View style={styles.twoCol}>
                <View style={{ flex: 1 }}>
                  <Field label="Starts *" error={formErrors.startTime}>
                    <TextInput
                      style={[styles.input, formErrors.startTime && styles.inputError]}
                      value={form.startTime}
                      onChangeText={(v) => setField("startTime", v)}
                      placeholder="10:00"
                      placeholderTextColor={colors.textFaint}
                      keyboardType="numbers-and-punctuation"
                      maxLength={5}
                    />
                  </Field>
                </View>
                <View style={{ flex: 1 }}>
                  <Field label="Ends *" error={formErrors.endTime}>
                    <TextInput
                      style={[styles.input, formErrors.endTime && styles.inputError]}
                      value={form.endTime}
                      onChangeText={(v) => setField("endTime", v)}
                      placeholder="11:00"
                      placeholderTextColor={colors.textFaint}
                      keyboardType="numbers-and-punctuation"
                      maxLength={5}
                    />
                  </Field>
                </View>
              </View>
              <Text style={styles.hint}>Times use the 24-hour clock, e.g. 14:30.</Text>

              <Field label="Location" error={formErrors.location}>
                <TextInput
                  style={styles.input}
                  value={form.location}
                  onChangeText={(v) => setField("location", v)}
                  placeholder="Venue or meeting link"
                  placeholderTextColor={colors.textFaint}
                  maxLength={255}
                />
              </Field>

              <Field label="Notes">
                <TextInput
                  style={[styles.input, { height: 80, textAlignVertical: "top" }]}
                  value={form.remarks}
                  onChangeText={(v) => setField("remarks", v)}
                  placeholder="Optional"
                  placeholderTextColor={colors.textFaint}
                  multiline
                />
              </Field>
      </KeyboardSafeSheet>

      {/* Reject with reason */}
      <Modal visible={!!rejecting} animationType="fade" transparent onRequestClose={() => setRejecting(null)}>
        <View style={[styles.overlay, { justifyContent: "center", padding: spacing.lg }]}>
          <View style={styles.dialog}>
            <Text style={styles.sheetTitle}>Reject meeting</Text>
            <Text style={styles.dialogSub} numberOfLines={2}>
              {rejecting?.agenda}
            </Text>
            <TextInput
              style={[styles.input, { height: 90, textAlignVertical: "top", marginTop: spacing.md }]}
              value={rejectRemarks}
              onChangeText={setRejectRemarks}
              placeholder="Reason (required)"
              placeholderTextColor={colors.textFaint}
              multiline
              autoFocus
            />
            <View style={[styles.sheetFooter, { marginTop: spacing.md }]}>
              <TouchableOpacity style={[styles.btn, styles.btnGhost]} onPress={() => setRejecting(null)} accessibilityRole="button">
                <Text style={styles.btnGhostText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.btn, styles.btnDangerSolid, { flex: 1 }]} onPress={submitRejection} accessibilityRole="button">
                <Text style={styles.btnPrimaryText}>Reject</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {children}
      {!!error && (
        <Text style={styles.errorText} accessibilityRole="alert">
          {error}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.navy },
  body: { flex: 1, backgroundColor: colors.background },
  addBtn: {
    width: 40,
    height: 40,
    borderRadius: radii.full,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.translucentWhite,
  },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    height: 46,
    margin: spacing.lg,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  searchInput: { flex: 1, color: colors.textInk, fontSize: 14, paddingVertical: 0 },
  tabRow: { gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  tab: {
    height: 34,
    paddingHorizontal: 14,
    borderRadius: radii.full,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  tabActive: { backgroundColor: colors.navy, borderColor: colors.navy },
  tabText: { color: colors.textMuted, fontSize: 12.5, fontWeight: "600" },
  tabTextActive: { color: colors.textLight },
  listContent: { padding: spacing.lg, paddingTop: spacing.sm, paddingBottom: 48, gap: spacing.md, flexGrow: 1 },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    padding: spacing.md,
    marginBottom: spacing.sm,
    borderRadius: radii.md,
    backgroundColor: colors.dangerPastel,
  },
  bannerText: { flex: 1, color: colors.accentRed, fontSize: 12.5 },

  card: { padding: spacing.lg, borderRadius: radii.lg, backgroundColor: colors.surface, ...shadows.soft },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: spacing.sm },
  typeChip: { paddingHorizontal: 10, height: 24, borderRadius: radii.full, justifyContent: "center", backgroundColor: colors.bluePastel },
  typeChipText: { color: colors.brandBlue, fontSize: 11.5, fontWeight: "700" },
  statusChip: { paddingHorizontal: 10, height: 24, borderRadius: radii.full, justifyContent: "center" },
  statusChipText: { fontSize: 11.5, fontWeight: "700" },
  agenda: { color: colors.textInk, fontSize: 16, fontWeight: "700", marginBottom: spacing.sm },
  metaRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: 4 },
  metaText: { flex: 1, color: colors.textMuted, fontSize: 13 },
  remarks: { color: colors.textMuted, fontSize: 12.5, fontStyle: "italic", marginTop: spacing.sm },
  detailText: { color: colors.textMuted, fontSize: 13, marginTop: 4 },
  detailLabel: { color: colors.textInk, fontWeight: "700" },
  actionsRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: spacing.sm,
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
  },
  btn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    height: 40,
    paddingHorizontal: 16,
    borderRadius: radii.full,
  },
  btnPrimary: { backgroundColor: colors.navy },
  btnPrimaryText: { color: colors.textLight, fontWeight: "700", fontSize: 13 },
  btnDanger: { backgroundColor: colors.dangerPastel },
  btnDangerText: { color: colors.accentRed, fontWeight: "700", fontSize: 13 },
  btnDangerSolid: { backgroundColor: colors.accentRed },
  btnGhost: { backgroundColor: colors.inputBackground },
  btnGhostText: { color: colors.textInk, fontWeight: "700", fontSize: 13 },

  overlay: { flex: 1, justifyContent: "flex-end", backgroundColor: colors.backdrop },
  sheet: {
    maxHeight: "92%",
    padding: spacing.lg,
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    backgroundColor: colors.surface,
  },
  sheetHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: spacing.md },
  sheetTitle: { color: colors.textInk, fontSize: 17, fontWeight: "800" },
  sheetFooter: { flexDirection: "row", gap: spacing.sm, paddingTop: spacing.md },
  dialog: { padding: spacing.lg, borderRadius: radii.lg, backgroundColor: colors.surface },
  dialogSub: { color: colors.textMuted, fontSize: 13, marginTop: 4 },
  field: { marginBottom: spacing.md },
  label: { color: colors.textInk, fontSize: 12.5, fontWeight: "700", marginBottom: 6 },
  input: {
    minHeight: 46,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.inputBackground,
    color: colors.textInk,
    fontSize: 14,
  },
  inputError: { borderColor: colors.accentRed },
  errorText: { color: colors.accentRed, fontSize: 12, marginTop: 4 },
  hint: { color: colors.textFaint, fontSize: 12, marginBottom: spacing.md, marginTop: -4 },
  twoCol: { flexDirection: "row", gap: spacing.md },
  pillRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginTop: 6 },
  pill: {
    height: 34,
    paddingHorizontal: 14,
    borderRadius: radii.full,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.inputBackground,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pillActive: { backgroundColor: colors.navy, borderColor: colors.navy },
  pillText: { color: colors.textMuted, fontSize: 12.5, fontWeight: "600" },
  pillTextActive: { color: colors.textLight },
});
