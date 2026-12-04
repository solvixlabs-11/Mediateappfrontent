import { buildDirectionsUrl, createLatestOnlyGuard, formatVisitDate, humanizeCode } from "../lastVisit";

describe("formatVisitDate", () => {
  it("formats a calendar date without time-zone drift", () => {
    expect(formatVisitDate("2026-05-05")).toBe("05 May 2026");
    expect(formatVisitDate("2026-12-31T23:59:59")).toBe("31 Dec 2026");
  });
  it("returns null for missing or invalid dates instead of inventing one", () => {
    expect(formatVisitDate(null)).toBeNull();
    expect(formatVisitDate("")).toBeNull();
    expect(formatVisitDate("not a date")).toBeNull();
    expect(formatVisitDate("2026-02-31")).toBeNull();
  });
});

describe("humanizeCode", () => {
  it("turns backend codes into readable text", () => {
    expect(humanizeCode("HIGHLY_INTERESTED")).toBe("Highly interested");
    expect(humanizeCode("SUBMITTED")).toBe("Submitted");
    expect(humanizeCode(null)).toBeNull();
  });
});

describe("buildDirectionsUrl", () => {
  it("prefers the customer's real coordinates", () => {
    expect(buildDirectionsUrl({ latitude: 19.05, longitude: 72.83, address: "x" })).toBe(
      "https://www.google.com/maps/dir/?api=1&destination=19.05,72.83",
    );
  });
  it("falls back to the real address, encoded", () => {
    expect(buildDirectionsUrl({ latitude: null, longitude: null, address: "12 MG Road, Pune" })).toBe(
      "https://www.google.com/maps/dir/?api=1&destination=12%20MG%20Road%2C%20Pune",
    );
  });
  it("ignores 0/0 placeholder coordinates and returns null when there is nothing real", () => {
    expect(buildDirectionsUrl({ latitude: 0, longitude: 0, address: "  " })).toBeNull();
    expect(buildDirectionsUrl({})).toBeNull();
  });
});

describe("createLatestOnlyGuard", () => {
  it("only accepts the newest request, so a slow answer for the previous customer is dropped", () => {
    const guard = createLatestOnlyGuard();
    const first = guard.start();
    const second = guard.start();
    expect(guard.isCurrent(first)).toBe(false);
    expect(guard.isCurrent(second)).toBe(true);
    guard.cancel();
    expect(guard.isCurrent(second)).toBe(false);
  });
});
