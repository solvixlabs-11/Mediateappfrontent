import {
  formatMobileInput,
  formatRegCodeInput,
  isValidMobile,
  normalizeRegCode,
  validateLogin,
} from "../utils/loginCredentials";

describe("Sign-in credential checks", () => {
  it("always shows the code in capitals", () => {
    expect(formatRegCodeInput("med01")).toBe("MED01");
    expect(formatRegCodeInput("me d 1!")).toBe("MED1");
  });

  it.each([
    ["MED01", "MED01"],
    ["med1", "MED01"],
    ["MED001", "MED01"],
    ["med118", "MED118"],
    ["MED10", "MED10"],
  ])("normalises %s to %s", (raw, canonical) => {
    expect(normalizeRegCode(raw)).toBe(canonical);
  });

  it.each(["MD01", "MED", "MED0", "EMP-0001", "01"])("rejects %s", (raw) => {
    expect(normalizeRegCode(raw)).toBeNull();
  });

  it("keeps only the 10-digit mobile, dropping a pasted +91 or 0", () => {
    expect(formatMobileInput("+91 98611-66734")).toBe("9861166734");
    expect(formatMobileInput("098611 66734")).toBe("9861166734");
    expect(formatMobileInput("98611 66734")).toBe("9861166734");
    expect(formatMobileInput("98611667345")).toBe("9861166734");
  });

  it("accepts only Indian mobile numbers", () => {
    expect(isValidMobile("9861166734")).toBe(true);
    expect(isValidMobile("5861166734")).toBe(false);
    expect(isValidMobile("986116673")).toBe(false);
  });

  it("reports per-field errors", () => {
    expect(validateLogin("", "")).toEqual({
      regCode: "Registration Code is required",
      mobile: "Mobile Number is required",
    });
    expect(validateLogin("XYZ", "123")).toEqual({
      regCode: "Enter a code like MED01",
      mobile: "Enter your 10-digit registered mobile number",
    });
    expect(validateLogin("MED01", "8238848764")).toEqual({});
  });
});
