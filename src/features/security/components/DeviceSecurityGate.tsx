import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { colors } from "../../../theme";
import {
  getDeviceSecurityStatus,
  openDeveloperSettings,
  shouldBlockForDeveloperOptions,
  type DeviceSecurityStatus,
} from "../../../shared/security/deviceSecurity";
import { securityApi } from "../api/securityApi";

/**
 * Blocks the app while Android "Developer options" is switched on and tells the user to turn it off
 * (same behaviour as delivery/field apps). Re-checks whenever the app returns to the foreground, so the
 * dialog disappears as soon as the user switches it off in Settings. Also reports the posture to the server,
 * which enforces the same rule on attendance and visit submissions.
 */
export function DeviceSecurityGate(): React.ReactElement | null {
  const [blocked, setBlocked] = useState(false);
  const [checking, setChecking] = useState(false);
  const lastReport = useRef<string>("");

  const check = useCallback(async () => {
    setChecking(true);
    try {
      const status: DeviceSecurityStatus = await getDeviceSecurityStatus();
      setBlocked(shouldBlockForDeveloperOptions(status));
      if (status.available) {
        const key = JSON.stringify([status.developerOptions, status.isRooted, status.isEmulator, status.debuggerAttached]);
        if (key !== lastReport.current) {
          lastReport.current = key;
          securityApi
            .reportDeviceStatus({
              // In debug builds Developer Options must stay on for development; the server is told the truth
              // only when enforcement is on, so developers are not locked out of their own test server.
              developer_options: shouldBlockForDeveloperOptions(status),
              is_rooted: status.isRooted,
              is_emulator: status.isEmulator,
              debugger_attached: status.debuggerAttached,
              mock_location_enabled: false,
              os_version: status.osVersion,
            })
            .catch(() => {
              lastReport.current = ""; // retry on the next check
            });
        }
      }
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    void check();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void check();
    });
    return () => sub.remove();
  }, [check]);

  return (
    <Modal visible={blocked} transparent animationType="fade" statusBarTranslucent onRequestClose={() => {}}>
      <View style={styles.backdrop}>
        <View style={styles.card} accessibilityViewIsModal>
          <Text style={styles.title}>Developer options is ON</Text>
          <Text style={styles.body}>
            You cannot use attendance and visits while Developer Options is on. Please turn OFF
            {" 'Developer Options' "}in your phone settings to continue.
          </Text>
          <View style={styles.actions}>
            <Pressable style={styles.secondary} onPress={() => void openDeveloperSettings()} accessibilityRole="button">
              <Text style={styles.secondaryText}>OPEN SETTINGS</Text>
            </Pressable>
            <Pressable style={styles.primary} onPress={() => void check()} accessibilityRole="button" disabled={checking}>
              {checking ? <ActivityIndicator color={colors.textLight} /> : <Text style={styles.primaryText}>OK, I TURNED IT OFF</Text>}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "center", padding: 24 },
  card: { backgroundColor: colors.surface, borderRadius: 24, padding: 24 },
  title: { fontSize: 22, fontWeight: "700", color: colors.textInk, marginBottom: 12 },
  body: { fontSize: 16, lineHeight: 23, color: colors.textInk },
  actions: { marginTop: 24, gap: 12 },
  primary: { backgroundColor: colors.primary, borderRadius: 14, paddingVertical: 14, alignItems: "center" },
  primaryText: { color: colors.textLight, fontWeight: "700", letterSpacing: 0.5 },
  secondary: { borderRadius: 14, paddingVertical: 14, alignItems: "center", borderWidth: 1, borderColor: colors.border },
  secondaryText: { color: colors.primary, fontWeight: "700", letterSpacing: 0.5 },
});
