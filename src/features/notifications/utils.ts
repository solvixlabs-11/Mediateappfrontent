/** Friendly label for a notification type code (e.g. "LEAVE_REQUEST" -> "Leave request"). */
export function notificationTypeLabel(type: string | null | undefined): string {
  const t = (type || "").trim();
  if (!t) return "Notification";
  const words = t.replace(/[_-]+/g, " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
