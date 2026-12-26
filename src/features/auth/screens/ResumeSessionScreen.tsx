import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { Feather } from "@expo/vector-icons";
import { colors, radii, spacing, typography } from "../../../theme";
import { PrimaryButton } from "../../../shared/components/PrimaryButton";
import { useAuthStore } from "../store";

export interface ResumeSessionScreenProps {
  /** Leave the stored session and sign in with the registration code instead. */
  onSignInAgain: () => void;
}

/**
 * Start-up for an account that skipped MPIN setup: there is no MPIN to ask, so the stored session is checked with
 * the server right away. Authenticated: the store enters the app. Session ended: the store shows the login page.
 * Server unreachable: the session is kept and the user can retry.
 */
export const ResumeSessionScreen: React.FC<ResumeSessionScreenProps> = ({ onSignInAgain }) => {
  const profile = useAuthStore((s) => s.lockedProfile);
  const [status, setStatus] = useState<"checking" | "unreachable">("checking");
  const mountedRef = useRef(true);
  useEffect(
    () => () => {
      mountedRef.current = false;
    },
    []
  );

  const resume = useCallback(async () => {
    setStatus("checking");
    const result = await useAuthStore.getState().initializeAuth();
    if (mountedRef.current && result === "unreachable") setStatus("unreachable");
  }, []);

  useEffect(() => {
    void resume();
  }, [resume]);

  const firstName = (profile?.fullName || "").split(" ")[0];

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="dark" />
      <View style={styles.content}>
        <View style={styles.iconTile}>
          <Feather name={status === "checking" ? "log-in" : "wifi-off"} size={24} color={colors.navy} />
        </View>
        <Text style={styles.title}>{firstName ? `Welcome back, ${firstName}` : "Welcome back"}</Text>

        {status === "checking" ? (
          <View style={styles.checkingRow}>
            <ActivityIndicator color={colors.navy} />
            <Text style={styles.helperText}>Opening your workspace…</Text>
          </View>
        ) : (
          <>
            <Text style={styles.helperText}>
              Can't reach the MEDIATE360 server. Check your internet connection and try again. You are still signed in.
            </Text>
            <PrimaryButton title="Try again" onPress={() => void resume()} style={styles.retryButton} />
            <TouchableOpacity onPress={onSignInAgain} activeOpacity={0.7} style={styles.linkButton}>
              <Text style={styles.linkText}>Sign in with registration code</Text>
            </TouchableOpacity>
          </>
        )}
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.surface,
  },
  content: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: spacing.xl,
  },
  iconTile: {
    width: 52,
    height: 52,
    borderRadius: radii.md,
    backgroundColor: colors.bluePastel,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.xl,
  },
  title: {
    ...typography.title,
    marginBottom: spacing.sm,
  },
  checkingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  helperText: {
    ...typography.body,
  },
  retryButton: {
    marginTop: spacing.xl,
  },
  linkButton: {
    alignSelf: "center",
    marginTop: spacing.lg,
    padding: spacing.sm,
  },
  linkText: {
    ...typography.bodyMedium,
    color: colors.brandBlue,
  },
});
