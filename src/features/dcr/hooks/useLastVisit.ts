import { useCallback, useEffect, useRef, useState } from "react";
import { dcrApi, type LastVisitDto } from "../api/dcrApi";
import { createLatestOnlyGuard, type VisitCustomerType } from "../utils/lastVisit";

export type LastVisitStatus = "idle" | "loading" | "ready" | "error";

export interface LastVisitState {
  status: LastVisitStatus;
  data: LastVisitDto | null;
  message: string | null;
}

const IDLE: LastVisitState = { status: "idle", data: null, message: null };

/**
 * Loads the latest submitted visit for the selected customer from the backend.
 * - Resets immediately when the customer changes, so the previous customer's visit is never shown for the new one.
 * - Ignores a late response for a customer that is no longer selected.
 * - Never fabricates data: an error is an error, "no visit yet" is an explicit empty state.
 */
export function useLastVisit(customerType: VisitCustomerType, customerId: number | null | undefined) {
  const [state, setState] = useState<LastVisitState>(IDLE);
  const guard = useRef(createLatestOnlyGuard()).current;

  const load = useCallback(() => {
    if (!customerId) {
      guard.cancel();
      setState(IDLE);
      return;
    }
    const token = guard.start();
    setState({ status: "loading", data: null, message: null });
    dcrApi
      .getLastVisit(customerType, customerId)
      .then((data) => {
        if (guard.isCurrent(token)) setState({ status: "ready", data, message: null });
      })
      .catch((err: unknown) => {
        if (!guard.isCurrent(token)) return;
        const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
        setState({ status: "error", data: null, message: detail || "Could not load the visit history." });
      });
  }, [customerType, customerId, guard]);

  useEffect(() => {
    load();
    return () => guard.cancel();
  }, [load, guard]);

  return { ...state, retry: load };
}
