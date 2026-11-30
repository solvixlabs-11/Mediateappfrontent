import {
  buildMapsUrl,
  callProgress,
  countByStatus,
  filterEmployees,
  formatTimeAgo,
  getInitials,
  normalizeStatus,
  type LiveEmployeeLike,
} from "../utils/liveOverview";

const mk = (over: Partial<LiveEmployeeLike> & { user_id: number }): LiveEmployeeLike => ({
  mr_name: "Asha Rao",
  employee_code: "EMP-0001",
  territory_name: "Pune West",
  status: "VISITING",
  calls_count: 3,
  calls_target: 10,
  ...over,
});

describe("liveOverview helpers", () => {
  const items = [
    mk({ user_id: 1, status: "VISITING" }),
    mk({ user_id: 2, mr_name: "Vikram Shah", employee_code: "EMP-0002", territory_name: "Mumbai", status: "NOT_CHECKED_IN" }),
    mk({ user_id: 3, mr_name: "Neha Iyer", employee_code: "EMP-0003", territory_name: null, status: "SOMETHING_NEW" }),
  ];

  it("counts statuses and treats unknown values as not checked in", () => {
    expect(countByStatus(items)).toEqual({
      ALL: 3,
      VISITING: 1,
      CHECKED_IN: 0,
      IDLE: 0,
      NOT_CHECKED_IN: 2,
      ON_LEAVE: 0,
    });
    expect(normalizeStatus("garbage")).toBe("NOT_CHECKED_IN");
  });

  it("filters by status and by name, code or territory", () => {
    expect(filterEmployees(items, "NOT_CHECKED_IN", "").map((i) => i.user_id)).toEqual([2, 3]);
    expect(filterEmployees(items, "ALL", "vikram").map((i) => i.user_id)).toEqual([2]);
    expect(filterEmployees(items, "ALL", "emp-0003").map((i) => i.user_id)).toEqual([3]);
    expect(filterEmployees(items, "ALL", "pune").map((i) => i.user_id)).toEqual([1]);
  });

  it("computes bounded call progress", () => {
    expect(callProgress(3, 10)).toBe(30);
    expect(callProgress(15, 10)).toBe(100);
    expect(callProgress(0, 0)).toBe(0);
    expect(callProgress(2, 0)).toBe(100);
  });

  it("formats relative time", () => {
    expect(formatTimeAgo(null)).toBe("");
    expect(formatTimeAgo(0)).toBe("Just now");
    expect(formatTimeAgo(45)).toBe("45m ago");
    expect(formatTimeAgo(120)).toBe("2h ago");
    expect(formatTimeAgo(135)).toBe("2h 15m ago");
  });

  it("derives initials safely", () => {
    expect(getInitials("Asha Rao")).toBe("AR");
    expect(getInitials("  madonna ")).toBe("M");
    expect(getInitials("")).toBe("?");
  });

  it("builds a maps URL only for real coordinates", () => {
    expect(buildMapsUrl(18.52, 73.85)).toContain("18.52,73.85");
    expect(buildMapsUrl(0, 0)).toBeNull();
    expect(buildMapsUrl(null, 73)).toBeNull();
  });
});
