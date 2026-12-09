/** Pure helpers for the manager / territory assignment state (no React, easy to test). */

export const ASSIGNMENT_REQUIRED_CODE = "TERRITORY_ASSIGNMENT_REQUIRED";

/** Shown when the server has no message of its own. */
export const ASSIGNMENT_PENDING_FALLBACK =
  "Your territory has not been assigned yet. Please contact your Admin or Manager.";

interface StatusLike {
  status?: string | null;
  enforced?: boolean | null;
  message?: string | null;
}

/** The pending banner is shown whenever the assignment is incomplete (even before the rule is enforced). */
export function isAssignmentPending(s: StatusLike | null | undefined): boolean {
  return s?.status === "PENDING";
}

/** Field actions are blocked only when the server will actually refuse them. */
export function isFieldWorkBlocked(s: StatusLike | null | undefined): boolean {
  return isAssignmentPending(s) && s?.enforced === true;
}

export function assignmentMessage(s: StatusLike | null | undefined): string {
  return s?.message?.trim() || ASSIGNMENT_PENDING_FALLBACK;
}

/** True when an API error is the server's "territory not assigned" refusal. */
export function isAssignmentRequiredError(err: unknown): boolean {
  const e = err as { response?: { status?: number; data?: { code?: string } } };
  return e?.response?.status === 403 && e.response.data?.code === ASSIGNMENT_REQUIRED_CODE;
}
