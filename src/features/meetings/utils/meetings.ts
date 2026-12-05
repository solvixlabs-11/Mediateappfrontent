/** Pure helpers for the Meetings screen (no React Native imports, so they are unit-testable). */

export type MeetingStatus = "DRAFT" | "APPLIED" | "APPROVED" | "REJECTED";
export type MeetingTab = "ALL" | "DRAFTS" | "APPLIED" | "RECEIVED";

export const MEETING_TYPES: { value: string; label: string }[] = [
  { value: "CYCLE_MEETING", label: "Cycle Meeting" },
  { value: "BUSINESS_REVIEW", label: "Business Review" },
  { value: "FIELD_TRAINING", label: "Field Training" },
  { value: "ANNUAL_CONFERENCE", label: "Annual Conference" },
  { value: "CONFERENCE_MEETING", label: "Conference Meeting" },
  { value: "STAFF_MEETING", label: "Staff Meeting" },
  { value: "MANAGER_MEETING", label: "Manager Meeting" },
];

/** Type-specific input definition served by GET /meetings/types (the backend is the source of truth). */
export interface MeetingFieldDef {
  key: string;
  label: string;
  kind: string; // text | textarea | number
  required: boolean;
  max_length: number;
  min_value?: number | null;
  max_value?: number | null;
  placeholder?: string | null;
}

export function meetingTypeLabel(value: string): string {
  return (
    MEETING_TYPES.find((t) => t.value === value)?.label ??
    value
      .toLowerCase()
      .split("_")
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ")
  );
}

export const MEETING_STATUS_LABEL: Record<MeetingStatus, string> = {
  DRAFT: "Draft",
  APPLIED: "Awaiting approval",
  APPROVED: "Approved",
  REJECTED: "Rejected",
};

export function normalizeMeetingStatus(status: string): MeetingStatus {
  const s = (status || "").toUpperCase();
  return s === "APPLIED" || s === "APPROVED" || s === "REJECTED" ? (s as MeetingStatus) : "DRAFT";
}

export interface MeetingFormInput {
  agenda: string;
  meetingType: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:MM (24h)
  endTime: string; // HH:MM (24h)
  location: string;
  remarks: string;
  details?: Record<string, string>;
}

export interface MeetingPayload {
  agenda: string;
  meeting_type: string;
  start_date: string;
  end_date: string;
  location?: string;
  remarks?: string;
  details?: Record<string, string | number>;
  status: "DRAFT" | "APPLIED";
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]?\d|2[0-3]):([0-5]\d)$/;

function isRealDate(value: string): boolean {
  const m = DATE_RE.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(y, mo - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d;
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

export function normalizeTime(value: string): string | null {
  const m = TIME_RE.exec(value.trim());
  return m ? `${pad(Number(m[1]))}:${m[2]}` : null;
}

/** Validates the form and builds the API payload; returns field errors instead of throwing. */
export function buildMeetingPayload(
  input: MeetingFormInput,
  status: "DRAFT" | "APPLIED",
  fields: MeetingFieldDef[] = [],
): {
  payload: MeetingPayload | null;
  errors: Partial<Record<keyof MeetingFormInput, string>>;
  detailErrors: Record<string, string>;
} {
  const errors: Partial<Record<keyof MeetingFormInput, string>> = {};
  const detailErrors: Record<string, string> = {};
  const details: Record<string, string | number> = {};
  for (const f of fields) {
    const raw = (input.details?.[f.key] ?? "").trim();
    if (!raw) {
      if (f.required) detailErrors[f.key] = `${f.label} is required.`;
      continue;
    }
    if (f.kind === "number") {
      const n = Number(raw);
      if (!/^\d+$/.test(raw) || (f.min_value != null && n < f.min_value) || (f.max_value != null && n > f.max_value)) {
        detailErrors[f.key] = `${f.label} must be a whole number${f.min_value != null ? ` of at least ${f.min_value}` : ""}.`;
      } else details[f.key] = n;
    } else if (raw.length > f.max_length) {
      detailErrors[f.key] = `${f.label} must be ${f.max_length} characters or fewer.`;
    } else details[f.key] = raw;
  }
  const agenda = input.agenda.trim();
  if (agenda.length < 3) errors.agenda = "Enter an agenda (at least 3 characters).";
  if (agenda.length > 255) errors.agenda = "Agenda must be 255 characters or fewer.";
  if (!isRealDate(input.date.trim())) errors.date = "Use a valid date as YYYY-MM-DD.";
  const start = normalizeTime(input.startTime);
  const end = normalizeTime(input.endTime);
  if (!start) errors.startTime = "Use 24-hour time, e.g. 10:30.";
  if (!end) errors.endTime = "Use 24-hour time, e.g. 11:30.";
  if (start && end && !errors.date && end <= start) errors.endTime = "End time must be after the start time.";
  if (input.location.trim().length > 255) errors.location = "Location must be 255 characters or fewer.";

  if (Object.keys(errors).length > 0 || Object.keys(detailErrors).length > 0) {
    return { payload: null, errors, detailErrors };
  }

  const day = input.date.trim();
  return {
    errors,
    detailErrors,
    payload: {
      agenda,
      meeting_type: input.meetingType,
      // Wall-clock times are sent without an offset, matching what the web admin panel sends.
      start_date: `${day}T${start}:00`,
      end_date: `${day}T${end}:00`,
      location: input.location.trim() || undefined,
      remarks: input.remarks.trim() || undefined,
      details: Object.keys(details).length > 0 ? details : undefined,
      status,
    },
  };
}

function parseNaive(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(iso || "");
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]));
}

/** e.g. "Tue, 1 Dec · 10:00 am – 11:00 am" built from the server's naive ISO timestamps. */
export function formatMeetingRange(startIso: string, endIso: string): string {
  const s = parseNaive(startIso);
  const e = parseNaive(endIso);
  if (!s || !e) return "";
  const dayFmt = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short" });
  const shortDay = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" });
  const time = (d: Date) => new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", hour12: true }).format(d);
  if (s.toDateString() === e.toDateString()) return `${dayFmt.format(s)} · ${time(s)} – ${time(e)}`;
  return `${dayFmt.format(s)} ${time(s)} → ${shortDay.format(e)} ${time(e)}`;
}

export function isUpcoming(startIso: string, now: Date = new Date()): boolean {
  const s = parseNaive(startIso);
  return !!s && s.getTime() >= now.getTime();
}

export interface MeetingActionContext {
  status: string;
  createdById: number;
  currentUserId: number;
  role: string; // upper-case role code
}

/** What the current user may do with a meeting; the server remains the authority. */
export function availableMeetingActions(ctx: MeetingActionContext): { submit: boolean; decide: boolean } {
  const status = normalizeMeetingStatus(ctx.status);
  const isAdmin = ctx.role === "ADMIN" || ctx.role === "ERP ADMIN";
  const isOwner = ctx.createdById === ctx.currentUserId;
  return {
    submit: status === "DRAFT" && (isOwner || isAdmin),
    decide: status === "APPLIED" && (isAdmin || (ctx.role === "MANAGER" && !isOwner)),
  };
}
