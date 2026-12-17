import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, AppState, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, fontFamilies, radii, spacing } from "../../../theme";
import { AppAlert } from "../../../shared/components/alert";
import { getCurrentGeoLocation } from "../../../shared/utils/location";
import { formatDateIST, formatTimeIST } from "../../../shared/utils/date";
import { attendanceApi, onPreviousPunchOutPending, type AttendanceDto } from "../api/attendanceApi";

/**
 * Forgotten punch-out from a previous day.
 *
 * When the app opens (or returns to the foreground) and the user's previous working day still has no punch-out,
 * this popup asks them to punch out for that day. It cannot be dismissed; after the punch-out the user can punch
 * in for today straight away. The server records the real time of this punch-out and marks it as late.
 */
export function PendingPunchOutGate(): React.ReactElement | null {
  const [pending, setPending] = useState<AttendanceDto | null>(null);
  const [busy, setBusy] = useState(false);

  const check = useCallback(() => {
    attendanceApi
      .getPendingPunchOut()
      .then(setPending)
      .catch(() => undefined); // offline: keep what we know; checked again when back
  }, []);

  useEffect(() => {
    check();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") check();
    });
    const unsub = onPreviousPunchOutPending(check);
    return () => {
      sub.remove();
      unsub();
    };
  }, [check]);

  if (!pending) return null;
  const day = formatDateIST(`${pending.date}T00:00:00`);

  const punchOut = async () => {
    setBusy(true);
    try {
      const geo = await getCurrentGeoLocation();
      await attendanceApi.punchOutPreviousDay({
        latitude: geo.latitude,
        longitude: geo.longitude,
        accuracy: geo.accuracy,
        address: geo.address,
        mock_location_flag: geo.mock_location_flag,
      });
      setPending(null);
      AppAlert.alert("Punch-out recorded", `Your punch-out for ${day} is done. You can now punch in for today.`, undefined, {
        type: "success",
      });
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
      AppAlert.alert(
        "Could not punch out",
        typeof detail === "string" ? detail : "Please check your internet connection and location, then try again.",
        undefined,
        { type: "error" }
      );
      check();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={() => {}}>
      <View style={styles.backdrop}>
        <View style={styles.card} accessibilityViewIsModal accessibilityRole="alert">
          <View style={styles.halo}>
            <View style={styles.disc}>
              <Ionicons name="time" size={30} color={colors.textLight} />
            </View>
          </View>
          <Text style={styles.title}>Punch-out pending</Text>
          <Text style={styles.body}>
            Your previous working day's punch-out is pending. Please complete it before starting today's attendance.
          </Text>
          <View style={styles.facts}>
            <Text style={styles.fact}>
              Date: <Text style={styles.factStrong}>{day}</Text>
            </Text>
            <Text style={styles.fact}>
              Punched in at: <Text style={styles.factStrong}>{formatTimeIST(pending.check_in_time)}</Text>
            </Text>
          </View>
          <Pressable
            style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
            onPress={() => void punchOut()}
            disabled={busy}
            accessibilityRole="button"
          >
            {busy ? (
              <ActivityIndicator color={colors.textLight} />
            ) : (
              <Text style={styles.primaryText}>Punch out for {day}</Text>
            )}
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.backdrop, justifyContent: "center", padding: spacing.xxl },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    paddingHorizontal: spacing.xxl,
    paddingTop: spacing.xxl,
    paddingBottom: spacing.xl,
    alignItems: "center",
  },
  halo: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: "#FFF4E0",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.lg,
  },
  disc: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: "#F59E0B",
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    fontFamily: fontFamilies.extraBold,
    fontSize: 20,
    color: colors.textPrimary,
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
  facts: {
    alignSelf: "stretch",
    marginTop: spacing.lg,
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.background,
    gap: 4,
  },
  fact: { fontFamily: fontFamilies.medium, fontSize: 14, color: colors.textMuted },
  factStrong: { fontFamily: fontFamilies.bold, color: colors.textPrimary },
  primary: {
    alignSelf: "stretch",
    marginTop: spacing.xl,
    minHeight: 50,
    backgroundColor: colors.primary,
    borderRadius: radii.full,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryText: { color: colors.textLight, fontFamily: fontFamilies.bold, fontSize: 15.5 },
  pressed: { opacity: 0.85, transform: [{ scale: 0.98 }] },
});
