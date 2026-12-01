import { canShowReviewActions, isReviewer, reviewLabel } from "../reviewRules";

describe("canShowReviewActions", () => {
  const base = { viewerId: 10, ownerId: 99 };

  it("lets a Manager decide only while the submission is pending", () => {
    expect(canShowReviewActions({ ...base, role: "MANAGER", decision: null })).toBe(true);
    expect(canShowReviewActions({ ...base, role: "MANAGER", decision: "APPROVED" })).toBe(false);
    expect(canShowReviewActions({ ...base, role: "MANAGER", decision: "REJECTED" })).toBe(false);
  });

  it("lets an Admin decide or change a decision", () => {
    expect(canShowReviewActions({ ...base, role: "ADMIN", decision: null })).toBe(true);
    expect(canShowReviewActions({ ...base, role: "ADMIN", decision: "REJECTED" })).toBe(true);
  });

  it("never shows actions to an MR, on your own record, or before the status has loaded", () => {
    expect(canShowReviewActions({ ...base, role: "MR", decision: null })).toBe(false);
    expect(canShowReviewActions({ role: "ADMIN", viewerId: 99, ownerId: 99, decision: null })).toBe(false);
    expect(canShowReviewActions({ ...base, role: "MANAGER", decision: undefined })).toBe(false);
  });

  it("identifies reviewers and labels outcomes", () => {
    expect(isReviewer("manager")).toBe(true);
    expect(isReviewer("MR")).toBe(false);
    expect(reviewLabel(null)).toBe("Pending");
    expect(reviewLabel("APPROVED")).toBe("Approved");
    expect(reviewLabel("REJECTED")).toBe("Rejected");
  });
});
