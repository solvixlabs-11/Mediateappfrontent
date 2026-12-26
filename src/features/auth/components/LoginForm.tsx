import React, { useRef } from "react";
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { colors, radii, typography } from "../../../theme";
import { TextField } from "../../../shared/components/TextField";
import { PrimaryButton } from "../../../shared/components/PrimaryButton";

export interface LoginFormProps {
  regCode: string;
  setRegCode: (code: string) => void;
  mobile: string;
  setMobile: (mobile: string) => void;
  regCodeError?: string | null;
  mobileError?: string | null;
  isLoading: boolean;
  errorMessage: string | null;
  /** Why the user is on this page (e.g. the session ended). */
  notice?: string | null;
  /** The server could not be reached. */
  serverOffline?: boolean;
  onRetryServer?: () => void;
  /** Present when a session with an MPIN is stored on this phone: offers to go back to the MPIN screen. */
  onUseMpin?: () => void;
  onSubmit: () => void;
}

/** Controlled sign-in form. State and validation live in LoginScreen. */
export const LoginForm: React.FC<LoginFormProps> = ({
  regCode,
  setRegCode,
  mobile,
  setMobile,
  regCodeError,
  mobileError,
  isLoading,
  errorMessage,
  notice,
  serverOffline,
  onRetryServer,
  onUseMpin,
  onSubmit,
}) => {
  const mobileRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  return (
    <View style={styles.sheet}>
      <View style={styles.header}>
        <View style={styles.headerIcon}>
          <Feather name="log-in" size={20} color={colors.brandBlue} />
        </View>
        <View style={styles.headerText}>
          <Text style={styles.title}>Sign in</Text>
          <Text style={styles.subtitle}>Use the registration code and mobile number registered with your company.</Text>
        </View>
      </View>

      {notice ? (
        <View style={[styles.banner, styles.bannerInfo]}>
          <Feather name="info" size={16} color={colors.brandBlue} />
          <Text style={[styles.bannerText, { color: colors.brandBlue }]}>{notice}</Text>
        </View>
      ) : null}

      {serverOffline ? (
        <View style={[styles.banner, styles.bannerWarning]}>
          <Feather name="wifi-off" size={16} color={colors.warning} />
          <Text style={[styles.bannerText, { color: colors.textInk }]}>Can't reach the MEDIATE360 server.</Text>
          {onRetryServer ? (
            <TouchableOpacity onPress={onRetryServer} accessibilityRole="button" hitSlop={8}>
              <Text style={styles.bannerAction}>Retry</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}

      <TextField
        label="Registration code"
        value={regCode}
        onChangeText={(t: string) => setRegCode(t.toUpperCase().replace(/\s/g, ""))}
        autoCapitalize="characters"
        autoCorrect={false}
        autoComplete="off"
        maxLength={20}
        returnKeyType="next"
        blurOnSubmit={false}
        onSubmitEditing={() => mobileRef.current?.focus()}
        error={regCodeError}
        accessibilityLabel="Registration code"
        placeholder="REG CODE"
        leadingIcon={<Feather name="hash" size={19} color={colors.textFaint} />}
      />

      <TextField
        ref={mobileRef}
        label="Registered mobile number"
        value={mobile}
        onChangeText={setMobile}
        isMobile
        returnKeyType="done"
        onSubmitEditing={onSubmit}
        error={mobileError}
        accessibilityLabel="Registered mobile number"
        placeholder="MOBILE NO"
        leadingIcon={<Feather name="smartphone" size={19} color={colors.textFaint} />}
      />

      <Text style={styles.helpText}>Don't know your code? Ask your manager or admin.</Text>

      {errorMessage ? (
        <View style={[styles.banner, styles.bannerError]}>
          <Feather name="alert-circle" size={16} color={colors.danger} />
          <Text style={[styles.bannerText, { color: colors.danger }]}>{errorMessage}</Text>
        </View>
      ) : null}

      <PrimaryButton title="Sign in" onPress={onSubmit} isLoading={isLoading} variant="navy" />

      {onUseMpin ? (
        <PrimaryButton title="Unlock with MPIN" onPress={onUseMpin} variant="outline" style={styles.secondaryButton} />
      ) : (
        <View style={styles.mpinNote}>
          <Feather name="lock" size={14} color={colors.textMuted} />
          <Text style={styles.mpinNoteText}>
            After your first sign-in you'll create a 4-digit MPIN for quick, secure access.
          </Text>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  sheet: {
    backgroundColor: colors.surface,
    borderRadius: radii.sheet,
    marginTop: -44,
    marginHorizontal: 16,
    paddingTop: 24,
    paddingHorizontal: 20,
    paddingBottom: 24,
    shadowColor: colors.navy,
    shadowOpacity: 0.12,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: 6,
  },
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 20,
  },
  headerIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: colors.bluePastel,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 14,
  },
  headerText: { flex: 1 },
  title: {
    ...typography.title,
    fontSize: 22,
    fontWeight: "800",
    color: colors.textInk,
  },
  subtitle: {
    ...typography.caption,
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 4,
  },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: radii.md,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 16,
  },
  bannerInfo: { backgroundColor: colors.bluePastel },
  bannerWarning: { backgroundColor: colors.warningPastel },
  bannerError: { backgroundColor: colors.dangerPastel, marginTop: 4 },
  bannerText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
    marginLeft: 10,
  },
  bannerAction: {
    color: colors.brandBlue,
    fontSize: 13,
    fontWeight: "700",
    marginLeft: 12,
  },
  helpText: {
    ...typography.caption,
    color: colors.textMuted,
    fontSize: 12,
    marginTop: -4,
    marginBottom: 20,
  },
  secondaryButton: {
    marginTop: 12,
  },
  mpinNote: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 20,
    paddingHorizontal: 8,
  },
  mpinNoteText: {
    ...typography.caption,
    color: colors.textMuted,
    lineHeight: 18,
    marginLeft: 8,
    flexShrink: 1,
  },
});
