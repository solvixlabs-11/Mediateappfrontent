import { useState } from "react";
import { useToastStore } from "../../../shared/components/Toast";
import { buildLoginDeviceInfo, DeviceIdUnavailableError } from "../../../shared/security/deviceSecurity";
import { authApi, LoginRequest, TokenResponse } from "../api/authApi";
import { Role, useAuthStore } from "../store";

function errorDetail(err: unknown): string {
  if (typeof err === "object" && err !== null && "response" in err) {
    const response = (err as { response?: { status?: number; data?: { detail?: unknown } } }).response;
    if (typeof response?.data?.detail === "string") return response.data.detail;
    if (response?.status === 422) return "Please check the details you entered.";
  }
  if (err instanceof Error && err.message) return err.message;
  return "Failed to authenticate. Please check your credentials.";
}

export const useLogin = () => {
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const setAuth = useAuthStore((s) => s.setAuth);
  const showToast = useToastStore((s) => s.showToast);

  /** Shared flow: device registration -> server verification -> secure token storage. */
  const run = async (
    request: (device: LoginRequest["device"]) => Promise<TokenResponse>
  ): Promise<boolean> => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      // Registers this phone with the server (single active device, block list, session binding)
      // An unreadable stored device ID stops sign-in (see DeviceIdUnavailableError); other failures still sign in.
      const device = await buildLoginDeviceInfo().catch((e: unknown) => {
        if (e instanceof DeviceIdUnavailableError) throw e;
        return undefined;
      });
      const data = await request(device);
      await setAuth(
        {
          id: data.user.id,
          email: data.user.email,
          fullName: data.user.full_name,
          role: data.user.role as Role,
          permissions: data.user.permissions,
        },
        data.access_token,
        data.refresh_token
      );
      showToast(`Welcome back, ${data.user.full_name}!`, "success");
      return true;
    } catch (err: unknown) {
      const detail = errorDetail(err);
      setErrorMessage(detail);
      showToast(detail, "error");
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  /** Every role: Registration Code + registered mobile number. */
  const login = (credentials: Omit<LoginRequest, "device">) =>
    run((device) => authApi.login({ ...credentials, device }));

  const clearError = () => setErrorMessage(null);

  return {
    login,
    clearError,
    isLoading,
    errorMessage,
  };
};
