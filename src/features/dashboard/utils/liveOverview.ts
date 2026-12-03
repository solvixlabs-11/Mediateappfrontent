/** Pure helpers for the Admin/Manager Live Overview (kept free of React Native so they are unit-testable). */

export type LiveStatus = "VISITING" | "CHECKED_IN" | "IDLE" | "NOT_CHECKED_IN" | "ON_LEAVE";
export type LiveFilter = "ALL" | LiveStatus;

export interface LiveEmployeeLike {
  user_id: number;
  mr_name: string;
  employee_code: string;
  territory_name?: string | null;
  status: string;
  calls_count: number;
  calls_target: number;
  latitude?: number | null;
  longitude?: number | null;
}

export const STATUS_ORDER: LiveStatus[] = ["VISITING", "CHECKED_IN", "IDLE", "NOT_CHECKED_IN", "ON_LEAVE"];

export const STATUS_LABEL: Record<LiveStatus, string> = {
  VISITING: "Visiting",
  CHECKED_IN: "Checked in",
  IDLE: "Idle",
  NOT_CHECKED_IN: "Not checked in",
  ON_LEAVE: "On leave",
};

export function normalizeStatus(status: string): LiveStatus {
  return (STATUS_ORDER as string[]).includes(status) ? (status as LiveStatus) : "NOT_CHECKED_IN";
}

export function countByStatus(items: LiveEmployeeLike[]): Record<LiveFilter, number> {
  const counts: Record<LiveFilter, number> = {
    ALL: items.length,
    VISITING: 0,
    CHECKED_IN: 0,
    IDLE: 0,
    NOT_CHECKED_IN: 0,
    ON_LEAVE: 0,
  };
  for (const item of items) counts[normalizeStatus(item.status)] += 1;
  return counts;
}

export function filterEmployees<T extends LiveEmployeeLike>(items: T[], filter: LiveFilter, query: string): T[] {
  const q = query.trim().toLowerCase();
  return items.filter((item) => {
    if (filter !== "ALL" && normalizeStatus(item.status) !== filter) return false;
    if (!q) return true;
    return (
      item.mr_name.toLowerCase().includes(q) ||
      item.employee_code.toLowerCase().includes(q) ||
      (item.territory_name ?? "").toLowerCase().includes(q)
    );
  });
}

export function callProgress(calls: number, target: number): number {
  if (!target || target <= 0) return calls > 0 ? 100 : 0;
  return Math.max(0, Math.min(100, Math.round((calls / target) * 100)));
}

export function formatTimeAgo(minutes?: number | null): string {
  if (minutes === null || minutes === undefined) return "";
  if (minutes <= 0) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins > 0 ? `${hrs}h ${mins}m ago` : `${hrs}h ago`;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return parts
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();
}

/** Returns a maps URL only for real coordinates (0/0 and missing values are treated as unknown). */
export function buildMapsUrl(lat?: number | null, lng?: number | null): string | null {
  if (typeof lat !== "number" || typeof lng !== "number") return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) return null;
  return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
}
