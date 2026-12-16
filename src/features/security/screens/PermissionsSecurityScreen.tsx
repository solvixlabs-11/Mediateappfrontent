import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import * as Location from "expo-location";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { ScreenHeader } from "../../../shared/components/ScreenHeader";
import { colors, fontFamilies, radii, spacing } from "../../../theme";
import {
  PERMISSION_TEXT,
  ensureLocationServices,
  ensurePermission,
  getPermissionInfo,
  openPermissionSettings,
  type PermissionKind,
  type PermissionState,
} from "../../../shared/permissions/permissions";
import {
  getDeviceSecurityStatus,
  openDeveloperSettings,
  recentMockLocationDetected,
  type DeviceSecurityStatus,
} from "../../../shared/security/deviceSecurity";
import {
  getDutyTrackerStatus,
  refreshDutyNotification,
  type TrackerStatus,
} from "../../attendance/tracker/attendanceTracker";
import { securityApi, type DevicePolicy } from "../api/securityApi";

type Tone = "ok" | "warn" | "bad" | "muted";

const TONES: Record<Tone, { fg: string; bg: string }> = {
  ok: { fg: colors.success, bg: colors.successGreenPastel },
  warn: { fg: colors.warning, bg: colors.warningPastel },
  bad: { fg: colors.danger, bg: colors.dangerPastel },
  muted: { fg: colors.textMuted, bg: colors.inputBackground },
};

const PERMISSION_ICONS: Record<PermissionKind, React.ComponentProps<typeof Feather>["name"]> = {
  location: "map-pin",
  camera: "camera",
  notifications: "bell",
};

function permissionChip(state: PermissionState): { label: string; tone: Tone } {
  switch (state) {
    case "granted":
      return { label: "Allowed", tone: "ok" };
    case "limited":
      return { label: "Approximate only", tone: "warn" };
    case "undetermined":
      return { label: "Not asked yet", tone: "muted" };
    case "denied":
      return { label: "Not allowed", tone: "warn" };
    case "blocked":
      return { label: "Turned off", tone: "bad" };
    default:
      return { label: "Not supported", tone: "muted" };
  }
}

interface Snapshot {
  perms: Record<PermissionKind, PermissionState>;
  gpsOn: boolean | null;
  device: DeviceSecurityStatus;
  policy: DevicePolicy | null;
  tracker: TrackerStatus;
}

async function loadSnapshot(): Promise<Snapshot> {
  const [location, camera, notifications, gpsOn, device, policy, tracker] = await Promise.all([
    getPermissionInfo("location"),
    getPermissionInfo("camera"),
    getPermissionInfo("notifications"),
    Location.hasServicesEnabledAsync().catch(() => null),
    getDeviceSecurityStatus(),
    securityApi.getPolicy().catch(() => null),
    getDutyTrackerStatus(),
  ]);
  return {
    perms: { location: location.state, camera: camera.state, notifications: notifications.state },
    gpsOn,
    device,
    policy,
    tracker,
  };
}

export function PermissionsSecurityScreen(): React.ReactElement {
  const navigation = useNavigation<any>();
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setSnap(await loadSnapshot());
    } catch {
      // keep the previous snapshot
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  // Coming back from the settings app: show the new state immediately.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") void refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  const onPull = async () => {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  };

  const fixPermission = async (kind: PermissionKind, state: PermissionState) => {
    if (state === "blocked" || state === "limited") await openPermissionSettings(kind);
    else await ensurePermission(kind);
    // A running on-duty indicator is only shown once it is posted again with notifications allowed.
    if (kind === "notifications") await refreshDutyNotification();
    await refresh();
  };

  if (!snap) {
    return (
      <SafeAreaView style={styles.container} edges={["top"]}>
        <ScreenHeader title="Permissions & Security" variant="navy" onBack={() => navigation.goBack()} />
        <View style={styles.loading}>
          <ActivityIndicator color={colors.primary} />
        </View>
      </SafeAreaView>
    );
  }

  const { perms, gpsOn, device, policy, tracker } = snap;
  const blocking = new Set(policy?.blocking_reasons ?? []);
  const mockNow = recentMockLocationDetected() || device.mockLocationSetting;
  const exemptDebug = Boolean(policy?.debug_overrides_allowed && device.debugBuild);

  const devTone = (code: string, on: boolean): Tone => {
    if (!on) return "ok";
    if (blocking.has(code)) return "bad";
    if (exemptDebug && (code === "DEVELOPER_OPTIONS_ENABLED" || code === "EMULATOR")) return "muted";
    return "warn"; // on, but only recorded (FLAG)
  };

  const issues =
    (["location", "camera", "notifications"] as PermissionKind[]).filter(
      (k) => perms[k] !== "granted" && perms[k] !== "unavailable",
    ).length +
    (gpsOn === false ? 1 : 0) +
    (policy?.blocking_reasons.length ?? 0) +
    (mockNow ? 1 : 0);

  const punchedInAt =
    tracker.active && tracker.punchInMs > 0
      ? new Date(tracker.punchInMs).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })
      : null;

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <ScreenHeader
        title="Permissions & Security"
        subtitle="What the app can access on this phone"
        variant="navy"
        onBack={() => navigation.goBack()}
      />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onPull} />}
      >
        <View style={[styles.banner, { backgroundColor: issues ? colors.warningPastel : colors.successGreenPastel }]}>
          <Feather
            name={issues ? "alert-triangle" : "check-circle"}
            size={22}
            color={issues ? colors.warning : colors.success}
          />
          <View style={styles.bannerText}>
            <Text style={styles.bannerTitle}>
              {issues ? `${issues} item${issues > 1 ? "s" : ""} need${issues > 1 ? "" : "s"} attention` : "All set"}
            </Text>
            <Text style={styles.bannerBody}>
              {issues
                ? "Fix these so attendance and visits work without interruptions."
                : "Attendance, visits and photos will work normally on this phone."}
            </Text>
          </View>
        </View>

        <Text style={styles.sectionLabel}>APP PERMISSIONS</Text>
        <View style={styles.card}>
          {(["location", "camera", "notifications"] as PermissionKind[]).map((kind, i) => {
            const chip = permissionChip(perms[kind]);
            const needsAction = perms[kind] !== "granted" && perms[kind] !== "unavailable";
            return (
              <Row
                key={kind}
                first={i === 0}
                icon={PERMISSION_ICONS[kind]}
                title={PERMISSION_TEXT[kind].title}
                body={
                  perms[kind] === "limited"
                    ? "Only approximate location is allowed. Turn on 'Use precise location' so punches are not flagged."
                    : PERMISSION_TEXT[kind].why
                }
                chip={chip}
                action={
                  needsAction
                    ? {
                        label: perms[kind] === "blocked" || perms[kind] === "limited" ? "Open Settings" : "Allow",
                        onPress: () => void fixPermission(kind, perms[kind]),
                      }
                    : undefined
                }
              />
            );
          })}
          <Row
            icon="navigation"
            title="Location services (GPS)"
            body="The phone's location switch must be on when you punch in or record a visit."
            chip={
              gpsOn == null
                ? { label: "Unknown", tone: "muted" }
                : gpsOn
                  ? { label: "On", tone: "ok" }
                  : { label: "Off", tone: "bad" }
            }
            action={
              gpsOn === false
                ? { label: "Turn on", onPress: () => void ensureLocationServices().then(refresh) }
                : undefined
            }
          />
        </View>

        <Text style={styles.sectionLabel}>ON-DUTY STATUS</Text>
        <View style={styles.card}>
          <Row
            first
            icon="clock"
            title={tracker.active ? "You're on duty" : "Not on duty"}
            body={
              !tracker.available
                ? "The on-duty notification is available in the installed Android app."
                : tracker.active
                  ? `Punched in${punchedInAt ? ` at ${punchedInAt}` : ""}. An 'On duty' notification stays visible until you punch out.`
                  : "When you punch in, an 'On duty' notification shows your punch-in time until you punch out."
            }
            chip={
              tracker.active
                ? tracker.notificationsEnabled
                  ? { label: "Active", tone: "ok" }
                  : { label: "Hidden", tone: "warn" }
                : { label: "Off", tone: "muted" }
            }
            action={
              tracker.active && !tracker.notificationsEnabled
                ? { label: "Show notification", onPress: () => void fixPermission("notifications", perms.notifications) }
                : undefined
            }
          />
        </View>

        <Text style={styles.sectionLabel}>DEVICE SECURITY</Text>
        <View style={styles.card}>
          {!device.available ? (
            <Row
              first
              icon="shield"
              title="Device checks"
              body="Device security checks run in the installed Android app (not in Expo Go or on iOS)."
              chip={{ label: "Not available", tone: "muted" }}
            />
          ) : (
            <>
              <Row
                first
                icon="code"
                title="Developer options"
                body={
                  exemptDebug && device.developerOptions
                    ? "On. Allowed for this developer build on a test server only."
                    : "Must be OFF for attendance and visits."
                }
                chip={{ label: device.developerOptions ? "On" : "Off", tone: devTone("DEVELOPER_OPTIONS_ENABLED", device.developerOptions) }}
                action={device.developerOptions && !exemptDebug ? { label: "Open Settings", onPress: () => void openDeveloperSettings() } : undefined}
              />
              <Row
                icon="cpu"
                title="USB debugging"
                body="Part of Developer options. Turning Developer options off also turns this off."
                chip={{ label: device.usbDebugging ? "On" : "Off", tone: devTone("DEVELOPER_OPTIONS_ENABLED", device.usbDebugging) }}
              />
              <Row
                icon="crosshair"
                title="Fake / mock location"
                body={
                  mockNow
                    ? "A mock GPS reading was detected. Turn off any fake-location app; punches and visits are flagged or refused."
                    : "No fake location detected in your recent GPS readings."
                }
                chip={{ label: mockNow ? "Detected" : "Not detected", tone: mockNow ? (blocking.has("MOCK_LOCATION_ENABLED") ? "bad" : "warn") : "ok" }}
                action={mockNow ? { label: "Open Settings", onPress: () => void openDeveloperSettings() } : undefined}
              />
              <Row
                icon="lock"
                title="Rooted phone"
                body="Rooted phones are flagged or refused for field submissions."
                chip={{ label: device.isRooted ? "Detected" : "Not detected", tone: devTone("ROOTED_DEVICE", device.isRooted) }}
              />
              <Row
                icon="smartphone"
                title="Real device"
                body="Attendance must be recorded from a real phone, not an emulator."
                chip={{ label: device.isEmulator ? "Emulator" : "Yes", tone: devTone("EMULATOR", device.isEmulator) }}
              />
              <Row
                icon="package"
                title="App build"
                body={`Version ${device.appVersion || "—"}${device.model ? ` on ${device.model}` : ""}`}
                chip={{ label: device.debugBuild ? "Developer build" : "Release", tone: device.debugBuild ? "warn" : "ok" }}
              />
            </>
          )}
        </View>

        <View style={styles.privacy}>
          <Feather name="info" size={16} color={colors.textMuted} />
          <Text style={styles.privacyText}>
            Your location is read only when you punch in, punch out or record a visit. It is not tracked before
            punch-in, after punch-out, or in the background. The on-duty notification uses no GPS.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

interface RowProps {
  icon: React.ComponentProps<typeof Feather>["name"];
  title: string;
  body: string;
  chip: { label: string; tone: Tone };
  action?: { label: string; onPress: () => void };
  first?: boolean;
}

function Row({ icon, title, body, chip, action, first }: RowProps): React.ReactElement {
  const tone = TONES[chip.tone];
  return (
    <View style={[styles.row, !first && styles.rowDivider]}>
      <View style={[styles.rowIcon, { backgroundColor: tone.bg }]}>
        <Feather name={icon} size={17} color={tone.fg} />
      </View>
      <View style={styles.rowBody}>
        <View style={styles.rowHead}>
          <Text style={styles.rowTitle}>{title}</Text>
          <View style={[styles.chip, { backgroundColor: tone.bg }]}>
            <Text style={[styles.chipText, { color: tone.fg }]}>{chip.label}</Text>
          </View>
        </View>
        <Text style={styles.rowText}>{body}</Text>
        {action ? (
          <TouchableOpacity style={styles.action} onPress={action.onPress} activeOpacity={0.8} accessibilityRole="button">
            <Text style={styles.actionText}>{action.label}</Text>
            <Feather name="chevron-right" size={15} color={colors.primary} />
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  loading: { flex: 1, alignItems: "center", justifyContent: "center" },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl * 2 },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.lg,
    marginBottom: spacing.lg,
  },
  bannerText: { flex: 1 },
  bannerTitle: { fontFamily: fontFamilies.bold, fontSize: 15.5, color: colors.textInk },
  bannerBody: { fontFamily: fontFamilies.medium, fontSize: 13, color: colors.textMuted, marginTop: 2, lineHeight: 18 },
  sectionLabel: {
    fontFamily: fontFamilies.bold,
    fontSize: 12,
    letterSpacing: 1,
    color: colors.textFaint,
    marginTop: spacing.md,
    marginBottom: spacing.sm,
    marginLeft: spacing.xs,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.card,
    paddingHorizontal: spacing.lg,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  row: { flexDirection: "row", gap: spacing.md, paddingVertical: spacing.lg },
  rowDivider: { borderTopWidth: 1, borderTopColor: colors.borderLight },
  rowIcon: { width: 36, height: 36, borderRadius: radii.md, alignItems: "center", justifyContent: "center" },
  rowBody: { flex: 1 },
  rowHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  rowTitle: { flex: 1, fontFamily: fontFamilies.bold, fontSize: 14.5, color: colors.textInk },
  rowText: { fontFamily: fontFamilies.regular, fontSize: 12.5, lineHeight: 18, color: colors.textMuted, marginTop: 3 },
  chip: { paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radii.full },
  chipText: { fontFamily: fontFamilies.bold, fontSize: 11 },
  action: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", marginTop: spacing.sm, gap: 2 },
  actionText: { fontFamily: fontFamilies.bold, fontSize: 13, color: colors.primary },
  privacy: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.xl, paddingHorizontal: spacing.xs },
  privacyText: { flex: 1, fontFamily: fontFamilies.regular, fontSize: 12, lineHeight: 18, color: colors.textMuted },
});
