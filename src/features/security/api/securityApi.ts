import { apiClient } from "../../../api/client";

export interface DeviceStatusReport {
  developer_options: boolean;
  is_rooted: boolean;
  is_emulator: boolean;
  debugger_attached: boolean;
  mock_location_enabled: boolean;
  os_version?: string;
}

export interface DevicePolicy {
  developer_options_policy: "BLOCK" | "FLAG" | "OFF";
  root_policy: "BLOCK" | "FLAG" | "OFF";
  emulator_policy: "BLOCK" | "FLAG" | "OFF";
  gps_enforcement_mode: "OBSERVE" | "ENFORCE";
  device_blocked: boolean;
  submissions_allowed: boolean;
  blocking_reasons: string[];
}

export const securityApi = {
  reportDeviceStatus: async (report: DeviceStatusReport): Promise<DevicePolicy> => {
    const res = await apiClient.post<DevicePolicy>("/api/v1/security/device-status", report);
    return res.data;
  },
  getPolicy: async (): Promise<DevicePolicy> => {
    const res = await apiClient.get<DevicePolicy>("/api/v1/security/policy");
    return res.data;
  },
};
