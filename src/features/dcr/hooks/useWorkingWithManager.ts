import { useCallback, useEffect, useState } from "react";
import { assignmentApi } from "../../assignment/api/assignmentApi";
import { resolveWorkingWithManager, type WorkingWithResolution } from "../utils/workingWith";

export type WorkingWithState =
  | { status: "loading" }
  | { status: "error" }
  | ({ status: "ready" } & WorkingWithResolution);

/** Loads the signed-in MR's assigned manager for the visit "Working With" box. */
export function useWorkingWithManager(): { state: WorkingWithState; reload: () => void } {
  const [state, setState] = useState<WorkingWithState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    assignmentApi
      .getMine()
      .then((res) => {
        if (alive) setState({ status: "ready", ...resolveWorkingWithManager(res) });
      })
      .catch(() => {
        if (alive) setState({ status: "error" });
      });
    return () => {
      alive = false;
    };
  }, [attempt]);

  const reload = useCallback(() => {
    setState({ status: "loading" });
    setAttempt((n) => n + 1);
  }, []);

  return { state, reload };
}
