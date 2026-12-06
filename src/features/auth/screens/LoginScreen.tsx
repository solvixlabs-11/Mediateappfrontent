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
import { LoginForm } from "../components/LoginForm";
import { CreateMpinScreen } from "./CreateMpinScreen";
import { MpinUnlockScreen } from "./MpinUnlockScreen";
import { FirstSyncScreen } from "./FirstSyncScreen";
import { secureStorage } from "../../../shared/services/secureStore";
import { useAuthStore } from "../store";

type AuthScreenMode = "login" | "mpin_unlock" | "create_mpin" | "first_sync";

/** The single sign-in screen for Admin, Manager and MR (Registration Code + mobile number). */
export const LoginScreen: React.FC = () => {
  const [mode, setMode] = useState<AuthScreenMode>("login");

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

  const handleLogin = async (regCode: string, mobile: string) => {
    const success = await login({ reg_code: regCode, mobile });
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
      showToast("Incorrect MPIN. Please try again.", "error");
      return false;
    }

    const [accessToken, refreshToken] = await Promise.all([
      secureStorage.getAccessToken(),
      secureStorage.getRefreshToken(),
    ]);

    if (!accessToken && !refreshToken) {
      await secureStorage.clearMpin();
      showToast("Session expired or account signed out. Please sign in again.", "warning");
      toLogin();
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

  if (mode === "mpin_unlock") {
    return (
      <MpinUnlockScreen
        onComplete={handleMpinUnlockComplete}
        onUsePassword={toLogin}
        onForgot={async () => {
          await secureStorage.clearMpin();
          showToast("Sign in again to set a new MPIN.", "info");
          toLogin();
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
          <LoginForm
            isLoading={isLoading}
            errorMessage={errorMessage}
            onSubmit={handleLogin}
            onClearError={clearError}
          />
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
