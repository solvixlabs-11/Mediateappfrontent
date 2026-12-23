import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { SafeAreaView } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { territoriesApi, TerritoryDto } from "../../territories/api/territoriesApi";
import { deviationsApi, DeviationDto } from "../../deviations/api/deviationsApi";
import { mastersApi, CityDto } from "../../masters/api/mastersApi";
import { useAreaSearch } from "../../masters/hooks/useAreaSearch";
import { ScreenHeader } from "../../../shared/components/ScreenHeader";
import { KeyboardSafeSheet } from "../../../shared/components/KeyboardSafeSheet";
import { colors, radii, shadows, spacing } from "../../../theme";
import { ScreenSkeleton } from "../../../shared/components/Skeleton";
import { AppAlert } from "../../../shared/components/alert";

type PickerKind = "route" | "city" | "area" | null;
type Named = { id: number; name: string };

const STATUS_STYLE: Record<string, { bg: string; fg: string; label: string }> = {
  SUBMITTED: { bg: colors.orangePastel, fg: colors.orange, label: "Pending" },
  APPROVED: { bg: colors.successGreenPastel, fg: colors.successGreen, label: "Approved" },
  REJECTED: { bg: colors.accentRedPastel, fg: colors.accentRed, label: "Rejected" },
};

const toIso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/**
 * A "deviation" is when the MR works a route, city or area other than the one in the
 * approved plan. The MR states where they are going instead and why; the manager
 * (or admin) approves or rejects it.
 */
export function DeviationScreen() {
  const navigation = useNavigation();

  const todayDate = new Date();
  const today = todayDate.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

  const [routes, setRoutes] = useState<TerritoryDto[]>([]);
  const [cities, setCities] = useState<CityDto[]>([]);
  const [route, setRoute] = useState<Named | null>(null);
  const [city, setCity] = useState<Named | null>(null);
  const [area, setArea] = useState<Named | null>(null);
  const [reason, setReason] = useState("");
  const [picker, setPicker] = useState<PickerKind>(null);
  const [search, setSearch] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [history, setHistory] = useState<DeviationDto[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);

  const loadHistory = useCallback(() => {
    setHistoryLoading(true);
    deviationsApi
      .list({ limit: 20 })
      .then((r) => setHistory(r || []))
      .catch(() => setHistory([]))
      .finally(() => setHistoryLoading(false));
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    territoriesApi.listTerritories({ limit: 50 }).then((r) => setRoutes(r || [])).catch(() => setRoutes([]));
    mastersApi.getCities().then((r) => setCities(r || [])).catch(() => setCities([]));
  }, []);

  // Areas are searched on the server while the area picker is open (P1-10), not downloaded whole.
  const areaSearch = useAreaSearch(search, picker === "area");
  const options: Named[] =
    picker === "route" ? routes : picker === "city" ? cities : picker === "area" ? areaSearch.areas : [];
  const filtered = useMemo(
    () =>
      picker === "area"
        ? options // already matched by the server (area or city name, or PIN)
        : options.filter((o) => o.name.toLowerCase().includes(search.toLowerCase().trim())),
    [options, search, picker]
  );
  const selectedId = picker === "route" ? route?.id : picker === "city" ? city?.id : picker === "area" ? area?.id : undefined;
  const pickerTitle = picker === "route" ? "Select standard route" : picker === "city" ? "Select city" : "Select area";

  const choose = (item: Named) => {
    if (picker === "route") setRoute(item);
    else if (picker === "city") setCity(item);
    else if (picker === "area") setArea(item);
    closePicker();
  };
  const closePicker = () => {
    setPicker(null);
    setSearch("");
  };

  const filled = [route, city, area].filter(Boolean).length;

  const handleSubmit = async () => {
    if (!route && !city && !area) {
      AppAlert.alert("Choose a place", "Pick the route, city or area you will work instead.");
      return;
    }
    setSubmitting(true);
    try {
      await deviationsApi.create({
        deviation_date: toIso(todayDate),
        territory_id: route?.id ?? null,
        city_id: city?.id ?? null,
        area_id: area?.id ?? null,
        reason: reason.trim() || null,
      });
      setRoute(null);
      setCity(null);
      setArea(null);
      setReason("");
      loadHistory();
      AppAlert.alert("Sent for approval", "Your manager will approve or reject this deviation.");
    } catch (e: unknown) {
      const err = e as { response?: { data?: { detail?: unknown } } };
      const detail = err?.response?.data?.detail;
      AppAlert.alert("Could not submit", typeof detail === "string" ? detail : "Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <StatusBar style="light" />
      <ScreenHeader
        title="Route Deviation"
        subtitle="Working outside your planned route"
        variant="navy"
        onBack={() => navigation.goBack()}
      />

      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* What this is */}
        <View style={styles.explainer}>
          <View style={styles.explainerIcon}>
            <Feather name="corner-up-right" size={18} color={colors.brandBlue} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.explainerTitle}>What is a deviation?</Text>
            <Text style={styles.explainerText}>
              When you will cover a route, city or area that is not in today&apos;s plan, record it here so your manager can
              approve the change.
            </Text>
          </View>
        </View>

        {/* Form */}
        <View style={styles.card}>
          <View style={styles.cardHead}>
            <Text style={styles.cardTitle}>Deviation details</Text>
            <Text style={styles.progress}>{filled}/3 selected · pick at least 1</Text>
          </View>

          <Text style={styles.label}>Date</Text>
          <View style={[styles.field, styles.fieldReadonly]}>
            <Feather name="calendar" size={16} color={colors.textMuted} />
            <Text style={styles.fieldValue}>{today}</Text>
            <Text style={styles.fieldHint}>Today</Text>
          </View>

          <PickRow label="Standard route" icon="map" value={route?.name} placeholder="Choose planned route" onPress={() => setPicker("route")} />
          <PickRow label="City" icon="home" value={city?.name} placeholder="Choose city you will visit" onPress={() => setPicker("city")} />
          <PickRow label="Area" icon="map-pin" value={area?.name} placeholder="Choose area you will visit" onPress={() => setPicker("area")} />

          <Text style={styles.label}>Reason for deviation</Text>
          <TextInput
            style={[styles.field, styles.reasonInput]}
            value={reason}
            onChangeText={setReason}
            placeholder="e.g. Doctor shifted clinic, hospital camp, joint call with manager"
            placeholderTextColor={colors.textFaint}
            multiline
            textAlignVertical="top"
          />
        </View>

        <TouchableOpacity
          style={[styles.submitBtn, submitting && { opacity: 0.6 }]}
          onPress={handleSubmit}
          disabled={submitting}
          activeOpacity={0.85}
        >
          {submitting ? (
            <ActivityIndicator size="small" color={colors.surface} />
          ) : (
            <Feather name="send" size={16} color={colors.surface} />
          )}
          <Text style={styles.submitText}>Submit for approval</Text>
        </TouchableOpacity>

        {/* My deviations */}
        <Text style={styles.sectionTitle}>Recent deviations</Text>
        {historyLoading ? (
          <ScreenSkeleton variant="list" rows={3} avatar={false} inset label="Loading recent deviations" />
        ) : history.length === 0 ? (
          <Text style={styles.emptyText}>No deviations yet.</Text>
        ) : (
          history.map((d) => {
            const st = STATUS_STYLE[d.status] ?? STATUS_STYLE.SUBMITTED;
            const where = [d.territory_name, d.city_name, d.area_name].filter(Boolean).join(" • ");
            return (
              <View key={d.id} style={styles.histCard}>
                <View style={styles.histTop}>
                  <Text style={styles.histDate}>
                    {new Date(`${d.deviation_date}T00:00:00`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}
                  </Text>
                  <View style={[styles.statusPill, { backgroundColor: st.bg }]}>
                    <Text style={[styles.statusText, { color: st.fg }]}>{st.label}</Text>
                  </View>
                </View>
                <Text style={styles.histWhere}>{where || "—"}</Text>
                {d.reason ? <Text style={styles.histNote}>{d.reason}</Text> : null}
                {d.status === "REJECTED" && d.decision_remarks ? (
                  <Text style={[styles.histNote, { color: colors.accentRed }]}>Manager: {d.decision_remarks}</Text>
                ) : null}
              </View>
            );
          })
        )}
      </ScrollView>

      <KeyboardSafeSheet visible={picker !== null} title={pickerTitle} onClose={closePicker}>
        <View style={styles.searchBox}>
          <Feather name="search" size={16} color={colors.textMuted} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search..."
            placeholderTextColor={colors.textFaint}
            value={search}
            onChangeText={setSearch}
            autoCorrect={false}
          />
        </View>
        {filtered.length === 0 ? (
          <Text style={styles.emptyText}>
            {picker === "area"
              ? areaSearch.loading
                ? "Searching..."
                : areaSearch.failed
                  ? "Could not load areas. Check your connection."
                  : "No area found."
              : options.length === 0
                ? "Nothing to choose from yet."
                : "No match."}
          </Text>
        ) : (
          filtered.map((o) => (
            <TouchableOpacity key={o.id} style={styles.optionRow} onPress={() => choose(o)} activeOpacity={0.7}>
              <Text style={styles.optionName}>{o.name}</Text>
              {selectedId === o.id ? <Feather name="check-circle" size={20} color={colors.brandBlue} /> : null}
            </TouchableOpacity>
          ))
        )}
      </KeyboardSafeSheet>
    </SafeAreaView>
  );
}

function PickRow(props: {
  label: string;
  icon: keyof typeof Feather.glyphMap;
  value?: string;
  placeholder: string;
  onPress: () => void;
}) {
  return (
    <>
      <Text style={styles.label}>{props.label}</Text>
      <TouchableOpacity style={styles.field} onPress={props.onPress} activeOpacity={0.75}>
        <Feather name={props.icon} size={16} color={props.value ? colors.brandBlue : colors.textMuted} />
        <Text style={[styles.fieldValue, !props.value && styles.fieldPlaceholder]} numberOfLines={1}>
          {props.value || props.placeholder}
        </Text>
        <Feather name="chevron-down" size={18} color={colors.textMuted} />
      </TouchableOpacity>
    </>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.navy },
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: 40, gap: 12 },

  explainer: {
    flexDirection: "row",
    gap: 12,
    backgroundColor: colors.bluePastel,
    borderRadius: radii.xl,
    padding: spacing.md,
  },
  explainerIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  explainerTitle: { fontSize: 14, fontWeight: "800", color: colors.navy },
  explainerText: { fontSize: 13, color: colors.textMuted, marginTop: 2, lineHeight: 18 },
  notice: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    backgroundColor: colors.orangePastel,
    borderRadius: radii.lg,
    padding: 12,
  },
  noticeText: { flex: 1, fontSize: 12, color: colors.orange, fontWeight: "600", lineHeight: 17 },

  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.sm,
  },
  cardHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  cardTitle: { fontSize: 16, fontWeight: "800", color: colors.textInk },
  progress: { fontSize: 12, fontWeight: "700", color: colors.brandBlue },
  label: { fontSize: 13, fontWeight: "700", color: colors.textInk, marginTop: spacing.md, marginBottom: 6 },
  field: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: colors.inputBackground,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    paddingHorizontal: 14,
    minHeight: 50,
  },
  fieldReadonly: { opacity: 0.85 },
  fieldValue: { flex: 1, fontSize: 15, fontWeight: "600", color: colors.textInk },
  fieldPlaceholder: { fontWeight: "400", color: colors.textFaint },
  fieldHint: { fontSize: 12, color: colors.textMuted, fontWeight: "600" },
  reasonInput: { minHeight: 90, paddingVertical: 12, fontSize: 15, color: colors.textInk, alignItems: "flex-start" },

  sectionTitle: { fontSize: 15, fontWeight: "800", color: colors.textInk, marginTop: spacing.md },
  histCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 4,
  },
  histTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  histDate: { fontSize: 14, fontWeight: "800", color: colors.textInk, flexShrink: 1 },
  statusPill: { borderRadius: radii.full, paddingHorizontal: 10, paddingVertical: 3 },
  statusText: { fontSize: 12, fontWeight: "800" },
  histWhere: { fontSize: 13, fontWeight: "600", color: colors.navy },
  histNote: { fontSize: 12, color: colors.textMuted, lineHeight: 17 },
  submitBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: colors.navy,
    borderRadius: radii.xl,
    paddingVertical: 15,
  },
  submitText: { color: colors.surface, fontSize: 15, fontWeight: "800" },

  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.inputBackground,
    borderRadius: radii.lg,
    paddingHorizontal: 12,
    height: 46,
    marginBottom: 6,
  },
  searchInput: { flex: 1, fontSize: 15, color: colors.textInk },
  optionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  optionName: { flex: 1, fontSize: 15, fontWeight: "600", color: colors.textInk },
  emptyText: { textAlign: "center", color: colors.textMuted, paddingVertical: 24 },
});
