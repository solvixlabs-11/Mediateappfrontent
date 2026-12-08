import React, { useRef } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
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
  onSubmit,
}) => {
  const mobileRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  return (
    <View style={styles.sheetContainer}>
      <Text style={styles.sheetTitle}>Sign in</Text>

      {/* Registration Code */}
      <TextField
        label="REGISTRATION CODE"
        value={regCode}
        onChangeText={(t: string) => setRegCode(t.toUpperCase().replace(/\s/g, ""))}
        placeholder="e.g. MED01"
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={20}
        returnKeyType="next"
        blurOnSubmit={false}
        onSubmitEditing={() => mobileRef.current?.focus()}
        error={regCodeError}
        leadingIcon={<Feather name="hash" size={19} color={colors.textFaint} />}
      />

      {/* Registered Mobile Number */}
      <TextField
        ref={mobileRef}
        label="REGISTERED MOBILE NUMBER"
        value={mobile}
        onChangeText={setMobile}
        placeholder="10-digit mobile number"
        isMobile
        returnKeyType="done"
        onSubmitEditing={onSubmit}
        error={mobileError}
        leadingIcon={<Feather name="smartphone" size={19} color={colors.textFaint} />}
      />

      <Text style={styles.helpText}>Don't know your code? Ask your manager or admin.</Text>

      {/* Inline Error Message */}
      {errorMessage ? (
        <View style={styles.errorBanner}>
          <Feather name="alert-circle" size={16} color={colors.danger} />
          <Text style={styles.errorBannerText}>{errorMessage}</Text>
        </View>
      ) : null}

      {/* Sign in Button */}
      <PrimaryButton
        title="Sign in"
        onPress={onSubmit}
        isLoading={isLoading}
        variant="navy"
        style={styles.signInButton}
      />

      {/* First Time Only Divider */}
      <View style={styles.dividerRow}>
        <View style={styles.dividerLine} />
        <Text style={styles.dividerText}>first time only</Text>
        <View style={styles.dividerLine} />
      </View>

      <Text style={styles.firstTimeNote}>
        After your first sign in you will create a 4-digit MPIN for{"\n"}faster, secure access.
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  sheetContainer: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radii.sheet,
    borderTopRightRadius: radii.sheet,
    marginTop: -32,
    paddingTop: 28,
    paddingHorizontal: 24,
    paddingBottom: 16,
  },
  sheetTitle: {
    ...typography.title,
    fontSize: 24,
    fontWeight: "800",
    color: colors.textInk,
    marginBottom: 20,
  },
  helpText: {
    ...typography.caption,
    color: colors.textMuted,
    fontSize: 12,
    textAlign: "right",
    marginBottom: 20,
    marginTop: -4,
  },
  errorBanner: {
    flexDirection: "row",
    alignItems: "flex-start",
    backgroundColor: colors.dangerPastel,
    borderRadius: radii.md,
    padding: 12,
    marginTop: 4,
    marginBottom: 12,
  },
  errorBannerText: {
    color: colors.danger,
    fontSize: 13,
    lineHeight: 19,
    marginLeft: 10,
    flex: 1,
  },
  signInButton: {
    marginTop: 4,
  },
  dividerRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 24,
    marginBottom: 12,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: colors.border,
  },
  dividerText: {
    ...typography.caption,
    color: colors.textFaint,
    marginHorizontal: 12,
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  firstTimeNote: {
    ...typography.caption,
    color: colors.textMuted,
    textAlign: "center",
    lineHeight: 18,
  },
});
