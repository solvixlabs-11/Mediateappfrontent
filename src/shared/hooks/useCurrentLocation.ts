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
export function useCurrentLocation(): CurrentLocationState & { refresh: () => Promise<void> } {
  const [state, setState] = useState<CurrentLocationState>({
    status: "loading",
    location: null,
    message: null,
  });
  const mounted = useRef(true);

  const refresh = useCallback(async () => {
    setState((prev) => ({ ...prev, status: "loading", message: null }));
    try {
      const location = await getCurrentGeoLocation();
      if (mounted.current) setState({ status: "ready", location, message: null });
    } catch (err) {
      if (mounted.current) {
        setState({
          status: "unavailable",
          location: null,
          message: err instanceof Error ? err.message : "Location is unavailable.",
        });
      }
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    void refresh();
    return () => {
      mounted.current = false;
    };
  }, [refresh]);

  return { ...state, refresh };
}
