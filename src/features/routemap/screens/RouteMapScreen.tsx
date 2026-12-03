import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Linking,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { Feather } from "@expo/vector-icons";
import { WebView } from "react-native-webview";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useQuery } from "@tanstack/react-query";
import { useAuthStore } from "../../auth/store";
import { usersApi } from "../../users/api/usersApi";
import { dcrApi } from "../../dcr/api/dcrApi";
import { attendanceApi } from "../../attendance/api/attendanceApi";
import { ScreenHeader } from "../../../shared/components/ScreenHeader";
import { EmptyState, ErrorState } from "../../../shared/components/StateViews";
import { formatTimeIST } from "../../../shared/utils/date";
import { getApiErrorMessage } from "../../../shared/utils/apiError";
import { colors, radii, shadows, spacing } from "../../../theme";
import {
  buildMapsUrl,
  buildRouteMapHtml,
  buildRouteStops,
  formatDuration,
  shiftIsoDate,
  toIsoDate,
  type RouteStop,
} from "../utils/routeMap";

const RNWebView = WebView as unknown as React.ComponentType<any>;

interface Person {
  id: number;
  name: string;
}

function prettyDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(
    new Date(y, m - 1, d),
  );
}

export function RouteMapScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const user = useAuthStore((s) => s.user);
  const role = (user?.role || "").toUpperCase();
  const isAdmin = role === "ADMIN" || role === "ERP ADMIN";
  const isManager = role === "MANAGER";
  const canPickPerson = isAdmin || isManager;
  const myId = Number(user?.id ?? 0);
  const today = toIsoDate(new Date());

  const [personId, setPersonId] = useState<number>(Number(route.params?.userId ?? myId));
  const [date, setDate] = useState<string>(route.params?.date ?? today);
  const [pickerOpen, setPickerOpen] = useState(false);

  const peopleQuery = useQuery({
    queryKey: ["routemap", "people", role],
    enabled: canPickPerson,
    staleTime: 5 * 60 * 1000,
    queryFn: async (): Promise<Person[]> => {
      const me: Person = { id: myId, name: `${user?.fullName ?? "Me"} (me)` };
      if (isManager) {
        const team = await usersApi.getMyTeam();
        return [me, ...team.map((t) => ({ id: t.id, name: t.full_name }))];
      }
      const res = await usersApi.listUsers({ role: "MR", is_active: true, page_size: 100 });
      return [me, ...res.items.map((u) => ({ id: u.id, name: u.full_name }))];
    },
  });

  const dataQuery = useQuery({
    queryKey: ["routemap", "day", personId, date],
    enabled: personId > 0,
    queryFn: async () => {
      const [visits, attendance] = await Promise.all([
        dcrApi.listVisits({ dcr_date: date, user_id: personId, limit: 200 }),
        attendanceApi.getHistory({ start_date: date, end_date: date, user_id: personId, limit: 5 }),
      ]);
      // history can include other dates only if start/end were ignored; match the day exactly
      const day = attendance.find((a) => String((a as { date?: string }).date ?? "").startsWith(date)) ?? attendance[0] ?? null;
      return { visits, attendance: day };
    },
  });

  const { stops, stats } = useMemo(
    () => buildRouteStops(dataQuery.data?.attendance as any, (dataQuery.data?.visits ?? []) as any),
    [dataQuery.data],
  );
  const html = useMemo(() => buildRouteMapHtml(stops), [stops]);

  const selectedName = useMemo(() => {
    if (personId === myId) return "My route";
    return peopleQuery.data?.find((p) => p.id === personId)?.name ?? "Employee";
  }, [personId, myId, peopleQuery.data]);

  const goBack = useCallback(() => {
    if (navigation.canGoBack()) navigation.goBack();
  }, [navigation]);

  useEffect(() => {
    // Never show a future day: there is nothing to see yet.
    if (date > today) setDate(today);
  }, [date, today]);

  const openStop = (s: RouteStop) => void Linking.openURL(buildMapsUrl(s.latitude, s.longitude)).catch(() => undefined);

  const header = (
    <View>
      <View style={styles.controls}>
        {canPickPerson && (
          <TouchableOpacity
            style={styles.personBtn}
            onPress={() => setPickerOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={`Employee: ${selectedName}. Change`}
          >
            <Feather name="user" size={16} color={colors.navy} />
            <Text style={styles.personText} numberOfLines={1}>
              {selectedName}
            </Text>
            <Feather name="chevron-down" size={16} color={colors.textMuted} />
          </TouchableOpacity>
        )}
        <View style={styles.dateRow}>
          <TouchableOpacity
            style={styles.dateBtn}
            onPress={() => setDate((d) => shiftIsoDate(d, -1))}
            accessibilityRole="button"
            accessibilityLabel="Previous day"
          >
            <Feather name="chevron-left" size={20} color={colors.navy} />
          </TouchableOpacity>
          <TouchableOpacity style={styles.dateLabel} onPress={() => setDate(today)} accessibilityLabel="Jump to today">
            <Text style={styles.dateText}>{prettyDate(date)}</Text>
            {date !== today && <Text style={styles.dateHint}>Tap for today</Text>}
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.dateBtn, date >= today && { opacity: 0.35 }]}
            onPress={() => setDate((d) => shiftIsoDate(d, 1))}
            disabled={date >= today}
            accessibilityRole="button"
            accessibilityLabel="Next day"
          >
            <Feather name="chevron-right" size={20} color={colors.navy} />
          </TouchableOpacity>
        </View>
      </View>

      {dataQuery.isLoading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator color={colors.navy} />
          <Text style={styles.muted}>Loading route…</Text>
        </View>
      ) : dataQuery.isError ? (
        <ErrorState
          title="Could not load this route"
          message={getApiErrorMessage(dataQuery.error, "Please try again.")}
          onRetry={() => void dataQuery.refetch()}
        />
      ) : (
        <>
          <View style={styles.statsRow}>
            <Stat label="Visits" value={String(stats.visits)} />
            <Stat label="Distance" value={stops.length > 1 ? `${stats.distanceKm} km` : "—"} />
            <Stat label="Time in field" value={formatDuration(stats.durationMinutes)} />
          </View>

          {(stats.outsideGeofence > 0 || stats.mockLocations > 0 || stats.visitsWithoutLocation > 0) && (
            <View style={styles.flagBox} accessibilityRole="alert">
              <Feather name="alert-triangle" size={14} color={colors.orange} />
              <Text style={styles.flagText}>
                {[
                  stats.outsideGeofence > 0 ? `${stats.outsideGeofence} outside geofence` : null,
                  stats.mockLocations > 0 ? `${stats.mockLocations} mock location` : null,
                  stats.visitsWithoutLocation > 0 ? `${stats.visitsWithoutLocation} without GPS` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>
            </View>
          )}

          {stops.length > 0 && (
            <View style={styles.mapBox}>
              <RNWebView
                key={`${personId}-${date}-${stops.length}`}
                originWhitelist={["*"]}
                source={{ html }}
                style={{ flex: 1 }}
                javaScriptEnabled
                domStorageEnabled
                startInLoadingState
                renderLoading={() => (
                  <View style={styles.mapLoading}>
                    <ActivityIndicator color={colors.navy} />
                  </View>
                )}
              />
            </View>
          )}

          {stops.length > 0 && <Text style={styles.sectionTitle}>Timeline</Text>}
        </>
      )}
    </View>
  );

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <StatusBar style="light" />
      <ScreenHeader title="Route Map" subtitle="Day route from check-in and visits" variant="navy" onBack={goBack} />
      <View style={styles.body}>
        <FlatList
          data={dataQuery.isLoading || dataQuery.isError ? [] : stops}
          keyExtractor={(s) => s.key}
          ListHeaderComponent={header}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            dataQuery.isLoading || dataQuery.isError ? undefined : (
              <EmptyState
                title="No route for this day"
                message={
                  stats.visits > 0
                    ? "Visits were logged but none has a GPS location."
                    : "No check-in location or located visits were recorded."
                }
                actionLabel={date !== today ? "Go to today" : undefined}
                onAction={date !== today ? () => setDate(today) : undefined}
              />
            )
          }
          renderItem={({ item, index }) => (
            <View style={styles.stopRow}>
              <View style={styles.rail}>
                <View
                  style={[
                    styles.pin,
                    {
                      backgroundColor:
                        item.kind === "START"
                          ? colors.successGreen
                          : item.kind === "END"
                            ? colors.accentRed
                            : item.flagged
                              ? colors.orange
                              : colors.navy,
                    },
                  ]}
                >
                  <Text style={styles.pinText}>{item.seq}</Text>
                </View>
                {index < stops.length - 1 && <View style={styles.railLine} />}
              </View>
              <TouchableOpacity
                style={styles.stopCard}
                onPress={() => openStop(item)}
                accessibilityRole="button"
                accessibilityLabel={`${item.title}. Open location in maps`}
              >
                <View style={styles.stopTop}>
                  <Text style={styles.stopTitle} numberOfLines={2}>
                    {item.title}
                  </Text>
                  <Text style={styles.stopTime}>{item.time ? formatTimeIST(item.time) : ""}</Text>
                </View>
                <Text style={styles.stopSub} numberOfLines={2}>
                  {item.subtitle}
                </Text>
                {item.flagged && (
                  <View style={styles.stopFlag}>
                    <Feather name="alert-triangle" size={12} color={colors.orange} />
                    <Text style={styles.stopFlagText}>{item.flagReason}</Text>
                  </View>
                )}
              </TouchableOpacity>
            </View>
          )}
        />
      </View>

      <Modal visible={pickerOpen} transparent animationType="slide" onRequestClose={() => setPickerOpen(false)}>
        <View style={styles.overlay}>
          <View style={styles.sheet}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>Choose employee</Text>
              <TouchableOpacity onPress={() => setPickerOpen(false)} accessibilityRole="button" accessibilityLabel="Close">
                <Feather name="x" size={22} color={colors.textMuted} />
              </TouchableOpacity>
            </View>
            {peopleQuery.isLoading ? (
              <ActivityIndicator color={colors.navy} style={{ margin: spacing.xl }} />
            ) : peopleQuery.isError ? (
              <Text style={styles.muted}>Could not load the employee list.</Text>
            ) : (
              <FlatList
                data={peopleQuery.data ?? []}
                keyExtractor={(p) => String(p.id)}
                renderItem={({ item }) => (
                  <TouchableOpacity
                    style={[styles.personRow, item.id === personId && styles.personRowActive]}
                    onPress={() => {
                      setPersonId(item.id);
                      setPickerOpen(false);
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: item.id === personId }}
                  >
                    <Text style={styles.personRowText}>{item.name}</Text>
                    {item.id === personId && <Feather name="check" size={18} color={colors.navy} />}
                  </TouchableOpacity>
                )}
              />
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.navy },
  body: { flex: 1, backgroundColor: colors.background },
  listContent: { paddingBottom: 48, flexGrow: 1 },
  controls: { padding: spacing.lg, gap: spacing.sm },
  personBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    height: 46,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  personText: { flex: 1, color: colors.textInk, fontWeight: "600", fontSize: 14 },
  dateRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  dateBtn: {
    width: 44,
    height: 44,
    borderRadius: radii.md,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  dateLabel: {
    flex: 1,
    height: 44,
    borderRadius: radii.md,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  dateText: { color: colors.textInk, fontWeight: "700", fontSize: 14 },
  dateHint: { color: colors.textFaint, fontSize: 10.5 },
  centerBox: { alignItems: "center", padding: spacing.xxl, gap: spacing.sm },
  muted: { color: colors.textMuted, fontSize: 13 },
  statsRow: { flexDirection: "row", gap: spacing.sm, paddingHorizontal: spacing.lg },
  stat: { flex: 1, padding: spacing.md, borderRadius: radii.lg, backgroundColor: colors.surface, ...shadows.soft },
  statValue: { color: colors.textInk, fontSize: 18, fontWeight: "800" },
  statLabel: { color: colors.textMuted, fontSize: 11.5, marginTop: 2 },
  flagBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.orangePastel,
  },
  flagText: { flex: 1, color: colors.orange, fontSize: 12.5, fontWeight: "600" },
  mapBox: {
    height: 300,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    borderRadius: radii.lg,
    overflow: "hidden",
    backgroundColor: colors.inputBackground,
  },
  mapLoading: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center" },
  sectionTitle: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
    color: colors.textInk,
    fontSize: 16,
    fontWeight: "800",
  },
  stopRow: { flexDirection: "row", paddingHorizontal: spacing.lg },
  rail: { width: 36, alignItems: "center" },
  pin: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  pinText: { color: colors.textLight, fontSize: 12, fontWeight: "800" },
  railLine: { flex: 1, width: 2, backgroundColor: colors.border, marginVertical: 2 },
  stopCard: {
    flex: 1,
    marginLeft: spacing.sm,
    marginBottom: spacing.md,
    padding: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    ...shadows.soft,
  },
  stopTop: { flexDirection: "row", justifyContent: "space-between", gap: spacing.sm },
  stopTitle: { flex: 1, color: colors.textInk, fontSize: 14.5, fontWeight: "700" },
  stopTime: { color: colors.textMuted, fontSize: 12, fontWeight: "600" },
  stopSub: { color: colors.textMuted, fontSize: 12.5, marginTop: 3 },
  stopFlag: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: spacing.sm },
  stopFlagText: { color: colors.orange, fontSize: 12, fontWeight: "600" },

  overlay: { flex: 1, justifyContent: "flex-end", backgroundColor: colors.backdrop },
  sheet: {
    maxHeight: "75%",
    padding: spacing.lg,
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    backgroundColor: colors.surface,
  },
  sheetHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: spacing.md },
  sheetTitle: { color: colors.textInk, fontSize: 17, fontWeight: "800" },
  personRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 14,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
  },
  personRowActive: { backgroundColor: colors.bluePastel },
  personRowText: { color: colors.textInk, fontSize: 14.5, fontWeight: "600" },
});
