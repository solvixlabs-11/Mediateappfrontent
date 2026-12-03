import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { Feather } from "@expo/vector-icons";
import { RouteProp, useRoute } from "@react-navigation/native";
import { apiClient } from "../../../api/client";
import { useAuthStore } from "../../auth/store";
import { ScreenHeader } from "../../../shared/components/ScreenHeader";
import { formatDateISOIST, getTodayDateIST } from "../../../shared/utils/date";
import { RootStackParamList } from "../../../navigation/types";
import { colors, radii, shadows, spacing, typography } from "../../../theme";

export type ActivityTabKey =
  | "doctor"
  | "chemist"
  | "stockist"
  | "attendance"
  | "daily"
  | "missing";

interface MrActivityVisitItem {
  id: number;
  customer_code: string;
  customer_name: string;
  speciality_or_contact: string;
  visit_date: string;
  visit_time: string;
  call_purpose: string;
  remarks: string;
  gps_coordinates: string;
  gps_address: string;
  is_geofence_verified: boolean;
  geofence_status: string;
  visit_status: string;
  review_status: string;
}

interface MrActivityAttendanceItem {
  id: number;
  attendance_date: string;
  punch_in_time: string;
  punch_in_location: string;
  punch_in_gps: string;
  punch_out_time: string;
  punch_out_location: string;
  punch_out_gps: string;
  working_duration: string;
  attendance_status: string;
  verification_status: string;
  review_status: string;
}

interface MrActivityDailySummaryItem {
  date: string;
  punch_in_time: string;
  first_call_time: string;
  doctor_visits: number;
  chemist_visits: number;
  stockist_visits: number;
  total_visits: number;
  last_call_time: string;
  punch_out_time: string;
  working_duration: string;
}

interface MrActivityMissingDoctorItem {
  id: number;
  code: string;
  doctor_name: string;
  speciality: string;
  category: string;
  area_name: string;
  last_visit_date: string;
  status: string;
}

interface MrActivityReportData {
  header: {
    mr_name: string;
    employee_code: string;
    territory_name: string;
    from_date: string;
    to_date: string;
    generated_at: string;
  };
  summary: {
    total_doctor_visits: number;
    new_doctor_visits: number;
    doctor_call_average: number;
    doctor_call_average_target: number;
    total_chemist_visits: number;
    new_chemist_visits: number;
    chemist_call_average: number;
    chemist_call_average_target: number;
    total_stockist_visits: number;
    new_stockist_visits: number;
    stockist_call_average: number;
    stockist_call_average_target: number;
    missing_doctor_count: number;
    punch_in_time: string;
    first_call_time: string;
    last_call_time: string;
    punch_out_time: string;
    total_working_duration: string;
  };
  doctor_visits: MrActivityVisitItem[];
  chemist_visits: MrActivityVisitItem[];
  stockist_visits: MrActivityVisitItem[];
  attendance_records: MrActivityAttendanceItem[];
  daily_summary: MrActivityDailySummaryItem[];
  missing_doctors: MrActivityMissingDoctorItem[];
}

type DatePreset = "TODAY" | "WEEK" | "MONTH";

function computePresetDates(preset: DatePreset): { from: string; to: string } {
  const to = getTodayDateIST();
  const now = new Date();
  if (preset === "TODAY") {
    return { from: to, to };
  }
  if (preset === "WEEK") {
    const start = new Date(now);
    start.setDate(start.getDate() - 6);
    return { from: formatDateISOIST(start), to };
  }
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  return { from: formatDateISOIST(monthStart), to };
}

export function MrActivityDetailScreen() {
  const route = useRoute<RouteProp<RootStackParamList, "MrActivityDetail">>();
  const user = useAuthStore((s) => s.user);
  const initialTab: ActivityTabKey = route.params?.initialSection || "doctor";

  const [activeTab, setActiveTab] = useState<ActivityTabKey>(initialTab);
  const [preset, setPreset] = useState<DatePreset>("TODAY");
  const [data, setData] = useState<MrActivityReportData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchActivity = useCallback(async (selectedPreset: DatePreset) => {
    const targetId = route.params?.employeeId || (user?.id ? Number(user.id) : 0);
    if (!targetId) {
      setErrorMsg("Unable to resolve employee profile.");
      setIsLoading(false);
      return;
    }
    const { from, to } = computePresetDates(selectedPreset);
    try {
      const res = await apiClient.get<MrActivityReportData>("/api/v1/reports/mr-activity", {
        params: { employee_id: targetId, from_date: from, to_date: to },
      });
      setData(res.data);
      setErrorMsg(null);
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.detail || "Could not load MR activity report.");
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [route.params?.employeeId, user?.id]);

  useEffect(() => {
    setIsLoading(true);
    void fetchActivity(preset);
  }, [fetchActivity, preset]);

  const onRefresh = () => {
    setIsRefreshing(true);
    void fetchActivity(preset);
  };

  const s = data?.summary;
  const h = data?.header;

  const renderVisitCard = (v: MrActivityVisitItem) => (
    <View key={v.id} style={styles.detailCard}>
      <View style={styles.detailHeaderRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.detailTitle}>{v.customer_name}</Text>
          <Text style={styles.detailSub}>
            {v.customer_code} · {v.speciality_or_contact}
          </Text>
        </View>
        <View
          style={[
            styles.badge,
            { backgroundColor: v.is_geofence_verified ? "#DCFCE7" : "#FEF3C7" },
          ]}
        >
          <Text
            style={[
              styles.badgeText,
              { color: v.is_geofence_verified ? "#15803D" : "#B45309" },
            ]}
          >
            {v.geofence_status}
          </Text>
        </View>
      </View>

      <View style={styles.metaGrid}>
        <Text style={styles.metaLine}>
          Date &amp; Time: <Text style={styles.metaVal}>{v.visit_date} · {v.visit_time}</Text>
        </Text>
        <Text style={styles.metaLine}>
          Purpose: <Text style={styles.metaVal}>{v.call_purpose}</Text>
        </Text>
        <Text style={styles.metaLine}>
          GPS: <Text style={styles.metaVal}>{v.gps_coordinates}</Text>
        </Text>
        <Text style={styles.metaLine}>
          Location: <Text style={styles.metaVal}>{v.gps_address}</Text>
        </Text>
        <Text style={styles.metaLine}>
          Remarks: <Text style={styles.metaVal}>{v.remarks}</Text>
        </Text>
        <Text style={styles.metaLine}>
          Status: <Text style={styles.metaVal}>{v.visit_status} · Review: {v.review_status}</Text>
        </Text>
      </View>
    </View>
  );

  const tabs: { key: ActivityTabKey; label: string; count?: number }[] = [
    { key: "doctor", label: "Doctors", count: s?.total_doctor_visits },
    { key: "chemist", label: "Chemists", count: s?.total_chemist_visits },
    { key: "stockist", label: "Stockists", count: s?.total_stockist_visits },
    { key: "attendance", label: "Attendance", count: data?.attendance_records.length },
    { key: "daily", label: "Daily", count: data?.daily_summary.length },
    { key: "missing", label: "Missing Dr", count: s?.missing_doctor_count },
  ];

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <StatusBar style="dark" />
      <ScreenHeader title="MR Activity & Call Averages" />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} />}
      >
        {/* Date Preset Filter Pills */}
        <View style={styles.presetRow}>
          {(
            [
              { key: "TODAY" as const, label: "Today" },
              { key: "WEEK" as const, label: "Last 7 Days" },
              { key: "MONTH" as const, label: "This Month" },
            ]
          ).map((p) => {
            const active = preset === p.key;
            return (
              <TouchableOpacity
                key={p.key}
                style={[styles.presetChip, active && styles.presetChipActive]}
                onPress={() => setPreset(p.key)}
                activeOpacity={0.8}
              >
                <Text style={[styles.presetText, active && styles.presetTextActive]}>
                  {p.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {isLoading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={colors.navy} />
            <Text style={styles.mutedText}>Loading MR activity details...</Text>
          </View>
        ) : errorMsg ? (
          <View style={styles.errorCard}>
            <Feather name="alert-circle" size={20} color={colors.accentRed} />
            <Text style={styles.errorText}>{errorMsg}</Text>
          </View>
        ) : data && h && s ? (
          <>
            {/* MR Context Header */}
            <View style={styles.headerCard}>
              <Text style={styles.mrName}>{h.mr_name}</Text>
              <Text style={styles.mrMeta}>
                {h.employee_code} · {h.territory_name}
              </Text>
              <Text style={styles.mrRange}>
                {h.from_date} to {h.to_date}
              </Text>
            </View>

            {/* 3 Call Average Cards (Target = 8) */}
            <Text style={styles.sectionLabel}>Call Averages (Target = 8)</Text>
            <View style={styles.avgRow}>
              {[
                {
                  key: "doctor" as const,
                  label: "Doctor Avg",
                  val: s.doctor_call_average,
                  target: s.doctor_call_average_target,
                  visits: s.total_doctor_visits,
                },
                {
                  key: "chemist" as const,
                  label: "Chemist Avg",
                  val: s.chemist_call_average,
                  target: s.chemist_call_average_target,
                  visits: s.total_chemist_visits,
                },
                {
                  key: "stockist" as const,
                  label: "Stockist Avg",
                  val: s.stockist_call_average,
                  target: s.stockist_call_average_target,
                  visits: s.total_stockist_visits,
                },
              ].map((c) => {
                const selected = activeTab === c.key;
                return (
                  <TouchableOpacity
                    key={c.key}
                    style={[styles.avgCard, selected && styles.avgCardSelected]}
                    onPress={() => setActiveTab(c.key)}
                    activeOpacity={0.85}
                  >
                    <Text style={styles.avgLabel}>{c.label}</Text>
                    <Text style={styles.avgValue}>
                      {c.val.toFixed(1)}
                      <Text style={styles.avgTarget}> / {c.target}</Text>
                    </Text>
                    <Text style={styles.avgVisits}>{c.visits} visits</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Key Activity Strip */}
            <View style={styles.stripCard}>
              <View style={styles.stripRow}>
                <TouchableOpacity style={styles.stripItem} onPress={() => setActiveTab("attendance")}>
                  <Text style={styles.stripVal}>{s.punch_in_time}</Text>
                  <Text style={styles.stripLbl}>Punch-in</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.stripItem} onPress={() => setActiveTab("daily")}>
                  <Text style={styles.stripVal}>{s.first_call_time}</Text>
                  <Text style={styles.stripLbl}>First Call</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.stripItem} onPress={() => setActiveTab("daily")}>
                  <Text style={styles.stripVal}>{s.last_call_time}</Text>
                  <Text style={styles.stripLbl}>Last Call</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.stripItem} onPress={() => setActiveTab("attendance")}>
                  <Text style={styles.stripVal}>{s.total_working_duration}</Text>
                  <Text style={styles.stripLbl}>Duration</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Detail Section Tabs */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.tabsRow}
            >
              {tabs.map((t) => {
                const active = activeTab === t.key;
                return (
                  <TouchableOpacity
                    key={t.key}
                    style={[styles.tabPill, active && styles.tabPillActive]}
                    onPress={() => setActiveTab(t.key)}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.tabText, active && styles.tabTextActive]}>
                      {t.label}
                      {t.count !== undefined ? ` (${t.count})` : ""}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {/* Detail Content */}
            {activeTab === "doctor" &&
              (data.doctor_visits.length > 0 ? (
                data.doctor_visits.map(renderVisitCard)
              ) : (
                <Text style={styles.emptyText}>No doctor visits logged in this period.</Text>
              ))}

            {activeTab === "chemist" &&
              (data.chemist_visits.length > 0 ? (
                data.chemist_visits.map(renderVisitCard)
              ) : (
                <Text style={styles.emptyText}>No chemist visits logged in this period.</Text>
              ))}

            {activeTab === "stockist" &&
              (data.stockist_visits.length > 0 ? (
                data.stockist_visits.map(renderVisitCard)
              ) : (
                <Text style={styles.emptyText}>No stockist visits logged in this period.</Text>
              ))}

            {activeTab === "attendance" &&
              (data.attendance_records.length > 0 ? (
                data.attendance_records.map((a) => (
                  <View key={a.id} style={styles.detailCard}>
                    <View style={styles.detailHeaderRow}>
                      <Text style={styles.detailTitle}>{a.attendance_date}</Text>
                      <View style={[styles.badge, { backgroundColor: "#DCFCE7" }]}>
                        <Text style={[styles.badgeText, { color: "#15803D" }]}>
                          {a.attendance_status}
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.metaLine}>
                      Punch-in: <Text style={styles.metaVal}>{a.punch_in_time} · {a.punch_in_location}</Text>
                    </Text>
                    <Text style={styles.metaLine}>
                      In GPS: <Text style={styles.metaVal}>{a.punch_in_gps}</Text>
                    </Text>
                    <Text style={styles.metaLine}>
                      Punch-out: <Text style={styles.metaVal}>{a.punch_out_time} · {a.punch_out_location}</Text>
                    </Text>
                    <Text style={styles.metaLine}>
                      Duration: <Text style={styles.metaVal}>{a.working_duration} · {a.verification_status}</Text>
                    </Text>
                  </View>
                ))
              ) : (
                <Text style={styles.emptyText}>No attendance records found in this period.</Text>
              ))}

            {activeTab === "daily" &&
              data.daily_summary.map((d) => (
                <View key={d.date} style={styles.detailCard}>
                  <View style={styles.detailHeaderRow}>
                    <Text style={styles.detailTitle}>{d.date}</Text>
                    <Text style={styles.detailSub}>Total Visits: {d.total_visits}</Text>
                  </View>
                  <Text style={styles.metaLine}>
                    Dr: <Text style={styles.metaVal}>{d.doctor_visits}</Text> · Chem:{" "}
                    <Text style={styles.metaVal}>{d.chemist_visits}</Text> · Stk:{" "}
                    <Text style={styles.metaVal}>{d.stockist_visits}</Text>
                  </Text>
                  <Text style={styles.metaLine}>
                    In: <Text style={styles.metaVal}>{d.punch_in_time}</Text> · Out:{" "}
                    <Text style={styles.metaVal}>{d.punch_out_time}</Text> · Duration:{" "}
                    <Text style={styles.metaVal}>{d.working_duration}</Text>
                  </Text>
                </View>
              ))}

            {activeTab === "missing" &&
              (data.missing_doctors.length > 0 ? (
                data.missing_doctors.map((m) => (
                  <View key={m.id} style={styles.detailCard}>
                    <View style={styles.detailHeaderRow}>
                      <Text style={styles.detailTitle}>{m.doctor_name}</Text>
                      <View style={[styles.badge, { backgroundColor: "#FEF3C7" }]}>
                        <Text style={[styles.badgeText, { color: "#B45309" }]}>{m.status}</Text>
                      </View>
                    </View>
                    <Text style={styles.metaLine}>
                      {m.code} · {m.speciality} ({m.category})
                    </Text>
                    <Text style={styles.metaLine}>
                      Area: <Text style={styles.metaVal}>{m.area_name}</Text> · Last Visit:{" "}
                      <Text style={styles.metaVal}>{m.last_visit_date}</Text>
                    </Text>
                  </View>
                ))
              ) : (
                <Text style={styles.emptyText}>All territory doctors were visited in this period.</Text>
              ))}
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.background },
  scroll: { flex: 1 },
  scrollContent: { padding: spacing.lg, paddingBottom: 40 },
  presetRow: { flexDirection: "row", gap: 8, marginBottom: spacing.md },
  presetChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderLight,
    alignItems: "center",
  },
  presetChipActive: { backgroundColor: colors.navy, borderColor: colors.navy },
  presetText: { fontSize: 12, fontWeight: "700", color: colors.textInk },
  presetTextActive: { color: colors.surface },
  centerBox: { paddingVertical: 40, alignItems: "center", gap: 10 },
  mutedText: { fontSize: 13, color: colors.textMuted },
  errorCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 14,
    borderRadius: radii.lg,
    backgroundColor: colors.accentRedPastel,
  },
  errorText: { color: colors.accentRed, fontSize: 13, flex: 1 },
  headerCard: {
    backgroundColor: colors.navy,
    borderRadius: radii.xl,
    padding: spacing.lg,
    marginBottom: spacing.md,
    ...shadows.card,
  },
  mrName: { ...typography.heading, fontSize: 18, fontWeight: "800", color: colors.surface },
  mrMeta: { fontSize: 12, color: "rgba(255,255,255,0.8)", marginTop: 2 },
  mrRange: { fontSize: 11, color: "rgba(255,255,255,0.65)", marginTop: 4 },
  sectionLabel: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.textInk,
    marginBottom: 8,
  },
  avgRow: { flexDirection: "row", gap: 8, marginBottom: spacing.md },
  avgCard: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: 12,
    borderWidth: 1.5,
    borderColor: "#BBF7D0",
    ...shadows.soft,
  },
  avgCardSelected: { borderColor: colors.successGreen, backgroundColor: "#F0FDF4" },
  avgLabel: { fontSize: 11, fontWeight: "700", color: "#15803D", marginBottom: 4 },
  avgValue: { fontSize: 20, fontWeight: "800", color: colors.navy },
  avgTarget: { fontSize: 12, fontWeight: "600", color: colors.textMuted },
  avgVisits: { fontSize: 11, color: colors.textMuted, marginTop: 2 },
  stripCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.borderLight,
    marginBottom: spacing.md,
  },
  stripRow: { flexDirection: "row", justifyContent: "space-between" },
  stripItem: { flex: 1, alignItems: "center" },
  stripVal: { fontSize: 13, fontWeight: "800", color: colors.navy },
  stripLbl: { fontSize: 10, color: colors.textMuted, marginTop: 2 },
  tabsRow: { gap: 8, paddingBottom: 12 },
  tabPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  tabPillActive: { backgroundColor: colors.navy, borderColor: colors.navy },
  tabText: { fontSize: 12, fontWeight: "700", color: colors.textInk },
  tabTextActive: { color: colors.surface },
  detailCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.borderLight,
    marginBottom: 10,
    ...shadows.soft,
  },
  detailHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 8,
    marginBottom: 6,
  },
  detailTitle: { fontSize: 14, fontWeight: "700", color: colors.navy },
  detailSub: { fontSize: 11, color: colors.textMuted, marginTop: 2 },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radii.full },
  badgeText: { fontSize: 10, fontWeight: "700" },
  metaGrid: { gap: 3 },
  metaLine: { fontSize: 12, color: colors.textMuted },
  metaVal: { color: colors.textInk, fontWeight: "500" },
  emptyText: {
    textAlign: "center",
    color: colors.textMuted,
    fontSize: 13,
    paddingVertical: 24,
  },
});
