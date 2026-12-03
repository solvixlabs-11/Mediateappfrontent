import type { ReviewDecision } from "../api/reviewsApi";

export type ReviewRole = "ADMIN" | "ERP ADMIN" | "MANAGER" | "MR" | string;

export function isReviewer(role: ReviewRole | undefined | null): boolean {
  const r = (role || "").toUpperCase();
  return r === "ADMIN" || r === "ERP ADMIN" || r === "MANAGER";
}

/**
 * Whether to show Approve/Reject on a submission. Display only - the server enforces the real rules:
 * a Manager only reaches their assigned MRs and can decide once; only an Admin can change a decision.
 */
export function canShowReviewActions(input: {
  role: ReviewRole | undefined | null;
  viewerId: number | undefined;
  ownerId: number;
  decision: ReviewDecision | null | undefined;
}): boolean {
  const role = (input.role || "").toUpperCase();
  if (!isReviewer(role) || input.decision === undefined) return false; // undefined = status not loaded yet
  if (input.viewerId === input.ownerId) return false;
  if (role === "MANAGER") return input.decision === null;
  return true;
}

export function reviewLabel(decision: ReviewDecision | null | undefined): string {
  if (decision === undefined) return "…";
  if (decision === null) return "Pending";
  return decision === "APPROVED" ? "Approved" : "Rejected";
}
