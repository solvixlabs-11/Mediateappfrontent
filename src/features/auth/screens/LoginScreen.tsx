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

type AuthScreenMode = "password_login" | "mpin_unlock" | "create_mpin" | "first_sync";

export const LoginScreen: React.FC = () => {
  const [mode, setMode] = useState<AuthScreenMode>("password_login");
  const [regCode, setRegCode] = useState("");
  const [mobile, setMobile] = useState("");
  const [regCodeError, setRegCodeError] = useState<string | null>(null);
  const [mobileError, setMobileError] = useState<string | null>(null);

  const [isServerOnline, setIsServerOnline] = useState<boolean | null>(null);

  const { login, isLoading, errorMessage } = useLogin();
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
      // Check if MPIN is already created
      const storedPin = await secureStorage.getMpin();
      if (!storedPin) {
        setMode("create_mpin");
      } else {
        setMode("first_sync");
      }
    }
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
      setMode("password_login");
      return false;
    }

    await useAuthStore.getState().initializeAuth();
    if (useAuthStore.getState().isAuthenticated) {
      showToast("MPIN verified successfully!", "success");
      return true;
    }

    await secureStorage.clearMpin();
    showToast("Session revoked or account deactivated. Please sign in again.", "error");
    setMode("password_login");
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
        onUsePassword={() => setMode("password_login")}
        onForgot={async () => {
          await secureStorage.clearMpin();
          showToast("Sign in with your registration code and mobile to set a new MPIN.", "info");
          setMode("password_login");
        }}
        // Biometric unlock is not implemented, so the fingerprint key stays hidden.
        isBiometricAvailable={false}
      />
    );
  }

  // Render Create MPIN Screen (Screenshot 2)
  if (mode === "create_mpin") {
    return (
      <CreateMpinScreen
        onBack={() => setMode("password_login")}
        onMpinCreated={handleMpinCreated}
      />
    );
  }

  // Render First Sync Screen (Screenshot 4)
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
          <LoginHeroBanner
            isServerOnline={isServerOnline}
            onCheckHealth={checkServerHealth}
          />

          <LoginForm
            regCode={regCode}
            setRegCode={(v) => {
              setRegCode(v);
              if (regCodeError) setRegCodeError(null);
            }}
            mobile={mobile}
            setMobile={(v) => {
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
    backgroundColor: colors.surface,
  },
  keyboardView: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    backgroundColor: colors.surface,
  },
});
