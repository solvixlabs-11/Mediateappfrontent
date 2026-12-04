import { addDaysIso, formatDateInput, inclusiveDays, parseIsoDate, prettyDate } from "../dates";

describe("tour date helpers", () => {
  it("formats digits as YYYY-MM-DD while typing", () => {
    expect(formatDateInput("2026")).toBe("2026");
    expect(formatDateInput("202610")).toBe("2026-10");
    expect(formatDateInput("20261005")).toBe("2026-10-05");
    expect(formatDateInput("2026-10-05xx99")).toBe("2026-10-05");
  });

  it("rejects impossible dates", () => {
    expect(parseIsoDate("2026-02-31")).toBeNull();
    expect(parseIsoDate("2026-13-01")).toBeNull();
    expect(parseIsoDate("26-10-05")).toBeNull();
    expect(parseIsoDate("2026-10-05")).not.toBeNull();
  });

  it("counts inclusive days and refuses reversed ranges", () => {
    expect(inclusiveDays("2026-10-05", "2026-10-05")).toBe(1);
    expect(inclusiveDays("2026-10-05", "2026-10-10")).toBe(6);
    expect(inclusiveDays("2026-10-10", "2026-10-05")).toBeNull();
    expect(inclusiveDays("bad", "2026-10-05")).toBeNull();
  });

  it("adds days across a month end and prettifies", () => {
    expect(addDaysIso("2026-10-30", 3)).toBe("2026-11-02");
    expect(prettyDate("2026-10-05")).toBe("05 Oct 2026");
    expect(prettyDate("nope")).toBe("nope");
  });
});
