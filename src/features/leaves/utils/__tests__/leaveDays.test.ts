import { countLeaveDays } from "../leaveDays";

describe("countLeaveDays", () => {
  it("counts every calendar date from start to end, Sundays included", () => {
    expect(countLeaveDays("2032-03-01", "2032-03-03", false)).toBe(3);
    expect(countLeaveDays("2032-03-05", "2032-03-11", false)).toBe(7); // spans a Sunday
  });

  it("allows a half day only for a one-day leave", () => {
    expect(countLeaveDays("2032-03-10", "2032-03-10", true)).toBe(0.5);
    expect(countLeaveDays("2032-03-10", "2032-03-10", false)).toBe(1);
    expect(countLeaveDays("2032-03-10", "2032-03-12", true)).toBe(3);
  });

  it("handles month ends and leap years", () => {
    expect(countLeaveDays("2032-02-28", "2032-03-01", false)).toBe(3); // 2032 is a leap year
  });

  it("returns null for incomplete or reversed dates", () => {
    expect(countLeaveDays("2032-03-1", "2032-03-03", false)).toBeNull();
    expect(countLeaveDays("2032-03-05", "2032-03-01", false)).toBeNull();
  });
});
