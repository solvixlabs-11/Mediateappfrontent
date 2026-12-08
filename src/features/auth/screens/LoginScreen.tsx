import React, { useEffect, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { useLogin } from "../hooks/useLogin";
import { useToastStore } from "../../../shared/components/Toast";
import { colors } from "../../../theme";
import { API_BASE_URL, apiClient } from "../../../api/client";
import { LoginHeroBanner } from "../components/LoginHeroBanner";
import { LoginForm } from "../components/LoginForm";
import { LoginFooter } from "../components/LoginFooter";
import { CreateMpinScreen } from "./CreateMpinScreen";
import { MpinUnlockScreen } from "./MpinUnlockScreen";
import { FirstSyncScreen } from "./FirstSyncScreen";
import { secureStorage } from "../../../shared/services/secureStore";
import { useAuthStore } from "../store";
import { INDIAN_MOBILE_REGEX } from "../../../shared/utils/validation";

// Same shape the backend accepts: MED + number (MED01, med1, MED-001 are all fine).
const REG_CODE_REGEX = /^MED-?\d+$/i;

type AuthScreenMode = "login" | "mpin_unlock" | "create_mpin" | "first_sync";

/** The single sign-in screen for Admin, Manager and MR (Registration Code + mobile number). */
export const LoginScreen: React.FC = () => {
  const [mode, setMode] = useState<AuthScreenMode>("login");
  const [regCode, setRegCode] = useState("");
  const [mobile, setMobile] = useState("");
  const [regCodeError, setRegCodeError] = useState<string | null>(null);
  const [mobileError, setMobileError] = useState<string | null>(null);

  const [isServerOnline, setIsServerOnline] = useState<boolean | null>(null);

  const { login, clearError, isLoading, errorMessage } = useLogin();
  const showToast = useToastStore((s: { showToast: any }) => s.showToast);

  // Check if an MPIN exists alongside an active stored session
  useEffect(() => {
    const checkMpinSession = async () => {
      const [storedPin, accessToken, refreshToken] = await Promise.all([
        secureStorage.getMpin(),
        secureStorage.getAccessToken(),
        secureStorage.getRefreshToken(),
      ]);
      if (storedPin && storedPin.length === 4 && (accessToken || refreshToken)) {
        setMode("mpin_unlock");
      }
    };
    void checkMpinSession();
  }, []);

  // Probe the backend once so the hero banner can show online/offline
  useEffect(() => {
    let isMounted = true;
    apiClient
      .get("/api/v1/health")
      .then(() => isMounted && setIsServerOnline(true))
      .catch(() => isMounted && setIsServerOnline(false));
    return () => {
      isMounted = false;
    };
  }, []);

  const handleFormLogin = async () => {
    const code = regCode.trim();
    let codeErr: string | null = null;
    let mobileErr: string | null = null;
    if (!code) codeErr = "Enter your registration code";
    else if (!REG_CODE_REGEX.test(code)) codeErr = "Code looks like MED01";
    if (!mobile) mobileErr = "Enter your registered mobile number";
    else if (!INDIAN_MOBILE_REGEX.test(mobile)) mobileErr = "Enter a valid 10-digit mobile number";
    setRegCodeError(codeErr);
    setMobileError(mobileErr);
    if (codeErr || mobileErr) return;

    const success = await login({ reg_code: code, mobile });

    if (success) {
      // First sign-in on this phone creates the MPIN; later ones go straight to sync
      const storedPin = await secureStorage.getMpin();
      setMode(storedPin ? "first_sync" : "create_mpin");
    }
  };

  const toLogin = () => {
    clearError();
    setMode("login");
  };

  const handleMpinCreated = async (pin: string) => {
    await secureStorage.setMpin(pin);
    showToast("MPIN created successfully! Setting up workspace...", "success");
    setMode("first_sync");
  };

  const handleMpinUnlockComplete = async (enteredPin: string): Promise<boolean> => {
    const storedPin = await secureStorage.getMpin();
    if (!storedPin || enteredPin !== storedPin) {
      showToast("Incorrect MPIN. Please try again or sign in with your code.", "error");
      return false;
    }

    const [accessToken, refreshToken] = await Promise.all([
      secureStorage.getAccessToken(),
      secureStorage.getRefreshToken(),
    ]);

    if (!accessToken && !refreshToken) {
      await secureStorage.clearMpin();
      showToast("Session expired or account signed out. Please sign in with your registration code and mobile.", "warning");
      setMode("login");
      return false;
    }

    await useAuthStore.getState().initializeAuth();
    if (useAuthStore.getState().isAuthenticated) {
      showToast("MPIN verified successfully!", "success");
      return true;
    }

    // The server ended this session (logout elsewhere, admin revoke, deactivation)
    await secureStorage.clearMpin();
    showToast("Your session has ended. Please sign in again.", "error");
    toLogin();
    return false;
  };

  const handleFirstSyncComplete = () => {
    // Sync complete, AppTabs are displayed automatically via isAuthenticated store
    showToast("Workspace ready!", "success");
  };

  const checkServerHealth = async () => {
    try {
      await apiClient.get("/api/v1/health");
      setIsServerOnline(true);
      showToast("Server is connected and operational", "success");
    } catch {
      try {
        await apiClient.get("/health");
        setIsServerOnline(true);
        showToast("Server is connected and operational", "success");
      } catch (err: any) {
        const errDetail = err?.message || err?.code || "Unreachable";
        setIsServerOnline(false);
        showToast(`Cannot reach ${API_BASE_URL} (${errDetail})`, "error");
      }
    }
  };

  // Render MPIN Unlock Screen (Screenshot 3)
  if (mode === "mpin_unlock") {
    return (
      <MpinUnlockScreen
        onComplete={handleMpinUnlockComplete}
        onUsePassword={toLogin}
        onForgot={async () => {
          await secureStorage.clearMpin();
          showToast("Sign in with your registration code and mobile to set a new MPIN.", "info");
          setMode("login");
        }}
        // Biometric unlock is not implemented, so the fingerprint key stays hidden.
        isBiometricAvailable={false}
      />
    );
  }

  if (mode === "create_mpin") {
    return <CreateMpinScreen onBack={toLogin} onMpinCreated={handleMpinCreated} />;
  }

  if (mode === "first_sync") {
    return <FirstSyncScreen onComplete={handleFirstSyncComplete} />;
  }

  // Render Sign In Screen: Registration Code + registered mobile (Screenshot 1)
  return (
    <View style={styles.container}>
      <StatusBar style="light" />
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.keyboardView}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          bounces={false}
        >
          <LoginHeroBanner isServerOnline={isServerOnline} onCheckServer={checkServerHealth} />

          <LoginForm
            regCode={regCode}
            setRegCode={(v: string) => {
              setRegCode(v);
              if (regCodeError) setRegCodeError(null);
            }}
            mobile={mobile}
            setMobile={(v: string) => {
              setMobile(v);
              if (mobileError) setMobileError(null);
            }}
            regCodeError={regCodeError}
            mobileError={mobileError}
            isLoading={isLoading}
            errorMessage={errorMessage}
            onSubmit={handleFormLogin}
          />

          <LoginFooter />
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.navy,
  },
  keyboardView: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
  },
});
