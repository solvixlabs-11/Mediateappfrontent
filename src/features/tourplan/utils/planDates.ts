import type { EntryInput, EntryOut } from "../api/tourPlanApi";

export const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const pad = (n: number) => String(n).padStart(2, "0");

export const isoDate = (year: number, month: number, day: number) => `${year}-${pad(month)}-${pad(day)}`;

export const daysInMonth = (year: number, month: number) => new Date(year, month, 0).getDate();

/** Every calendar date of the month, as ISO strings. */
export const monthDates = (year: number, month: number): string[] =>
  Array.from({ length: daysInMonth(year, month) }, (_, i) => isoDate(year, month, i + 1));

/** A plan may only be saved for the current or a future month (server enforces the same rule). */
export const canPlanMonth = (year: number, month: number, today: Date = new Date()): boolean =>
  year * 12 + month >= today.getFullYear() * 12 + (today.getMonth() + 1);

export const shiftMonth = (year: number, month: number, delta: number) => {
  const idx = year * 12 + (month - 1) + delta;
  return { year: Math.floor(idx / 12), month: (idx % 12) + 1 };
};

export const weekdayShort = (iso: string): string =>
  ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(`${iso}T00:00:00`).getDay()];

/** Server entries -> editable draft keyed by date. */
export const entriesToDraft = (entries: EntryOut[]): Record<string, EntryInput> =>
  Object.fromEntries(
    entries.map((e) => [
      e.work_date,
      {
        work_date: e.work_date,
        day_type: e.day_type,
        area_id: e.area_request_id ? null : (e.area?.id ?? null),
        area_request_id: e.area_request_id ?? null,
        working_with_user_id: e.working_with?.id ?? null,
        remarks: e.remarks ?? null,
      } as EntryInput,
    ]),
  );

/** Draft -> full-month payload (dates without a day type are simply left out). */
export const draftToEntries = (draft: Record<string, EntryInput>): EntryInput[] =>
  Object.values(draft).sort((a, b) => a.work_date.localeCompare(b.work_date));

/** Working days that still have no area (the server refuses to submit these). */
export const incompleteDates = (draft: Record<string, EntryInput>): string[] =>
  Object.values(draft)
    .filter((e) => e.day_type === "WORKING" && !e.area_id && !e.area_request_id)
    .map((e) => e.work_date)
    .sort();
