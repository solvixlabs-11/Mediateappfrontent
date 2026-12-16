import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Location from "expo-location";
import * as SecureStore from "expo-secure-store";
import { colors, fontFamilies, radii, spacing } from "../../../theme";
import {
  decideGate,
  getDeviceSecurityStatus,
  onMockLocationDetected,
  openDeveloperSettings,
  recentMockLocationDetected,
  recordLocationReading,
  type DeviceSecurityStatus,
  type GateDecision,
} from "../../../shared/security/deviceSecurity";
import { AppAlert } from "../../../shared/components/alert";
import { getPermissionInfo } from "../../../shared/permissions/permissions";
import { securityApi, type DevicePolicy } from "../api/securityApi";

/**
 * Device security gate.
 *
 * Reports the device's real posture (Developer Options, USB debugging, root, emulator, mock location, build
 * type) to the server and follows the server's verdict: the server knows the admin policy and whether it is
 * a production server, where debug-build exemptions never apply. Offline, a release build still blocks
 * Developer Options locally. Blocking problems lock the app with a clear explanation and the right action;
 * problems that are only recorded (policy FLAG) are mentioned at most once a day.
 * Re-checks whenever the app returns to the foreground and when a mocked GPS reading is seen.
 */

type BlockCopy = { icon: React.ComponentProps<typeof Ionicons>["name"]; title: string; body: string; settings?: boolean };

function blockCopy(code: string, status: DeviceSecurityStatus | null): BlockCopy {
  switch (code) {
    case "DEVELOPER_OPTIONS_ENABLED":
      return {
        icon: "construct",
        title: "Turn off Developer options",
        body:
          "Attendance and visits cannot be used while Developer options" +
          (status?.usbDebugging ? " (including USB debugging)" : "") +
          " is on. Open Settings, switch Developer options OFF at the top of that page, then come back.",
        settings: true,
      };
    case "MOCK_LOCATION_ENABLED":
      return {
        icon: "navigate",
        title: "Fake location detected",
        body:
          "A mock / fake GPS app is feeding this phone's location. Uninstall or stop that app " +
          "(and in Developer options set 'Select mock location app' to 'Nothing'), then tap the button below.",
        settings: true,
      };
    case "ROOTED_DEVICE":
      return {
        icon: "warning",
        title: "This phone can't be used",
        body: "This phone appears to be rooted. Field attendance and visits are not allowed on rooted phones. Please contact your administrator.",
      };
    case "EMULATOR":
      return {
        icon: "phone-portrait",
        title: "Use a real phone",
        body: "Attendance and visits cannot be recorded from an emulator. Please use your own Android phone.",
      };
    default:
      return {
        icon: "shield",
        title: "Security check failed",
        body: "This phone or app failed a security check. Please reinstall the app from the official source or contact your administrator.",
      };
  }
}

const WARNING_COPY: Record<string, { title: string; body: string }> = {
  MOCK_LOCATION_ENABLED: {
    title: "Fake location detected",
    body: "A mock / fake GPS reading was detected on this phone. Your punches and visits will be flagged for review. Turn off any fake-location app.",
  },
  DEVELOPER_OPTIONS_ENABLED: {
    title: "Developer options is on",
    body: "Developer options is switched on. Your activity will be flagged for review. Please switch it off in Settings.",
  },
  ROOTED_DEVICE: {
    title: "Device security notice",
    body: "This phone appears to be rooted. Your activity will be flagged for review.",
  },
  EMULATOR: {
    title: "Device security notice",
    body: "This app appears to be running on an emulator. Your activity will be flagged for review.",
  },
};

const todayKey = () => new Date().toISOString().slice(0, 10);

/** Show each non-blocking warning at most once per day, so users are informed but not nagged. */
async function warnOncePerDay(codes: string[]): Promise<void> {
  for (const code of codes) {
    const copy = WARNING_COPY[code];
    if (!copy) continue;
    const key = `security_warned_${code}`;
    try {
      if ((await SecureStore.getItemAsync(key)) === todayKey()) continue;
      await SecureStore.setItemAsync(key, todayKey());
    } catch {
      // storage unavailable: still warn
    }
    AppAlert.alert(copy.title, copy.body, undefined, { type: "warning" });
  }
}

export function DeviceSecurityGate(): React.ReactElement | null {
  const [decision, setDecision] = useState<GateDecision>({ block: false, reasons: [], warnings: [] });
  const [status, setStatus] = useState<DeviceSecurityStatus | null>(null);
  const [checking, setChecking] = useState(false);
  // Set when the user taps the re-check button but the problem is still there, so the tap visibly does something.
  const [stillBlocked, setStillBlocked] = useState(false);
  const lastReport = useRef<string>("");
  const lastPolicy = useRef<DevicePolicy | null>(null);
  // One check at a time: mount and "app became active" fire together, which used to report the posture twice.
  const inflight = useRef<Promise<GateDecision> | null>(null);

  const runCheck = useCallback(async (): Promise<GateDecision> => {
    setChecking(true);
    try {
      const s = await getDeviceSecurityStatus();
      setStatus(s);
      if (!s.available) {
        const open: GateDecision = { block: false, reasons: [], warnings: [] };
        setDecision(open);
        return open;
      }
      const report = {
        developer_options: s.developerOptions,
        usb_debugging: s.usbDebugging,
        is_rooted: s.isRooted,
        is_emulator: s.isEmulator,
        debugger_attached: s.debuggerAttached,
        mock_location_enabled: s.mockLocationSetting || recentMockLocationDetected(),
        debug_build: s.debugBuild,
        app_version: s.appVersion || undefined,
        os_version: s.osVersion,
      };
      const key = JSON.stringify(report);
      let policy = lastPolicy.current;
      if (key !== lastReport.current || !policy) {
        try {
          policy = await securityApi.reportDeviceStatus(report);
          lastPolicy.current = policy;
          lastReport.current = key;
        } catch {
          policy = null; // offline: fall back to the local rule; retry on the next check
          lastReport.current = "";
        }
      }
      const d = decideGate(s, policy);
      setDecision(d);
      if (!d.block) setStillBlocked(false);
      if (!d.block && d.warnings.length) void warnOncePerDay(d.warnings);
      return d;
    } finally {
      setChecking(false);
    }
  }, []);

  const check = useCallback((): Promise<GateDecision> => {
    if (!inflight.current) {
      inflight.current = runCheck().finally(() => {
        inflight.current = null;
      });
    }
    return inflight.current;
  }, [runCheck]);

  useEffect(() => {
    void check();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void check();
    });
    const unsubMock = onMockLocationDetected(() => void check());
    return () => {
      sub.remove();
      unsubMock();
    };
  }, [check]);

  const reason = decision.reasons[0];
  const copy = reason ? blockCopy(reason, status) : null;

  const recheck = async () => {
    if (reason === "MOCK_LOCATION_ENABLED") {
      // Verify with a fresh reading; a genuine fix clears the mock signal.
      try {
        const perm = await getPermissionInfo("location");
        if (perm.state === "granted" || perm.state === "limited") {
          const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
          recordLocationReading(pos.mocked ?? false);
        }
      } catch {
        // keep the current state
      }
    }
    setStillBlocked(false);
    const d = await check();
    // The app cannot switch these settings off itself; say so when the phone still reports the problem.
    setStillBlocked(d.block && d.reasons[0] === reason);
  };

  return (
    <Modal visible={decision.block} transparent animationType="fade" statusBarTranslucent onRequestClose={() => {}}>
      <View style={styles.backdrop}>
        {copy ? (
          <View style={styles.card} accessibilityViewIsModal accessibilityRole="alert">
            <View style={styles.halo}>
              <View style={styles.disc}>
                <Ionicons name={copy.icon} size={30} color={colors.textLight} />
              </View>
            </View>
            <Text style={styles.title}>{copy.title}</Text>
            <Text style={styles.body}>{copy.body}</Text>
            {stillBlocked && !checking ? (
              <Text style={styles.stillOn} accessibilityLiveRegion="polite">
                {copy.settings
                  ? "It is still ON on this phone. The app cannot switch it off for you: tap Open Settings, turn the switch off, then come back."
                  : "The problem is still there. Please fix it, then check again."}
              </Text>
            ) : null}
            <View style={styles.actions}>
              {copy.settings ? (
                <Pressable
                  style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
                  onPress={() => void openDeveloperSettings()}
                  accessibilityRole="button"
                >
                  <Text style={styles.secondaryText}>Open Settings</Text>
                </Pressable>
              ) : null}
              <Pressable
                style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
                onPress={() => void recheck()}
                accessibilityRole="button"
                disabled={checking}
              >
                {checking ? (
                  <ActivityIndicator color={colors.textLight} />
                ) : (
                  <Text style={styles.primaryText}>{copy.settings ? "I've turned it off" : "Check again"}</Text>
                )}
              </Pressable>
            </View>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.backdrop, justifyContent: "center", padding: spacing.xxl },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.cardLg,
    paddingTop: spacing.xxxl,
    paddingHorizontal: spacing.xxl,
    paddingBottom: spacing.xxl,
    alignItems: "center",
    elevation: 18,
    shadowColor: colors.primaryDark,
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.22,
    shadowRadius: 32,
  },
  halo: {
    width: 92,
    height: 92,
    borderRadius: radii.full,
    backgroundColor: colors.dangerPastel,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.xl,
  },
  disc: {
    width: 64,
    height: 64,
    borderRadius: radii.full,
    backgroundColor: colors.danger,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    fontFamily: fontFamilies.extraBold,
    fontSize: 20,
    lineHeight: 26,
    color: colors.textInk,
    textAlign: "center",
    marginBottom: spacing.sm,
  },
  body: {
    fontFamily: fontFamilies.medium,
    fontSize: 14.5,
    lineHeight: 21,
    color: colors.textMuted,
    textAlign: "center",
  },
  stillOn: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 13.5,
    lineHeight: 19,
    color: colors.danger,
    textAlign: "center",
    marginTop: spacing.md,
  },
  actions: { alignSelf: "stretch", marginTop: spacing.xxl, gap: spacing.md },
  primary: {
    minHeight: 50,
    backgroundColor: colors.primary,
    borderRadius: radii.full,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryText: { color: colors.textLight, fontFamily: fontFamilies.bold, fontSize: 15.5 },
  secondary: {
    minHeight: 50,
    borderRadius: radii.full,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  secondaryText: { color: colors.textInk, fontFamily: fontFamilies.bold, fontSize: 15.5 },
  pressed: { opacity: 0.85, transform: [{ scale: 0.98 }] },
});
