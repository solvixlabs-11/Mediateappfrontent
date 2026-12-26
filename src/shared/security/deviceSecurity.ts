import { NativeModules, Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
export { recordLocationReading, recentMockLocationDetected, onMockLocationDetected, MOCK_READING_WINDOW_MS } from "./mockLocation";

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
  /** Debuggable (developer) build, decided natively at compile time. Release APKs always report false. */
  debugBuild: boolean;
  /** Legacy "Allow mock locations" switch (Android 5.1 and older only). */
  mockLocationSetting: boolean;
  appVersion?: string;
  osVersion?: string;
  model?: string;
}

interface NativeDeviceSecurity {
  getStatus(): Promise<Omit<DeviceSecurityStatus, "available">>;
  openDeveloperSettings(): Promise<boolean>;
  getClock?(): Promise<DeviceClock>;
}

/** Milliseconds since boot (cannot be changed by the user) and the boot count. */
export interface DeviceClock {
  elapsedMs: number;
  bootCount: number;
}

const native: NativeDeviceSecurity | undefined =
  Platform.OS === "android" ? (NativeModules?.DeviceSecurity as NativeDeviceSecurity | undefined) : undefined;

const UNAVAILABLE: DeviceSecurityStatus = {
  available: false,
  developerOptions: false,
  usbDebugging: false,
  isRooted: false,
  isEmulator: false,
  debuggerAttached: false,
  debugBuild: false,
  mockLocationSetting: false,
};

/** The phone's boot clock, or null when unavailable (iOS, or a build without the method). */
export async function getDeviceClock(): Promise<DeviceClock | null> {
  if (!native?.getClock) return null;
  try {
    const c = await native.getClock();
    return typeof c?.elapsedMs === "number" ? c : null;
  } catch {
    return null;
  }
}

export async function getDeviceSecurityStatus(): Promise<DeviceSecurityStatus> {
  if (!native) return UNAVAILABLE;
  try {
    const raw = await native.getStatus();
    return {
      ...UNAVAILABLE,
      ...raw,
      // Older native builds do not report these; treat them as a release build with no legacy mock switch.
      debugBuild: raw.debugBuild ?? false,
      mockLocationSetting: raw.mockLocationSetting ?? false,
      available: true,
    };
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

/** Server posture codes that lock the app behind the security gate (submissions are refused anyway). */
export const GATE_BLOCK_REASONS = [
  "DEVELOPER_OPTIONS_ENABLED",
  "MOCK_LOCATION_ENABLED",
  "ROOTED_DEVICE",
  "EMULATOR",
  "INTEGRITY_FAILED",
] as const;

export interface ServerPostureVerdict {
  blocking_reasons: string[];
  flagged_reasons?: string[];
  debug_overrides_allowed?: boolean;
}

export interface GateDecision {
  block: boolean;
  /** Codes that block (gate shown). */
  reasons: string[];
  /** Codes the server records but allows: shown as a gentle, rate-limited warning. */
  warnings: string[];
}

/**
 * Decide whether the security gate must stop the user.
 *
 * Online, the server's verdict is authoritative (it alone knows the admin policy and whether this is a
 * production server, where debug-build exemptions never apply). Offline, a release build still blocks
 * Developer Options locally; a debug build does not, unless EXPO_PUBLIC_ENFORCE_DEV_OPTIONS=true.
 */
export function decideGate(
  status: DeviceSecurityStatus,
  verdict: ServerPostureVerdict | null,
  enforceLocally: boolean = isEnforcementEnabled() && !status.debugBuild,
): GateDecision {
  if (!status.available) return { block: false, reasons: [], warnings: [] };
  if (verdict) {
    const reasons = verdict.blocking_reasons.filter((r) => (GATE_BLOCK_REASONS as readonly string[]).includes(r));
    // Developers on an exempt debug build should not be nagged about their own Developer Options.
    const warnings = (verdict.flagged_reasons ?? []).filter(
      (r) => !(verdict.debug_overrides_allowed && status.debugBuild && (r === "DEVELOPER_OPTIONS_ENABLED" || r === "EMULATOR")),
    );
    return { block: reasons.length > 0, reasons, warnings };
  }
  const local = enforceLocally && status.developerOptions ? ["DEVELOPER_OPTIONS_ENABLED"] : [];
  return { block: local.length > 0, reasons: local, warnings: [] };
}

const DEVICE_ID_KEY = "mediate_device_id";
let cachedDeviceId: string | null = null;

function randomHex(len: number): string {
  let out = "";
  while (out.length < len) out += Math.floor(Math.random() * 0x100000000).toString(16).padStart(8, "0");
  return out.slice(0, len);
}

/**
 * The stored device ID could not be read (secure storage error, not "no ID yet").
 * Sign-in stops instead of inventing a new ID: a new ID would replace the stored one, and the server's
 * one-device rule would then treat this phone as a different device ("signed in on another device").
 */
export class DeviceIdUnavailableError extends Error {
  constructor() {
    super("Couldn't read this phone's secure storage. Please try again.");
    this.name = "DeviceIdUnavailableError";
  }
}

/** Reads the stored ID, retrying once after a short pause; throws DeviceIdUnavailableError if it stays unreadable. */
async function readStoredDeviceId(): Promise<string | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await SecureStore.getItemAsync(DEVICE_ID_KEY);
    } catch {
      if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  throw new DeviceIdUnavailableError();
}

/** Test-only: forget the in-memory ID. */
export function __resetDeviceIdCacheForTests(): void {
  cachedDeviceId = null;
}

/** Stable per-install identifier (an identifier, not a secret). */
export async function getDeviceId(): Promise<string> {
  if (cachedDeviceId) return cachedDeviceId;
  const stored = await readStoredDeviceId();
  if (stored) {
    cachedDeviceId = stored;
    return stored;
  }
  // Only a successful read that found nothing creates a new ID.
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
