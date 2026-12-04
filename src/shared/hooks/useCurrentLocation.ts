import { useCallback, useEffect, useRef, useState } from "react";
import { getCurrentGeoLocation, type GeoLocationResult } from "../utils/location";

export type CurrentLocationStatus = "loading" | "ready" | "unavailable";

export interface CurrentLocationState {
  status: CurrentLocationStatus;
  location: GeoLocationResult | null;
  message: string | null;
}

/**
 * Captures the device's real GPS position. It never invents coordinates: when permission is denied
 * or GPS is off, status becomes "unavailable" and callers must block submissions that need a location.
 */
export function useCurrentLocation(): CurrentLocationState & {
  refresh: () => Promise<void>;
  ensureFresh: (maxAgeMs?: number) => Promise<GeoLocationResult>;
} {
  const [state, setState] = useState<CurrentLocationState>({
    status: "loading",
    location: null,
    message: null,
  });
  const mounted = useRef(true);
  const latest = useRef<GeoLocationResult | null>(null);

  const refresh = useCallback(async () => {
    setState((prev) => ({ ...prev, status: "loading", message: null }));
    try {
      const location = await getCurrentGeoLocation();
      latest.current = location;
      if (mounted.current) setState({ status: "ready", location, message: null });
    } catch (err) {
      latest.current = null;
      if (mounted.current) {
        setState({
          status: "unavailable",
          location: null,
          message: err instanceof Error ? err.message : "Location is unavailable.",
        });
      }
    }
  }, []);

  /**
   * Returns a fix that is at most `maxAgeMs` old, taking a new one when the stored fix is older (or missing).
   * Used at submit time so a visit never carries the position from when the screen was opened.
   * Throws the real location error (permission denied, GPS off, timeout) when no fresh fix is possible.
   */
  const ensureFresh = useCallback(async (maxAgeMs = 60_000): Promise<GeoLocationResult> => {
    const current = latest.current;
    if (current && Date.now() - current.timestamp <= maxAgeMs) return current;
    try {
      const location = await getCurrentGeoLocation();
      latest.current = location;
      if (mounted.current) setState({ status: "ready", location, message: null });
      return location;
    } catch (err) {
      latest.current = null;
      if (mounted.current) {
        setState({
          status: "unavailable",
          location: null,
          message: err instanceof Error ? err.message : "Location is unavailable.",
        });
      }
      throw err;
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    void refresh();
    return () => {
      mounted.current = false;
    };
  }, [refresh]);

  return { ...state, refresh, ensureFresh };
}
