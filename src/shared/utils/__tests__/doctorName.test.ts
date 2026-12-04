import { formatDoctorName } from "../doctorName";

describe("formatDoctorName", () => {
  it("adds a single prefix to a plain name", () => {
    expect(formatDoctorName("Asha Rao")).toBe("Dr. Asha Rao");
  });
  it("does not duplicate an existing prefix in any casing", () => {
    expect(formatDoctorName("Dr. Phone Registered")).toBe("Dr. Phone Registered");
    expect(formatDoctorName("DR Asha Rao")).toBe("Dr. Asha Rao");
    expect(formatDoctorName("dr.asha")).toBe("Dr. asha");
    expect(formatDoctorName("Dr. Dr. Asha")).toBe("Dr. Asha");
  });
  it("does not damage names that merely start with the letters dr", () => {
    expect(formatDoctorName("Drake Mehta")).toBe("Dr. Drake Mehta");
    expect(formatDoctorName("Draupadi Devi")).toBe("Dr. Draupadi Devi");
  });
  it("returns an empty string for empty input", () => {
    expect(formatDoctorName("")).toBe("");
    expect(formatDoctorName(null)).toBe("");
    expect(formatDoctorName("Dr.")).toBe("");
  });
});
