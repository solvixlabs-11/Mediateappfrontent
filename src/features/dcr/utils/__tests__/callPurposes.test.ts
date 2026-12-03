import {
  CALL_PURPOSES,
  callPurposeLabel,
  type VisitCustomerType,
} from "../callPurposes";

describe("call purposes", () => {
  const types: VisitCustomerType[] = ["DOCTOR", "CHEMIST", "STOCKIST"];

  it("offers exactly Group, Regular and Reminder for every visit type, with unique codes", () => {
    for (const t of types) {
      expect(CALL_PURPOSES[t].map((p) => p.key)).toEqual(["GROUP", "REGULAR", "REMINDER"]);
      const codes = CALL_PURPOSES[t].map((p) => p.code);
      expect(new Set(codes).size).toBe(codes.length);
    }
  });

  it("keeps the doctor wording and uses plain call names for chemist and stockist", () => {
    expect(callPurposeLabel("DOCTOR", "REGULAR")).toBe("Regular Sample Call");
    expect(callPurposeLabel("CHEMIST", "REMINDER")).toBe("Reminder Call");
    expect(callPurposeLabel("STOCKIST", "GROUP")).toBe("Group Call");
  });
});
