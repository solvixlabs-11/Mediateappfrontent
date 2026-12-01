import { NativeModules, Platform } from "react-native";
import * as SecureStore from "expo-secure-store";

/**
 * Device security signals. Android only (needs the native `DeviceSecurity` module, which is NOT available
 * in Expo Go - use a development or release build). iOS exposes no equivalent of Developer Options.
 *
 * These are signals, not proof: on a rooted/tampered phone they can be hidden, so the server also checks
 * GPS plausibility and keeps its own evidence.
 */
export interface DeviceSecurityStatus {
  /** false when the native module is not present (Expo Go, iOS) - nothing could be checked. */
  available: boolean;
  developerOptions: boolean;
  usbDebugging: boolean;
  isRooted: boolean;
  isEmulator: boolean;
  debuggerAttached: boolean;
  osVersion?: string;
  model?: string;
}

interface NativeDeviceSecurity {
  getStatus(): Promise<Omit<DeviceSecurityStatus, "available">>;
  openDeveloperSettings(): Promise<boolean>;
}

const native: NativeDeviceSecurity | undefined =
  Platform.OS === "android" ? (NativeModules.DeviceSecurity as NativeDeviceSecurity | undefined) : undefined;

const UNAVAILABLE: DeviceSecurityStatus = {
  available: false,
  developerOptions: false,
  usbDebugging: false,
  isRooted: false,
  isEmulator: false,
  debuggerAttached: false,
};

export async function getDeviceSecurityStatus(): Promise<DeviceSecurityStatus> {
  if (!native) return UNAVAILABLE;
  try {
    return { ...(await native.getStatus()), available: true };
  } catch {
    return UNAVAILABLE;
  }
}

export async function openDeveloperSettings(): Promise<boolean> {
  try {
    return native ? await native.openDeveloperSettings() : false;
  } catch {
    return false;
  }
}

/**
 * Developers must keep Developer Options on to run debug builds, so the block is only enforced in release
 * builds unless EXPO_PUBLIC_ENFORCE_DEV_OPTIONS=true is set.
 */
export function isEnforcementEnabled(): boolean {
  const isDev = typeof __DEV__ !== "undefined" && __DEV__;
  return !isDev || process.env.EXPO_PUBLIC_ENFORCE_DEV_OPTIONS === "true";
}

/** Whether the app must stop the user and ask them to switch Developer Options off. */
export function shouldBlockForDeveloperOptions(
  status: DeviceSecurityStatus,
  enforce: boolean = isEnforcementEnabled(),
): boolean {
  return enforce && status.available && status.developerOptions;
}

const DEVICE_ID_KEY = "mediate_device_id";
let cachedDeviceId: string | null = null;

function randomHex(len: number): string {
  let out = "";
  while (out.length < len) out += Math.floor(Math.random() * 0x100000000).toString(16).padStart(8, "0");
  return out.slice(0, len);
}

/** Stable per-install identifier (an identifier, not a secret). */
export async function getDeviceId(): Promise<string> {
  if (cachedDeviceId) return cachedDeviceId;
  try {
    const stored = await SecureStore.getItemAsync(DEVICE_ID_KEY);
    if (stored) {
      cachedDeviceId = stored;
      return stored;
    }
  } catch {
    // fall through and create one
  }
  const created = `mr-${randomHex(24)}`;
  cachedDeviceId = created;
  try {
    await SecureStore.setItemAsync(DEVICE_ID_KEY, created);
  } catch {
    // keep in memory for this run
  }
  return created;
}

export interface LoginDeviceInfo {
  device_id: string;
  platform: string;
  model?: string;
  os_version?: string;
  app_version?: string;
}

export async function buildLoginDeviceInfo(): Promise<LoginDeviceInfo> {
  const [device_id, status] = await Promise.all([getDeviceId(), getDeviceSecurityStatus()]);
  return {
    device_id,
    platform: Platform.OS,
    model: status.model?.slice(0, 100),
    os_version: status.osVersion ?? String(Platform.Version),
  };
}
