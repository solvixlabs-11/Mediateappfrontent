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

/** Server limit of areas / Working With people on one day. */
export const MAX_PER_DAY = 5;

/** Server entries -> editable draft keyed by date. A day carries lists (several areas and people per day). */
export const entriesToDraft = (entries: EntryOut[]): Record<string, EntryInput> =>
  Object.fromEntries(
    entries.map((e) => {
      const rows = e.areas ?? [];
      const people = e.working_with_people ?? [];
      const areaIds = rows.length
        ? rows.filter((a) => a.area && !a.area_request_id).map((a) => a.area!.id)
        : e.area && !e.area_request_id ? [e.area.id] : [];
      const requestIds = rows.length
        ? rows.filter((a) => a.area_request_id).map((a) => a.area_request_id as number)
        : e.area_request_id ? [e.area_request_id] : [];
      return [
        e.work_date,
        {
          work_date: e.work_date,
          day_type: e.day_type,
          area_ids: areaIds,
          area_request_ids: requestIds,
          working_with_user_ids: people.length ? people.map((p) => p.id) : e.working_with ? [e.working_with.id] : [],
          remarks: e.remarks ?? null,
        } as EntryInput,
      ];
    }),
  );

/** Add or remove an id from a day's list, keeping the order and the per-day limit. */
export const toggleId = (list: number[] | null | undefined, id: number): number[] => {
  const cur = list ?? [];
  if (cur.includes(id)) return cur.filter((x) => x !== id);
  return cur.length >= MAX_PER_DAY ? cur : [...cur, id];
};

const hasArea = (e: EntryInput) =>
  (e.area_ids?.length ?? 0) > 0 || (e.area_request_ids?.length ?? 0) > 0 || !!e.area_id || !!e.area_request_id;

/** Draft -> full-month payload (dates without a day type are simply left out). */
export const draftToEntries = (draft: Record<string, EntryInput>): EntryInput[] =>
  Object.values(draft).sort((a, b) => a.work_date.localeCompare(b.work_date));

/** Working days that still have no area (the server refuses to submit these). */
export const incompleteDates = (draft: Record<string, EntryInput>): string[] =>
  Object.values(draft)
    .filter((e) => e.day_type === "WORKING" && !hasArea(e))
    .map((e) => e.work_date)
    .sort();
