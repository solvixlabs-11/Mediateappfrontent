/**
 * "Working With" (joint call) for a visit: the only manager an MR may name is their own
 * assigned Manager, as returned by GET /api/v1/hierarchy/me (active Manager–MR link).
 * The server rejects any other joint_manager_id.
 */

export interface WorkingWithManager {
  id: number;
  name: string;
  regCode: string | null;
  territory: string | null;
}

/** The parts of the /hierarchy/me response used here. */
export interface AssignmentLike {
  reasons?: string[] | null;
  manager?: { id: number; name: string; reg_code?: string | null } | null;
  territory?: { name: string } | null;
  parent_territory?: { name: string } | null;
}

export type ManagerUnavailableReason = "NO_MANAGER" | "MANAGER_INACTIVE";

export type WorkingWithResolution =
  | { kind: "manager"; manager: WorkingWithManager }
  | { kind: "unavailable"; reason: ManagerUnavailableReason };

export function resolveWorkingWithManager(status: AssignmentLike | null | undefined): WorkingWithResolution {
  const reasons = status?.reasons ?? [];
  const m = status?.manager;
  if (reasons.includes("MANAGER_INACTIVE")) return { kind: "unavailable", reason: "MANAGER_INACTIVE" };
  if (!m || reasons.includes("NO_MANAGER")) return { kind: "unavailable", reason: "NO_MANAGER" };
  return {
    kind: "manager",
    manager: {
      id: m.id,
      name: m.name,
      regCode: m.reg_code ?? null,
      // The manager's area is the MR's parent territory when one is mapped.
      territory: status?.parent_territory?.name ?? null,
    },
  };
}

export const UNAVAILABLE_TEXT: Record<ManagerUnavailableReason, string> = {
  NO_MANAGER: "No manager is assigned to you yet, so this visit will be saved as an independent call.",
  MANAGER_INACTIVE: "Your assigned manager is inactive, so this visit will be saved as an independent call.",
};

/** Visit payload fields for the current choice. */
export function workingWithPayload(manager: WorkingWithManager | null): {
  visit_type: "JOINT_WITH_MANAGER" | "INDEPENDENT";
  joint_manager_id: number | null;
} {
  return manager
    ? { visit_type: "JOINT_WITH_MANAGER", joint_manager_id: manager.id }
    : { visit_type: "INDEPENDENT", joint_manager_id: null };
}
