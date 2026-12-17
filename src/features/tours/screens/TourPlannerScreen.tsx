import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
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
import { useNavigation } from "@react-navigation/native";
import { TourProgramDto, toursApi } from "../api/toursApi";
import { colors, radii, shadows, spacing } from "../../../theme";
import { ScreenHeader } from "../../../shared/components/ScreenHeader";
import { KeyboardSafeSheet } from "../../../shared/components/KeyboardSafeSheet";
import {
  addDaysIso,
  formatDateInput,
  inclusiveDays,
  parseIsoDate,
  prettyDate,
  todayIso,
} from "../utils/dates";
import { ScreenSkeleton } from "../../../shared/components/Skeleton";
import { AppAlert } from "../../../shared/components/alert";

type StatusKey = "PENDING" | "APPROVED" | "REJECTED";

const STATUS_STYLE: Record<StatusKey, { bg: string; fg: string; icon: keyof typeof Feather.glyphMap; label: string }> = {
  PENDING: { bg: colors.orangePastel, fg: colors.orange, icon: "clock", label: "Pending" },
  APPROVED: { bg: colors.successGreenPastel, fg: colors.successGreen, icon: "check-circle", label: "Approved" },
  REJECTED: { bg: colors.accentRedPastel, fg: colors.accentRed, icon: "x-circle", label: "Rejected" },
};

function statusOf(raw: string): StatusKey {
  return raw === "APPROVED" || raw === "REJECTED" ? raw : "PENDING";
}

export function TourPlannerScreen() {
  const navigation = useNavigation();
  const [tours, setTours] = useState<TourProgramDto[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [isCreateOpen, setIsCreateOpen] = useState<boolean>(false);

  // Form fields
  const [title, setTitle] = useState<string>("");
  const [startDate, setStartDate] = useState<string>("");
  const [endDate, setEndDate] = useState<string>("");
  const [routeDetails, setRouteDetails] = useState<string>("");
  const [objectives, setObjectives] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [showErrors, setShowErrors] = useState<boolean>(false);

  const loadTours = useCallback(async () => {
    try {
      const data = await toursApi.list();
      setTours(data);
    } catch {
      AppAlert.alert("Error", "Could not load tour programs.");
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadTours();
  }, [loadTours]);

  const counts = useMemo(() => {
    const c: Record<StatusKey, number> = { PENDING: 0, APPROVED: 0, REJECTED: 0 };
    tours.forEach((t) => {
      c[statusOf(t.status)] += 1;
    });
    return c;
  }, [tours]);

  const onRefresh = () => {
    setIsRefreshing(true);
    loadTours();
  };

  // ---- form validation -------------------------------------------------
  const titleError = !title.trim() ? "Enter a tour name" : null;
  const startError = !parseIsoDate(startDate) ? "Use a valid date, YYYY-MM-DD" : null;
  const endError = !parseIsoDate(endDate)
    ? "Use a valid date, YYYY-MM-DD"
    : parseIsoDate(startDate) && inclusiveDays(startDate, endDate) === null
      ? "End date is before the start date"
      : null;
  const days = inclusiveDays(startDate, endDate);

  const resetForm = () => {
    setTitle("");
    setStartDate("");
    setEndDate("");
    setRouteDetails("");
    setObjectives("");
    setShowErrors(false);
  };

  const closeSheet = () => {
    if (isSubmitting) return;
    setIsCreateOpen(false);
  };

  const handleCreateTour = async () => {
    setShowErrors(true);
    if (titleError || startError || endError) return;

    setIsSubmitting(true);
    try {
      await toursApi.create({
        title: title.trim(),
        start_date: startDate.trim(),
        end_date: endDate.trim(),
        route_details: routeDetails.trim() || null,
        objectives: objectives.trim() || null,
      });
      setIsCreateOpen(false);
      resetForm();
      loadTours();
      AppAlert.alert("Submitted", "Your tour program was sent to your manager for approval.");
    } catch (err: any) {
      AppAlert.alert("Submission failed", err?.response?.data?.detail || "Could not submit the tour plan.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const setStartQuick = (offset: number) => {
    const iso = addDaysIso(todayIso(), offset);
    if (iso) setStartDate(iso);
  };
  const setEndQuick = (offset: number) => {
    const base = parseIsoDate(startDate) ? startDate : todayIso();
    const iso = addDaysIso(base, offset);
    if (iso) setEndDate(iso);
  };

  return (
    <SafeAreaView style={styles.screen} edges={["top", "bottom"]}>
      <ScreenHeader
        title="Tour Planner"
        subtitle="Plan field beats & doctor itineraries"
        variant="navy"
        onBack={() => navigation.goBack()}
      />

      {isLoading ? (
        <ScreenSkeleton variant="cards" rows={4} label="Loading tour plans" />
      ) : (
        <ScrollView
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} />}
          showsVerticalScrollIndicator={false}
        >
          {/* Summary */}
          <View style={styles.summaryRow}>
            {(Object.keys(STATUS_STYLE) as StatusKey[]).map((key) => {
              const s = STATUS_STYLE[key];
              return (
                <View key={key} style={[styles.summaryTile, { backgroundColor: s.bg }]}>
                  <Feather name={s.icon} size={16} color={s.fg} />
                  <Text style={[styles.summaryCount, { color: s.fg }]}>{counts[key]}</Text>
                  <Text style={[styles.summaryLabel, { color: s.fg }]} numberOfLines={1}>
                    {s.label}
                  </Text>
                </View>
              );
            })}
          </View>

          {tours.length === 0 ? (
            <View style={styles.empty}>
              <View style={styles.emptyIcon}>
                <Feather name="map" size={30} color={colors.brandBlue} />
              </View>
              <Text style={styles.emptyTitle}>No tour programs yet</Text>
              <Text style={styles.emptyText}>
                Plan the routes and doctors you will cover. Your manager approves it before the tour starts.
              </Text>
            </View>
          ) : (
            tours.map((item) => {
              const st = STATUS_STYLE[statusOf(item.status)];
              const span = inclusiveDays(item.start_date, item.end_date);
              return (
                <View key={item.id} style={styles.card}>
                  <View style={[styles.stripe, { backgroundColor: st.fg }]} />
                  <View style={styles.cardBody}>
                    <View style={styles.cardTop}>
                      <Text style={styles.cardTitle} numberOfLines={2}>
                        {item.title}
                      </Text>
                      <View style={[styles.chip, { backgroundColor: st.bg }]}>
                        <Feather name={st.icon} size={12} color={st.fg} />
                        <Text style={[styles.chipText, { color: st.fg }]}>{st.label}</Text>
                      </View>
                    </View>

                    <View style={styles.metaRow}>
                      <Feather name="calendar" size={14} color={colors.textMuted} />
                      <Text style={styles.metaText}>
                        {prettyDate(item.start_date)} → {prettyDate(item.end_date)}
                      </Text>
                      {span ? (
                        <View style={styles.daysPill}>
                          <Text style={styles.daysPillText}>
                            {span} {span === 1 ? "day" : "days"}
                          </Text>
                        </View>
                      ) : null}
                    </View>

                    {item.route_details ? (
                      <View style={styles.metaRow}>
                        <Feather name="map-pin" size={14} color={colors.textMuted} />
                        <Text style={styles.metaText}>{item.route_details}</Text>
                      </View>
                    ) : null}

                    {item.objectives ? (
                      <View style={styles.metaRow}>
                        <Feather name="target" size={14} color={colors.textMuted} />
                        <Text style={styles.metaText} numberOfLines={3}>
                          {item.objectives}
                        </Text>
                      </View>
                    ) : null}

                    {item.rejection_reason ? (
                      <View style={styles.feedback}>
                        <Feather name="message-circle" size={14} color={colors.accentRed} />
                        <Text style={styles.feedbackText}>Manager feedback: {item.rejection_reason}</Text>
                      </View>
                    ) : null}
                  </View>
                </View>
              );
            })
          )}
        </ScrollView>
      )}

      <View style={styles.footer}>
        <TouchableOpacity
          style={styles.createBtn}
          activeOpacity={0.85}
          onPress={() => setIsCreateOpen(true)}
          accessibilityLabel="Plan a new tour program"
        >
          <Feather name="plus" size={20} color={colors.surface} />
          <Text style={styles.createBtnText}>Plan new tour</Text>
        </TouchableOpacity>
      </View>

      <KeyboardSafeSheet
        visible={isCreateOpen}
        title="Plan a tour"
        subtitle="Your manager approves it. Tours cannot overlap."
        onClose={closeSheet}
        footer={
          <>
            <TouchableOpacity style={styles.cancelBtn} onPress={closeSheet} disabled={isSubmitting}>
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.submitBtn, isSubmitting && { opacity: 0.7 }]}
              onPress={handleCreateTour}
              disabled={isSubmitting}
            >
              {isSubmitting ? (
                <ActivityIndicator size="small" color={colors.surface} />
              ) : (
                <>
                  <Feather name="send" size={16} color={colors.surface} />
                  <Text style={styles.submitBtnText}>Submit for approval</Text>
                </>
              )}
            </TouchableOpacity>
          </>
        }
      >
        <Text style={styles.label}>Tour name *</Text>
        <TextInput
          style={[styles.input, showErrors && titleError ? styles.inputError : null]}
          value={title}
          onChangeText={setTitle}
          placeholder="e.g. Dadar–Bandra fortnightly beat"
          placeholderTextColor={colors.textFaint}
          returnKeyType="next"
        />
        {showErrors && titleError ? <Text style={styles.errorText}>{titleError}</Text> : null}

        <Text style={styles.sectionTitle}>When</Text>
        <Text style={styles.label}>Start date *</Text>
        <TextInput
          style={[styles.input, showErrors && startError ? styles.inputError : null]}
          value={startDate}
          onChangeText={(v) => setStartDate(formatDateInput(v))}
          placeholder="YYYY-MM-DD"
          placeholderTextColor={colors.textFaint}
          keyboardType="number-pad"
          maxLength={10}
        />
        <View style={styles.quickRow}>
          <QuickChip label="Today" onPress={() => setStartQuick(0)} />
          <QuickChip label="Tomorrow" onPress={() => setStartQuick(1)} />
          <QuickChip label="Next week" onPress={() => setStartQuick(7)} />
        </View>
        {showErrors && startError ? <Text style={styles.errorText}>{startError}</Text> : null}

        <Text style={styles.label}>End date *</Text>
        <TextInput
          style={[styles.input, showErrors && endError ? styles.inputError : null]}
          value={endDate}
          onChangeText={(v) => setEndDate(formatDateInput(v))}
          placeholder="YYYY-MM-DD"
          placeholderTextColor={colors.textFaint}
          keyboardType="number-pad"
          maxLength={10}
        />
        <View style={styles.quickRow}>
          <QuickChip label="+3 days" onPress={() => setEndQuick(3)} />
          <QuickChip label="+1 week" onPress={() => setEndQuick(6)} />
          <QuickChip label="+2 weeks" onPress={() => setEndQuick(13)} />
        </View>
        {showErrors && endError ? <Text style={styles.errorText}>{endError}</Text> : null}
        {days ? (
          <View style={styles.durationBox}>
            <Feather name="clock" size={14} color={colors.brandBlue} />
            <Text style={styles.durationText}>
              {days} {days === 1 ? "day" : "days"} · {prettyDate(startDate)} to {prettyDate(endDate)}
            </Text>
          </View>
        ) : null}

        <Text style={styles.sectionTitle}>Plan</Text>
        <Text style={styles.label}>Routes / territories</Text>
        <TextInput
          style={styles.input}
          value={routeDetails}
          onChangeText={setRouteDetails}
          placeholder="e.g. Dadar East, Parel, Lower Parel"
          placeholderTextColor={colors.textFaint}
        />

        <Text style={styles.label}>Objectives & target doctors</Text>
        <TextInput
          style={[styles.input, styles.textArea]}
          value={objectives}
          onChangeText={setObjectives}
          placeholder="e.g. Cover key cardiologists and follow up pending visits"
          placeholderTextColor={colors.textFaint}
          multiline
          numberOfLines={3}
          textAlignVertical="top"
        />
      </KeyboardSafeSheet>
    </SafeAreaView>
  );
}

function QuickChip({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <TouchableOpacity style={styles.quickChip} onPress={onPress} activeOpacity={0.75}>
      <Text style={styles.quickChipText}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  centered: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
  mutedText: { fontSize: 14, color: colors.textMuted },
  list: { padding: spacing.lg, paddingBottom: 24, gap: 12 },

  summaryRow: { flexDirection: "row", gap: 10 },
  summaryTile: {
    flex: 1,
    borderRadius: radii.xl,
    paddingVertical: 12,
    paddingHorizontal: 10,
    alignItems: "flex-start",
    gap: 2,
  },
  summaryCount: { fontSize: 24, fontWeight: "800" },
  summaryLabel: { fontSize: 12, fontWeight: "700" },

  card: {
    flexDirection: "row",
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.sm,
  },
  stripe: { width: 5 },
  cardBody: { flex: 1, padding: spacing.md, gap: 8 },
  cardTop: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  cardTitle: { flex: 1, fontSize: 16, fontWeight: "800", color: colors.textInk },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  chipText: { fontSize: 11, fontWeight: "800" },
  metaRow: { flexDirection: "row", alignItems: "flex-start", gap: 8, flexWrap: "wrap" },
  metaText: { flexShrink: 1, fontSize: 13, color: colors.textMuted, lineHeight: 18 },
  daysPill: {
    backgroundColor: colors.bluePastel,
    borderRadius: radii.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  daysPillText: { fontSize: 11, fontWeight: "700", color: colors.brandBlue },
  feedback: {
    flexDirection: "row",
    gap: 8,
    alignItems: "flex-start",
    backgroundColor: colors.accentRedPastel,
    borderRadius: radii.md,
    padding: 10,
  },
  feedbackText: { flex: 1, fontSize: 12, color: colors.accentRed, lineHeight: 17 },

  empty: { alignItems: "center", paddingVertical: 48, paddingHorizontal: spacing.xl },
  emptyIcon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.bluePastel,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.md,
  },
  emptyTitle: { fontSize: 18, fontWeight: "800", color: colors.textInk },
  emptyText: { fontSize: 13, color: colors.textMuted, textAlign: "center", marginTop: 6, lineHeight: 19 },

  footer: {
    padding: spacing.lg,
    paddingTop: spacing.sm,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
  },
  createBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: colors.navy,
    borderRadius: radii.xl,
    paddingVertical: 14,
  },
  createBtnText: { color: colors.surface, fontSize: 15, fontWeight: "800" },

  sectionTitle: {
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.8,
    textTransform: "uppercase",
    color: colors.brandBlue,
    marginTop: spacing.lg,
    marginBottom: 2,
  },
  label: { fontSize: 13, fontWeight: "700", color: colors.textInk, marginTop: spacing.md, marginBottom: 6 },
  input: {
    backgroundColor: colors.inputBackground,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: colors.textInk,
  },
  inputError: { borderColor: colors.accentRed, backgroundColor: colors.accentRedPastel },
  textArea: { minHeight: 90 },
  errorText: { fontSize: 12, color: colors.accentRed, marginTop: 4 },
  quickRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
  quickChip: {
    backgroundColor: colors.bluePastel,
    borderRadius: radii.full,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  quickChipText: { fontSize: 12, fontWeight: "700", color: colors.brandBlue },
  durationBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: spacing.md,
    backgroundColor: colors.bluePastel,
    borderRadius: radii.md,
    padding: 10,
  },
  durationText: { flex: 1, fontSize: 13, fontWeight: "600", color: colors.brandBlue },

  cancelBtn: {
    paddingVertical: 13,
    paddingHorizontal: 18,
    borderRadius: radii.lg,
    backgroundColor: colors.background,
    alignItems: "center",
    justifyContent: "center",
  },
  cancelBtnText: { fontSize: 14, fontWeight: "700", color: colors.textMuted },
  submitBtn: {
    flex: 1,
    flexDirection: "row",
    gap: 8,
    paddingVertical: 13,
    borderRadius: radii.lg,
    backgroundColor: colors.navy,
    alignItems: "center",
    justifyContent: "center",
  },
  submitBtnText: { fontSize: 14, fontWeight: "800", color: colors.surface },
});
