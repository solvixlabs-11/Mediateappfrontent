import { ratingNeedsFollowUp, ratingRemark } from "../rating";

describe("visit rating helpers", () => {
  it("does not invent a remark for an unrated visit", () => {
    expect(ratingRemark(0, "Doctor call")).toBeUndefined();
  });
  it("describes a real rating", () => {
    expect(ratingRemark(4, "Doctor call")).toBe("Doctor call recorded with 4 star rating.");
  });
  it("suggests a follow-up only for ratings 1 and 2", () => {
    expect([0, 1, 2, 3, 4, 5].map(ratingNeedsFollowUp)).toEqual([false, true, true, false, false, false]);
  });
});
