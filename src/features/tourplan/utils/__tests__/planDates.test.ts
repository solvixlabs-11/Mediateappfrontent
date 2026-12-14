import {
  MAX_PER_DAY, canPlanMonth, daysInMonth, draftToEntries, entriesToDraft, incompleteDates, monthDates, shiftMonth,
  toggleId,
} from "../planDates";

describe("planDates", () => {
  it("lists every date of a month, including leap February", () => {
    expect(daysInMonth(2028, 2)).toBe(29);
    expect(monthDates(2026, 12)).toHaveLength(31);
    expect(monthDates(2026, 12)[0]).toBe("2026-12-01");
  });

  it("shifts across year boundaries", () => {
    expect(shiftMonth(2026, 12, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftMonth(2026, 1, -1)).toEqual({ year: 2025, month: 12 });
  });

  it("allows only the current or a future month", () => {
    const today = new Date(2026, 11, 14);
    expect(canPlanMonth(2026, 12, today)).toBe(true);
    expect(canPlanMonth(2027, 1, today)).toBe(true);
    expect(canPlanMonth(2026, 11, today)).toBe(false);
  });

  it("flags working days with no area and sorts the payload", () => {
    const draft = {
      "2026-12-03": { work_date: "2026-12-03", day_type: "WORKING", area_id: null },
      "2026-12-02": { work_date: "2026-12-02", day_type: "WORKING", area_id: 9 },
      "2026-12-01": { work_date: "2026-12-01", day_type: "WEEKLY_OFF" },
    } as never;
    expect(incompleteDates(draft)).toEqual(["2026-12-03"]);
    expect(draftToEntries(draft).map((e) => e.work_date)).toEqual(["2026-12-01", "2026-12-02", "2026-12-03"]);
  });

  it("keeps a requested area as a request, not as an assigned area", () => {
    const draft = entriesToDraft([
      { id: 1, work_date: "2026-12-05", day_type: "WORKING", area: { id: 4 }, area_request_id: 11 },
    ] as never);
    expect(draft["2026-12-05"].area_ids).toEqual([]);
    expect(draft["2026-12-05"].area_request_ids).toEqual([11]);
  });

  it("reads every area and Working With person of a day", () => {
    const draft = entriesToDraft([
      {
        id: 2, work_date: "2026-12-06", day_type: "WORKING", area: { id: 4 },
        areas: [{ area: { id: 4 } }, { area: { id: 7 } }, { area: null, area_request_id: 12 }],
        working_with: { id: 30 }, working_with_people: [{ id: 30 }, { id: 31 }],
      },
    ] as never);
    const day = draft["2026-12-06"];
    expect(day.area_ids).toEqual([4, 7]);
    expect(day.area_request_ids).toEqual([12]);
    expect(day.working_with_user_ids).toEqual([30, 31]);
    expect(incompleteDates(draft)).toEqual([]);
  });

  it("toggles ids within the per-day limit", () => {
    expect(toggleId([1, 2], 2)).toEqual([1]);
    expect(toggleId(undefined, 3)).toEqual([3]);
    const full = Array.from({ length: MAX_PER_DAY }, (_, i) => i + 1);
    expect(toggleId(full, 99)).toEqual(full);
  });
});
