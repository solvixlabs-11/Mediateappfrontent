import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, FlatList, RefreshControl, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import { colors, radii, shadows, spacing } from "../../../theme";
import { ScreenHeader } from "../../../shared/components/ScreenHeader";
import { KeyboardSafeSheet } from "../../../shared/components/KeyboardSafeSheet";
import { PlanOut, PlanSummary, errorText, loadErrorText, tourPlanApi } from "../api/tourPlanApi";
import { MONTHS, weekdayShort } from "../utils/planDates";

/** Manager view: the monthly plans of the Manager's own MRs that wait for approval. */
export function TeamPlansScreen() {
  const navigation = useNavigation();
  const [items, setItems] = useState<PlanSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const [plan, setPlan] = useState<PlanOut | null>(null);
  const [mode, setMode] = useState<"REJECT" | "RETURN" | null>(null);
  const rejecting = mode !== null;
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setError(null);
      setItems((await tourPlanApi.teamPlans({ status: "SUBMITTED" })).items);
    } catch (e) {
      setError(loadErrorText(e, "Could not load team plans."));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setPlan(null);
    setMode(null);
    setReason("");
    if (openId !== null) {
      tourPlanApi
        .getPlan(openId)
        .then(setPlan)
        .catch((e) => Alert.alert("Error", errorText(e, "Could not open plan.")));
    }
  }, [openId]);

  const decide = async (approve: boolean) => {
    if (!plan) return;
    if (!approve && reason.trim().length < 3) {
      Alert.alert("Reason required", "Tell the employee why the plan is " + (mode === "RETURN" ? "returned." : "rejected."));
      return;
    }
    try {
      setBusy(true);
      if (approve) await tourPlanApi.approve(plan.id as number);
      else if (mode === "RETURN") await tourPlanApi.returnForCorrection(plan.id as number, reason.trim());
      else await tourPlanApi.reject(plan.id as number, reason.trim());
      setOpenId(null);
      void load();
    } catch (e) {
      Alert.alert("Could not save decision", errorText(e, "Please try again."));
    } finally {
      setBusy(false);
    }
  };

  const footer = plan?.can_decide ? (
    rejecting ? (
      <TouchableOpacity style={[styles.btn, styles.danger]} disabled={busy} onPress={() => void decide(false)}>
        <Text style={styles.btnText}>{mode === "RETURN" ? "Confirm return" : "Confirm rejection"}</Text>
      </TouchableOpacity>
    ) : (
      // The sheet footer is already a row: pass the buttons directly so each can flex:1 (a wrapper View would collapse).
      <>
        <TouchableOpacity style={[styles.btn, styles.returnBtn]} disabled={busy} onPress={() => setMode("RETURN")}>
          <Text style={styles.btnText}>Return</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.btn, styles.danger]} disabled={busy} onPress={() => setMode("REJECT")}>
          <Text style={styles.btnText}>Reject</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.btn, styles.ok]} disabled={busy} onPress={() => void decide(true)}>
          <Text style={styles.btnText}>Approve</Text>
        </TouchableOpacity>
      </>
    )
  ) : undefined;

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScreenHeader title="Team Tour Plans" subtitle="Awaiting your approval" onBack={() => navigation.goBack()} />
      {loading ? (
        <ActivityIndicator style={{ marginTop: spacing.xxl }} color={colors.brandBlue} />
      ) : error ? (
        <View style={styles.center}>
          <Text style={styles.error}>{error}</Text>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(i) => String(i.id)}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void load();
              }}
            />
          }
          ListEmptyComponent={<Text style={styles.empty}>No plans are waiting for your approval.</Text>}
          renderItem={({ item }) => (
            <TouchableOpacity style={styles.card} onPress={() => setOpenId(item.id as number)}>
              <Text style={styles.name}>{item.employee.name}</Text>
              <Text style={styles.sub}>
                {MONTHS[item.month - 1]} {item.year} · {item.working_days} working days
              </Text>
              {item.pending_area_requests > 0 ? (
                <Text style={styles.warn}>{item.pending_area_requests} new-area request(s) pending with Admin</Text>
              ) : null}
            </TouchableOpacity>
          )}
        />
      )}

      <KeyboardSafeSheet
        visible={openId !== null}
        title={plan ? `${plan.employee.name} · ${MONTHS[plan.month - 1]} ${plan.year}` : "Tour Plan"}
        subtitle="New-area requests are decided by Admin, not here."
        onClose={() => setOpenId(null)}
        footer={footer}
      >
        {!plan ? (
          <ActivityIndicator color={colors.brandBlue} />
        ) : (
          <View style={{ gap: spacing.sm }}>
            {(plan.entries ?? []).map((e) => (
              <View key={e.id} style={styles.entry}>
                <Text style={styles.entryDate}>
                  {Number(e.work_date.slice(8))} {weekdayShort(e.work_date)}
                </Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.entryArea}>
                    {e.day_type === "WORKING"
                      ? (e.area ? `${e.area.name}${e.area.city ? `, ${e.area.city}` : ""}` : e.requested_area_name) ?? "—"
                      : e.day_type === "WEEKLY_OFF"
                        ? "Weekly off"
                        : "Holiday"}
                  </Text>
                  {e.area_kind && e.area_kind !== "ASSIGNED" ? (
                    <Text style={styles.warn}>New area · {e.area_request_status?.toLowerCase()}</Text>
                  ) : null}
                  {e.working_with ? <Text style={styles.sub}>With {e.working_with.name}</Text> : null}
                  {e.remarks ? <Text style={styles.sub}>{e.remarks}</Text> : null}
                </View>
              </View>
            ))}
            {rejecting ? (
              <TextInput
                style={styles.input}
                value={reason}
                onChangeText={setReason}
                multiline
                maxLength={500}
                placeholder="Reason shown to the employee (required)"
                placeholderTextColor={colors.textFaint}
              />
            ) : null}
          </View>
        )}
      </KeyboardSafeSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  center: { alignItems: "center", marginTop: spacing.xxl },
  error: { color: colors.accentRed, paddingHorizontal: spacing.lg, textAlign: "center" },
  empty: { textAlign: "center", color: colors.textMuted, marginTop: spacing.xxl },
  card: { backgroundColor: colors.surface, borderRadius: radii.lg, padding: spacing.lg, ...shadows.soft },
  name: { fontSize: 15, fontWeight: "800", color: colors.textInk },
  sub: { fontSize: 12, color: colors.textMuted },
  warn: { fontSize: 12, color: colors.orange },
  entry: { flexDirection: "row", gap: spacing.md, backgroundColor: colors.surfaceSecondary, borderRadius: radii.md, padding: spacing.md },
  entryDate: { width: 52, fontWeight: "700", color: colors.textInk },
  entryArea: { fontWeight: "600", color: colors.textInk },
  btn: { flex: 1, alignItems: "center", paddingVertical: spacing.md, borderRadius: radii.full },
  ok: { backgroundColor: colors.successGreen },
  danger: { backgroundColor: colors.accentRed },
  returnBtn: { backgroundColor: colors.orange },
  btnText: { color: colors.textLight, fontWeight: "700" },
  input: { backgroundColor: colors.inputBackground, borderRadius: radii.md, padding: spacing.md, minHeight: 80, textAlignVertical: "top", color: colors.textInk, borderWidth: 1, borderColor: colors.border },
});
