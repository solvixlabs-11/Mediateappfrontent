import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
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
import { apiClient } from "../../../api/client";
import { LoginHeroBanner } from "../components/LoginHeroBanner";
import { LoginForm } from "../components/LoginForm";
import { LoginFooter } from "../components/LoginFooter";
import { CreateMpinScreen } from "./CreateMpinScreen";
import { MpinUnlockScreen } from "./MpinUnlockScreen";
import { FirstSyncScreen } from "./FirstSyncScreen";
import { ResumeSessionScreen } from "./ResumeSessionScreen";
import { secureStorage } from "../../../shared/services/secureStore";
import { useAuthStore } from "../store";
import { INDIAN_MOBILE_REGEX } from "../../../shared/utils/validation";

// Same shape the backend accepts: MED + number (MED12, med12, MED-012 are all fine).
const REG_CODE_REGEX = /^MED-?\d+$/i;

/**
 * Sign-in for Admin, Manager and MR. Which screen shows is decided by the auth store (see AuthPhase):
 * login -> create (or skip) MPIN -> first sync -> app, and on later starts: MPIN unlock -> app
 * (or, for an account that skipped the MPIN: session check -> app).
 */
export const LoginScreen: React.FC = () => {
  const phase = useAuthStore((s) => s.phase);
  const hasMpinSession = useAuthStore((s) => s.hasMpinSession);
  const notice = useAuthStore((s) => s.notice);
  const setPhase = useAuthStore((s) => s.setPhase);
  const clearNotice = useAuthStore((s) => s.clearNotice);

  const [regCode, setRegCode] = useState("");
  const [mobile, setMobile] = useState("");
  const [regCodeError, setRegCodeError] = useState<string | null>(null);
  const [mobileError, setMobileError] = useState<string | null>(null);
  const [isServerOnline, setIsServerOnline] = useState<boolean | null>(null);

  const { login, clearError, isLoading, errorMessage } = useLogin();
  const showToast = useToastStore((s: { showToast: any }) => s.showToast);

  // Probe the backend so the login page can say when the server cannot be reached.
  const probeServer = async (announce: boolean) => {
    try {
      await apiClient.get("/api/v1/health");
      setIsServerOnline(true);
      if (announce) showToast("Connected to the MEDIATE360 server.", "success");
    } catch {
      setIsServerOnline(false);
      if (announce) showToast("Can't reach the MEDIATE360 server. Check your internet connection.", "error");
    }
  };

  useEffect(() => {
    if (phase === "login") void probeServer(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const handleFormLogin = async () => {
    const code = regCode.trim();
    let codeErr: string | null = null;
    let mobileErr: string | null = null;
    if (!code) codeErr = "Enter your registration code";
    else if (!REG_CODE_REGEX.test(code)) codeErr = "Enter a valid registration code (MED followed by numbers)";
    if (!mobile) mobileErr = "Enter your registered mobile number";
    else if (!INDIAN_MOBILE_REGEX.test(mobile)) mobileErr = "Enter a valid 10-digit mobile number";
    setRegCodeError(codeErr);
    setMobileError(mobileErr);
    if (codeErr || mobileErr) return;

    clearNotice();
    // Signing in needs the server. Check first, so a stored session is never ended for a sign-in that cannot work.
    try {
      await apiClient.get("/api/v1/health");
      setIsServerOnline(true);
    } catch {
      setIsServerOnline(false);
      showToast("Can't reach the MEDIATE360 server. Check your internet connection and try again.", "error");
      return;
    }
    // One active session per account: end the session still stored on this phone first, otherwise the server
    // refuses the new sign-in as "already active on another device".
    if (hasMpinSession || (await secureStorage.getRefreshToken())) {
      await useAuthStore.getState().logout("switch_account");
    }
    // On success the store moves on to MPIN creation (new MPIN) or first sync (this account's MPIN is kept).
    await login({ reg_code: code, mobile });
  };

  const backToMpin = () => {
    clearError();
    setPhase("mpin_unlock");
  };

  const handleMpinCreated = async (pin: string) => {
    const { user, lockedProfile } = useAuthStore.getState();
    await secureStorage.setMpin(pin, user?.id ?? lockedProfile?.id);
    if (user) {
      // Fresh code sign-in: download the workspace, then enter.
      showToast("MPIN created. Setting up your workspace...", "success");
      setPhase("first_sync");
      return;
    }
    // A stored session that had no MPIN yet: confirm it with the server now.
    const result = await useAuthStore.getState().initializeAuth();
    if (result === "authenticated") {
      showToast("MPIN created.", "success");
    } else if (result === "unreachable") {
      showToast("MPIN created. Can't reach the server right now: unlock with your MPIN when you are online.", "warning");
      useAuthStore.setState({ hasMpinSession: true });
      setPhase("mpin_unlock");
    }
    // signed_out: the store already shows the login page with the reason.
  };

  // "Skip": MPIN setup is not compulsory. This account is not asked again on this phone (it can be set later).
  const handleMpinSkipped = async () => {
    const { user, lockedProfile } = useAuthStore.getState();
    const ownerId = user?.id ?? lockedProfile?.id;
    if (ownerId != null) await secureStorage.setMpinSkipped(ownerId).catch(() => undefined);
    if (user) {
      setPhase("first_sync");
      return;
    }
    // A stored session that had no MPIN yet: open it after checking with the server.
    setPhase("resume");
  };

  const handleMpinUnlockComplete = async (enteredPin: string): Promise<boolean> => {
    const storedPin = await secureStorage.getMpin();
    if (!storedPin || enteredPin !== storedPin) {
      showToast("Incorrect MPIN. Please try again.", "error");
      return false;
    }

    const result = await useAuthStore.getState().initializeAuth();
    if (result === "authenticated") return true;
    if (result === "unreachable") {
      // No answer from the server: the session and MPIN are kept, the user just tries again when online.
      showToast("Can't reach the server. Check your internet connection and try again. You are still signed in.", "warning");
      return false;
    }
    // signed_out: the server ended this session (logout elsewhere, admin revoke, deactivation). The store has
    // switched to the login page with an explanation; this account's MPIN is kept for after it signs in again.
    showToast("Your session has ended. Please sign in again.", "error");
    return false;
  };

  if (phase === "booting") {
    return (
      <View style={[styles.container, styles.center]}>
        <StatusBar style="light" />
        <ActivityIndicator color={colors.textLight} />
      </View>
    );
  }

  if (phase === "mpin_unlock") {
    return (
      <MpinUnlockScreen
        onComplete={handleMpinUnlockComplete}
        onUsePassword={() => setPhase("login")}
        onForgot={async () => {
          // The MPIN is the only way into the stored session: forgetting it means signing in again with the code.
          await secureStorage.clearMpin();
          await useAuthStore.getState().logout("forgot_mpin");
          showToast("Sign in with your registration code and mobile number, then create a new MPIN.", "info");
        }}
        // Biometric unlock is not implemented, so the fingerprint key stays hidden.
        isBiometricAvailable={false}
      />
    );
  }

  if (phase === "create_mpin") {
    return (
      <CreateMpinScreen
        onBack={() => {
          // Leaving MPIN setup signs out, so the session is never left on the phone without an MPIN.
          void useAuthStore.getState().logout("mpin_setup_cancelled");
        }}
        onMpinCreated={handleMpinCreated}
        onSkip={() => void handleMpinSkipped()}
      />
    );
  }

  if (phase === "resume") {
    return <ResumeSessionScreen onSignInAgain={() => setPhase("login")} />;
  }

  if (phase === "first_sync") {
    return (
      <FirstSyncScreen
        onComplete={(result) => {
          useAuthStore.getState().enterApp();
          if (result?.partial) showToast("Signed in. Some lists will finish loading when you open them.", "warning");
          else showToast("Workspace ready!", "success");
        }}
      />
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar style="light" />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.keyboardView}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          bounces={false}
        >
          <LoginHeroBanner />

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
            notice={notice}
            serverOffline={isServerOnline === false}
            onRetryServer={() => void probeServer(true)}
            onUseMpin={hasMpinSession ? backToMpin : undefined}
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
    backgroundColor: colors.background,
  },
  center: {
    alignItems: "center",
    justifyContent: "center",
  },
  keyboardView: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
  },
});
