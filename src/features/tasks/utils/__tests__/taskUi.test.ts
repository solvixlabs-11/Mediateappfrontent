import { formatTime12, formatTimeInput, nextStepHint, parseTimeInput, taskIdFromReference } from "../taskUi";

describe("task UI helpers", () => {
  it("parses typed due times", () => {
    expect(parseTimeInput("")).toBeNull();
    expect(parseTimeInput("9:05")).toBe("09:05:00");
    expect(parseTimeInput("17:30")).toBe("17:30:00");
    expect(parseTimeInput("24:00")).toBeUndefined();
    expect(parseTimeInput("ab")).toBeUndefined();
    expect(formatTimeInput("1730")).toBe("17:30");
  });

  it("shows 12-hour times", () => {
    expect(formatTime12("17:30:00")).toBe("05:30 PM");
    expect(formatTime12("00:15:00")).toBe("12:15 AM");
    expect(formatTime12(null)).toBe("");
  });

  it("finds the task in a notification reference", () => {
    expect(taskIdFromReference("task:52:ASSIGNED")).toBe(52);
    expect(taskIdFromReference("task:7:SUBMITTED:2")).toBe(7);
    expect(taskIdFromReference("att:remind:IN:2026-12-17")).toBeNull();
    expect(taskIdFromReference(null)).toBeNull();
  });

  it("never suggests completing a task directly", () => {
    expect(nextStepHint("IN_PROGRESS", true)).toBe("Submit when done");
    expect(nextStepHint("SUBMITTED", true)).toBe("Waiting for review");
    expect(nextStepHint("ASSIGNED", false)).toBeNull();
  });
});
