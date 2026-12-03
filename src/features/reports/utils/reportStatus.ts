import type { ReportCatalogItem } from "../api/reportsApi";

/** Statuses the backend uses for a runnable report ("NOW" is the legacy spelling). */
const READY_STATUSES = new Set(["AVAILABLE", "NOW"]);

export function isReportReady(report: Pick<ReportCatalogItem, "status" | "is_ready">): boolean {
  if (report.is_ready === false) return false;
  return READY_STATUSES.has((report.status || "").toUpperCase());
}

/** Order used by the catalog; groups not listed keep the order the server returned them in. */
export const REPORT_GROUP_ORDER = [
  "Field Activity",
  "Doctor & Customer",
  "Plans & HR",
  "Specialty & Corporate",
  // legacy group names (older catalog versions)
  "Master Lists",
  "Attendance and Daily Work",
  "Visits",
  "Doctor Analysis",
  "Other",
];

export function sortGroupNames(names: string[]): string[] {
  const rank = (n: string) => {
    const i = REPORT_GROUP_ORDER.indexOf(n);
    return i === -1 ? REPORT_GROUP_ORDER.length : i;
  };
  return [...names].sort((a, b) => rank(a) - rank(b));
}

/** Export formats to advertise on a catalog card: only what the report really supports. */
export function exportBadges(report: Pick<ReportCatalogItem, "formats" | "available_formats">): ("PDF" | "Excel")[] {
  const formats = (report.formats ?? report.available_formats ?? ["pdf", "xlsx"]).map((f) => f.toLowerCase());
  const out: ("PDF" | "Excel")[] = [];
  if (formats.includes("pdf")) out.push("PDF");
  if (formats.includes("xlsx") || formats.includes("excel")) out.push("Excel");
  return out;
}
