import {
  ASSIGNMENT_PENDING_FALLBACK,
  assignmentMessage,
  isAssignmentPending,
  isAssignmentRequiredError,
  isFieldWorkBlocked,
} from "../utils/assignment";

describe("assignment helpers", () => {
  it("treats PENDING as pending but only blocks when enforced", () => {
    expect(isAssignmentPending({ status: "PENDING", enforced: false })).toBe(true);
    expect(isFieldWorkBlocked({ status: "PENDING", enforced: false })).toBe(false);
    expect(isFieldWorkBlocked({ status: "PENDING", enforced: true })).toBe(true);
  });

  it("never blocks an assigned user or an admin", () => {
    expect(isFieldWorkBlocked({ status: "ACTIVE", enforced: true })).toBe(false);
    expect(isFieldWorkBlocked({ status: "NOT_REQUIRED", enforced: true })).toBe(false);
    expect(isFieldWorkBlocked(null)).toBe(false);
  });

  it("uses the server message and falls back to the required wording", () => {
    expect(assignmentMessage({ message: "Custom" })).toBe("Custom");
    expect(assignmentMessage(null)).toBe(ASSIGNMENT_PENDING_FALLBACK);
    expect(ASSIGNMENT_PENDING_FALLBACK).toBe(
      "Your territory has not been assigned yet. Please contact your Admin or Manager.",
    );
  });

  it("recognises the server refusal code", () => {
    const err = { response: { status: 403, data: { code: "TERRITORY_ASSIGNMENT_REQUIRED" } } };
    expect(isAssignmentRequiredError(err)).toBe(true);
    expect(isAssignmentRequiredError({ response: { status: 403, data: { code: "OTHER" } } })).toBe(false);
    expect(isAssignmentRequiredError(new Error("x"))).toBe(false);
  });
});
