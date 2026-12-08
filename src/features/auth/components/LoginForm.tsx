import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { colors, radii, shadows } from "../../../theme";
import {
  formatMobileInput,
  formatRegCodeInput,
  LoginFieldErrors,
  normalizeRegCode,
  validateLogin,
} from "../utils/loginCredentials";

type TextInputHandle = React.ComponentRef<typeof TextInput>;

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
  const [regCode, setRegCode] = useState("");
  const [mobile, setMobile] = useState("");
  const [errors, setErrors] = useState<LoginFieldErrors>({});
  const mobileRef = useRef<TextInputHandle | null>(null);

  const handleSubmit = () => {
    const found = validateLogin(regCode, mobile);
    setErrors(found);
    if (found.regCode || found.mobile) return;
    onSubmit(normalizeRegCode(regCode) as string, mobile);
  };

  return (
    <View style={styles.sheetContainer}>
      <Text style={styles.sheetTitle}>Sign in</Text>

      {/* Registration Code */}
      <TextField
        label="REGISTRATION CODE"
        value={regCode}
        onChangeText={(t) => setRegCode(t.toUpperCase().replace(/\s/g, ""))}
        placeholder="e.g. MED01"
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={20}
        returnKeyType="next"
        error={regCodeError}
        leadingIcon={<Feather name="hash" size={19} color={colors.textFaint} />}
      />

      {/* Registered Mobile Number */}
      <TextField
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

      <Text style={styles.helpText}>
        Don't know your code? Ask your manager or admin.
      </Text>

      {/* Inline Error Message */}
      {errorMessage ? (
        <View style={styles.errorBanner}>
          <Feather name="alert-circle" size={16} color={colors.accentRed} />
          <Text style={styles.errorText}>{errorMessage}</Text>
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

      {/* Note */}
      <Text style={styles.firstTimeNote}>
        After your first sign in you will create a 4-digit MPIN for{"\n"}faster, secure access.
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  sheetContainer: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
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
    alignItems: "center",
    backgroundColor: colors.inputBackground,
    borderWidth: 1.5,
    borderRadius: radii.md,
    paddingHorizontal: 14,
    height: 56,
  },
  inputFocused: { backgroundColor: colors.surface },
  prefix: { marginLeft: 10, fontSize: 16, fontWeight: "700", color: colors.textInk },
  input: { flex: 1, fontSize: 17, color: colors.textInk, marginLeft: 10, paddingVertical: 0, letterSpacing: 0.4 },
  errorText: { minHeight: 20, marginTop: 6, fontSize: 12, color: colors.danger },
  errorBanner: {
    flexDirection: "row",
    alignItems: "flex-start",
    backgroundColor: colors.dangerPastel,
    borderRadius: radii.md,
    padding: 12,
    marginTop: 4,
    marginBottom: 6,
  },
  errorBannerText: { color: colors.danger, fontSize: 13, lineHeight: 19, marginLeft: 10, flex: 1 },
  button: {
    backgroundColor: colors.navy,
    height: 56,
    borderRadius: radii.md,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 14,
    ...shadows.card,
  },
  buttonBusy: { opacity: 0.75 },
  buttonText: { color: colors.textLight, fontSize: 17, fontWeight: "800", letterSpacing: 0.4 },
});
