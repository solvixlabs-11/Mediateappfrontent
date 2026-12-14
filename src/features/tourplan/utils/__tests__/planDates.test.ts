import {
  canPlanMonth, daysInMonth, draftToEntries, entriesToDraft, incompleteDates, monthDates, shiftMonth,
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
    expect(draft["2026-12-05"].area_id).toBeNull();
    expect(draft["2026-12-05"].area_request_id).toBe(11);
  });
});
