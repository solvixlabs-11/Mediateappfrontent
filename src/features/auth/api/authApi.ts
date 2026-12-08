import { apiClient } from "../../../api/client";
import { components } from "../../../api/schema";

// Matches backend POST /api/v1/auth/login (Registration Code + registered mobile, all roles).
// Defined here instead of from schema.d.ts until `npm run gen:api` is re-run against the new openapi.json.
export type LoginRequest = {
  /** Registration Code, e.g. MED01 */
  reg_code: string;
  /** Registered 10-digit mobile number */
  mobile: string;
  device?: {
    device_id: string;
    platform?: string;
    model?: string;
    os_version?: string;
    app_version?: string;
  };
};
export type TokenResponse = components["schemas"]["TokenResponse"];
export type UserSummary = components["schemas"]["UserSummary"];
export type MessageResponse = components["schemas"]["MessageResponse"];
export type AuthConfigResponse = components["schemas"]["AuthConfigResponse"];

export const authApi = {
  getConfig: async (): Promise<AuthConfigResponse> => {
    const res = await apiClient.get<AuthConfigResponse>("/api/v1/auth/config");
    return res.data;
  },

  /** The only sign-in: Registration Code + registered mobile number, for every role. */
  login: async (credentials: LoginRequest): Promise<TokenResponse> => {
    const res = await apiClient.post<TokenResponse>("/api/v1/auth/login", credentials);
    return res.data;
  },

  getMe: async (): Promise<UserSummary> => {
    const res = await apiClient.get<UserSummary>("/api/v1/auth/me");
    return res.data;
  },

  logout: async (refreshToken?: string): Promise<MessageResponse> => {
    const res = await apiClient.post<MessageResponse>("/api/v1/auth/logout", {
      refresh_token: refreshToken,
    });
    return res.data;
  },

  logoutAll: async (): Promise<MessageResponse> => {
    const res = await apiClient.post<MessageResponse>("/api/v1/auth/logout-all");
    return res.data;
  },

};
