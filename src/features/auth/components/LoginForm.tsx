import React, { useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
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
  isLoading: boolean;
  errorMessage: string | null;
  onSubmit: (regCode: string, mobile: string) => void;
  onClearError?: () => void;
}

interface FieldProps {
  label: string;
  icon: React.ComponentProps<typeof Feather>["name"];
  value: string;
  onChangeText: (v: string) => void;
  error?: string;
  maxLength: number;
  keyboardType?: "default" | "number-pad";
  autoCapitalize?: "none" | "characters";
  returnKeyType?: "next" | "done";
  onSubmitEditing?: () => void;
  inputRef?: React.RefObject<TextInputHandle | null>;
  placeholder: string;
  prefix?: string;
  testID: string;
}

const Field: React.FC<FieldProps> = ({
  label,
  icon,
  value,
  onChangeText,
  error,
  maxLength,
  keyboardType = "default",
  autoCapitalize = "none",
  returnKeyType,
  onSubmitEditing,
  inputRef,
  placeholder,
  prefix,
  testID,
}) => {
  const [focused, setFocused] = useState(false);
  const borderColor = error ? colors.danger : focused ? colors.brandBlue : colors.border;
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={[styles.inputRow, { borderColor }, focused ? styles.inputFocused : null]}>
        <Feather name={icon} size={18} color={focused ? colors.brandBlue : colors.textFaint} />
        {prefix ? <Text style={styles.prefix}>{prefix}</Text> : null}
        <TextInput
          ref={inputRef}
          testID={testID}
          value={value}
          onChangeText={onChangeText}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          maxLength={maxLength}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          autoCorrect={false}
          autoComplete="off"
          returnKeyType={returnKeyType}
          onSubmitEditing={onSubmitEditing}
          placeholder={placeholder}
          placeholderTextColor={colors.textFaint}
          style={styles.input}
          accessibilityLabel={label}
        />
      </View>
      <Text style={styles.errorText}>{error ?? " "}</Text>
    </View>
  );
};

/**
 * The one sign-in form for Admin, Manager and MR: Registration Code + registered mobile number.
 * Format checks only; the server decides who the person is and enforces the single-device rule.
 */
export const LoginForm: React.FC<LoginFormProps> = ({
  isLoading,
  errorMessage,
  onSubmit,
  onClearError,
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
    <View style={styles.container}>
      <LinearGradient colors={colors.navyGradient} style={styles.hero}>
        <View style={styles.logoPlate}>
          <Image
            source={require("../../../../assets/logo.png")}
            style={styles.logo}
            resizeMode="contain"
            accessibilityLabel="Company logo"
          />
        </View>
      </LinearGradient>

      <View style={styles.sheet}>
        <Text style={styles.title}>Sign in</Text>
        <Text style={styles.subtitle}>Enter your Registration Code and registered mobile number.</Text>

        <Field
          testID="login-reg-code"
          label="Registration Code"
          icon="hash"
          placeholder="MED01"
          value={regCode}
          onChangeText={(v) => {
            setRegCode(formatRegCodeInput(v));
            if (errors.regCode) setErrors((e) => ({ ...e, regCode: undefined }));
            onClearError?.();
          }}
          error={errors.regCode}
          maxLength={12}
          autoCapitalize="characters"
          returnKeyType="next"
          onSubmitEditing={() => mobileRef.current?.focus()}
        />

        <Field
          testID="login-mobile"
          inputRef={mobileRef}
          label="Mobile Number"
          icon="smartphone"
          prefix="+91"
          placeholder="10-digit mobile number"
          value={mobile}
          onChangeText={(v) => {
            setMobile(formatMobileInput(v));
            if (errors.mobile) setErrors((e) => ({ ...e, mobile: undefined }));
            onClearError?.();
          }}
          error={errors.mobile}
          maxLength={10}
          keyboardType="number-pad"
          returnKeyType="done"
          onSubmitEditing={handleSubmit}
        />

        {errorMessage ? (
          <View style={styles.errorBanner} accessibilityRole="alert" testID="login-error">
            <Feather name="alert-circle" size={18} color={colors.danger} />
            <Text style={styles.errorBannerText}>{errorMessage}</Text>
          </View>
        ) : null}

        <TouchableOpacity
          testID="login-submit"
          style={[styles.button, isLoading ? styles.buttonBusy : null]}
          onPress={handleSubmit}
          disabled={isLoading}
          activeOpacity={0.88}
          accessibilityRole="button"
          accessibilityLabel="Sign in"
        >
          {isLoading ? (
            <ActivityIndicator color={colors.textLight} />
          ) : (
            <Text style={styles.buttonText}>Sign In</Text>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.navy },
  hero: {
    height: 250,
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 24,
  },
  logoPlate: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    paddingHorizontal: 22,
    paddingVertical: 14,
    width: 220,
    height: 96,
    alignItems: "center",
    justifyContent: "center",
    ...shadows.card,
  },
  logo: { width: "100%", height: "100%" },
  sheet: {
    flex: 1,
    marginTop: -28,
    backgroundColor: colors.surface,
    borderTopLeftRadius: radii.sheet,
    borderTopRightRadius: radii.sheet,
    paddingHorizontal: 26,
    paddingTop: 30,
    paddingBottom: 28,
  },
  title: { fontSize: 26, fontWeight: "800", color: colors.textInk },
  subtitle: { fontSize: 14, color: colors.textMuted, marginTop: 6, marginBottom: 24, lineHeight: 20 },
  field: { marginBottom: 2 },
  fieldLabel: { fontSize: 13, fontWeight: "700", color: colors.textInk, marginBottom: 8 },
  inputRow: {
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
