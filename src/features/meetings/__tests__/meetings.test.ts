import {
  availableMeetingActions,
  buildMeetingPayload,
  formatMeetingRange,
  isUpcoming,
  meetingTypeLabel,
  normalizeMeetingStatus,
  normalizeTime,
  type MeetingFormInput,
} from "../utils/meetings";

const valid: MeetingFormInput = {
  agenda: "Quarterly territory review",
  meetingType: "BUSINESS_REVIEW",
  date: "2026-12-01",
  startTime: "10:00",
  endTime: "11:30",
  location: " Pune HQ ",
  remarks: "",
};

describe("buildMeetingPayload", () => {
  it("builds a payload the backend accepts (naive ISO, trimmed fields, no empty remarks)", () => {
    const { payload, errors } = buildMeetingPayload(valid, "APPLIED");
    expect(errors).toEqual({});
    expect(payload).toEqual({
      agenda: "Quarterly territory review",
      meeting_type: "BUSINESS_REVIEW",
      start_date: "2026-12-01T10:00:00",
      end_date: "2026-12-01T11:30:00",
      location: "Pune HQ",
      remarks: undefined,
      status: "APPLIED",
    });
  });

  it("reports every invalid field and returns no payload", () => {
    const { payload, errors } = buildMeetingPayload(
      { ...valid, agenda: "ab", date: "2026-02-31", startTime: "25:00", endTime: "9" },
      "DRAFT",
    );
    expect(payload).toBeNull();
    expect(Object.keys(errors).sort()).toEqual(["agenda", "date", "endTime", "startTime"]);
  });

  it("rejects an end time that is not after the start", () => {
    const { errors } = buildMeetingPayload({ ...valid, startTime: "11:00", endTime: "11:00" }, "DRAFT");
    expect(errors.endTime).toMatch(/after/);
  });

  it("normalises single-digit hours", () => {
    expect(normalizeTime("9:05")).toBe("09:05");
    expect(normalizeTime("24:00")).toBeNull();
  });
});

describe("display helpers", () => {
  it("labels known and unknown meeting types", () => {
    expect(meetingTypeLabel("CYCLE_MEETING")).toBe("Cycle Meeting");
    expect(meetingTypeLabel("TEAM_LUNCH")).toBe("Team Lunch");
  });

  it("formats same-day ranges and tolerates bad input", () => {
    expect(formatMeetingRange("2026-12-01T10:00:00", "2026-12-01T11:00:00")).toContain("·");
    expect(formatMeetingRange("nonsense", "2026-12-01T11:00:00")).toBe("");
  });

  it("treats unknown statuses as drafts and detects upcoming meetings", () => {
    expect(normalizeMeetingStatus("whatever")).toBe("DRAFT");
    expect(isUpcoming("2026-12-01T10:00:00", new Date(2026, 11, 1, 9, 0))).toBe(true);
    expect(isUpcoming("2026-12-01T10:00:00", new Date(2026, 11, 1, 12, 0))).toBe(false);
  });
});

describe("availableMeetingActions", () => {
  it("lets the owner submit a draft but never decide it", () => {
    expect(availableMeetingActions({ status: "DRAFT", createdById: 5, currentUserId: 5, role: "MR" })).toEqual({
      submit: true,
      decide: false,
    });
  });

  it("lets a manager decide someone else's applied meeting only", () => {
    expect(availableMeetingActions({ status: "APPLIED", createdById: 9, currentUserId: 5, role: "MANAGER" }).decide).toBe(true);
    expect(availableMeetingActions({ status: "APPLIED", createdById: 5, currentUserId: 5, role: "MANAGER" }).decide).toBe(false);
    expect(availableMeetingActions({ status: "APPLIED", createdById: 9, currentUserId: 5, role: "MR" }).decide).toBe(false);
  });

  it("offers nothing on decided meetings", () => {
    expect(availableMeetingActions({ status: "APPROVED", createdById: 9, currentUserId: 1, role: "ADMIN" })).toEqual({
      submit: false,
      decide: false,
    });
  });
});
