import { ROUTES } from "../../navigation/routes";
import type { NotificationDto } from "./api/notificationsApi";
import { taskIdFromReference } from "../tasks/utils/taskUi";

/** Friendly label for a notification type code (e.g. "LEAVE_REQUEST" -> "Leave request"). */
export function notificationTypeLabel(type: string | null | undefined): string {
  const t = (type || "").trim();
  if (!t) return "Notification";
  const words = t.replace(/[_-]+/g, " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The approval a notification is about (worked out by the server for the signed-in user). */
export type NotificationActionDto = NonNullable<NotificationDto["action"]>;

export type NotificationTab = "Received" | "Applied" | "Resolved";
export type BadgeTone = "approved" | "rejected" | "pending" | "neutral";

/** True while the signed-in user may still approve / reject this notification's request. */
export const canAct = (n: Pick<NotificationDto, "action">): boolean => n.action?.can_act === true;

/**
 * Which tab a notification shows under.
 *  - Resolved: its request has been decided (Approved / Rejected / Returned / Cancelled / superseded).
 *  - Applied: it is about my own request ("Your Tour Plan was approved").
 *  - Received: everything else, i.e. waiting for me, plus general notices. A request someone has already decided
 *    leaves Received and moves to Resolved.
 */
export function belongsToTab(n: Pick<NotificationDto, "action">, tab: NotificationTab): boolean {
  const a = n.action;
  const decided = !!a && a.status !== "PENDING";
  if (tab === "Resolved") return decided;
  if (tab === "Applied") return a?.role === "REQUESTER";
  return !(a && a.role === "APPROVER" && decided);
}

export interface NotificationTarget {
  route: string;
  params: Record<string, unknown>;
}

/**
 * The screen a notification opens, where the approver sees the whole request and decides.
 * Only for requests waiting on / handled by the signed-in approver; notices about their own requests and general
 * notices open the message sheet instead.
 *  - Tour Plan: Team Plans, with that plan open (every date, areas, Working With; Approve / Reject / Return there)
 *  - Area change: Team Plans (the "Area changes awaiting you" list)
 *  - Leave: Approvals inbox, on that request
 */
export function notificationTarget(
  n: Pick<NotificationDto, "action"> & Partial<Pick<NotificationDto, "notification_type" | "reference_id">>,
): NotificationTarget | null {
  // A task notification (assigned, submitted, sent back, reminder...) opens that task
  if ((n.notification_type || "").toUpperCase() === "TASK") {
    const taskId = taskIdFromReference(n.reference_id);
    if (taskId) return { route: "Tasks", params: { openTaskId: taskId } };
  }
  const a = n.action;
  if (!a || a.role !== "APPROVER") return null;
  switch (a.kind) {
    case "TOURPLAN":
      return { route: ROUTES.TeamTourPlans, params: { planId: a.entity_id } };
    case "CHANGE_REQUEST":
      return { route: ROUTES.TeamTourPlans, params: { changeId: a.entity_id } };
    case "LEAVE":
      return { route: ROUTES.ApprovalsInbox, params: { focusId: a.entity_id } };
    default:
      return null;
  }
}

const STATUS_TEXT: Record<string, string> = {
  PENDING: "Pending",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  RETURNED: "Returned",
  CANCELLED: "Cancelled",
  CLOSED: "Updated",
};

/** Status badge for a notification that is about a request; null for general notices. */
export function statusBadge(n: Pick<NotificationDto, "action">): { text: string; tone: BadgeTone } | null {
  const a = n.action;
  if (!a) return null;
  const tone: BadgeTone =
    a.status === "APPROVED" ? "approved" : a.status === "REJECTED" ? "rejected" : a.status === "PENDING" ? "pending" : "neutral";
  return { text: STATUS_TEXT[a.status] ?? a.status, tone };
}

/** A few `Label: value` lines for the card (the full list is in the detail sheet). */
export function cardDetailLines(a: NotificationActionDto, max = 3): string[] {
  return (a.fields ?? []).slice(0, max).map((f) => `${f.label}: ${f.value}`);
}
