/** Display helpers for the task workflow. Status values come from the server; these are only their labels. */

export const STATUS_LABEL: Record<string, string> = {
  ASSIGNED: "Not started",
  IN_PROGRESS: "In progress",
  SUBMITTED: "Submitted",
  COMPLETED: "Completed",
  REOPENED: "Sent back",
  CANCELLED: "Cancelled",
};

export const HISTORY_LABEL: Record<string, string> = {
  CREATED: "Assigned",
  STARTED: "Started",
  PROGRESS: "Progress update",
  SUBMITTED: "Submitted for review",
  APPROVED: "Approved as completed",
  REJECTED: "Sent back",
  EDITED: "Edited",
  CANCELLED: "Cancelled",
  REOPENED: "Reopened",
};

export const PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;

export const statusLabel = (s: string): string => STATUS_LABEL[s] ?? s;

/** "17:30:00" -> "05:30 PM". */
export function formatTime12(time: string | null | undefined): string {
  if (!time) return "";
  const [h, m] = time.split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return time;
  const hh = ((h + 11) % 12) + 1;
  return `${String(hh).padStart(2, "0")}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** Typed digits -> "HH:MM" while the user types. */
export function formatTimeInput(raw: string): string {
  const d = raw.replace(/\D/g, "").slice(0, 4);
  return d.length <= 2 ? d : `${d.slice(0, 2)}:${d.slice(2)}`;
}

/** "HH:MM" (24h) -> "HH:MM:00" for the API; "" -> null; invalid -> undefined. */
export function parseTimeInput(value: string): string | null | undefined {
  const v = value.trim();
  if (!v) return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(v);
  if (!m) return undefined;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return undefined;
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}:00`;
}

/** What the assignee should do next, in plain words (or null when nothing is waiting on them). */
export function nextStepHint(status: string, mine: boolean): string | null {
  if (!mine) return status === "SUBMITTED" ? "Waiting for review" : null;
  switch (status) {
    case "ASSIGNED":
      return "Tap Start when you begin";
    case "REOPENED":
      return "Sent back: see the reason in History";
    case "IN_PROGRESS":
      return "Submit when done";
    case "SUBMITTED":
      return "Waiting for review";
    default:
      return null;
  }
}

/** The task a TASK notification is about, from its reference ("task:12:ASSIGNED"). */
export function taskIdFromReference(ref: string | null | undefined): number | null {
  const m = /^task:(\d+):/.exec(ref ?? "");
  return m ? Number(m[1]) : null;
}
