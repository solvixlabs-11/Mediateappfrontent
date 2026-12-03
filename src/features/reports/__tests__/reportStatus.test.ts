import { exportBadges, isReportReady, sortGroupNames } from "../utils/reportStatus";

describe("isReportReady", () => {
  it("treats the backend's AVAILABLE status as ready (regression: all reports showed 'Coming soon')", () => {
    expect(isReportReady({ status: "AVAILABLE" })).toBe(true);
    expect(isReportReady({ status: "NOW" })).toBe(true);
  });

  it("blocks coming-soon or explicitly not-ready reports", () => {
    expect(isReportReady({ status: "COMING_SOON" })).toBe(false);
    expect(isReportReady({ status: "AVAILABLE", is_ready: false })).toBe(false);
    expect(isReportReady({ status: "" })).toBe(false);
  });
});

describe("sortGroupNames", () => {
  it("orders known groups first and keeps unknown ones last", () => {
    expect(sortGroupNames(["Zeta", "Plans & HR", "Field Activity"])).toEqual(["Field Activity", "Plans & HR", "Zeta"]);
  });
});

describe("exportBadges", () => {
  it("advertises only the formats a report supports", () => {
    expect(exportBadges({ formats: ["screen", "xlsx"] })).toEqual(["Excel"]);
    expect(exportBadges({ formats: ["screen", "xlsx", "pdf"] })).toEqual(["PDF", "Excel"]);
    expect(exportBadges({})).toEqual(["PDF", "Excel"]);
  });
});
