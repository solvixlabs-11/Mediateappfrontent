import {
  isNonBlankString,
  mobileNumberValidationMessage,
  normalizeMobileNumber,
  sanitizeMobileInput,
  validateDateRange,
  validateEmail,
  validateIndianMobile,
  validateIsoDate,
  validateLandlineOrPhone,
  validateNonNegativeNumber,
  validatePercentage,
  validatePincode,
  validatePositiveNumber,
} from "../validation";

describe("Mobile Validation Utilities", () => {
  test("validates valid 10-digit Indian mobile numbers", () => {
    expect(validateIndianMobile("9876543210")).toBe(true);
    expect(validateIndianMobile("8765432109")).toBe(true);
    expect(validateIndianMobile("7654321098")).toBe(true);
    expect(validateIndianMobile("6543210987")).toBe(true);
    expect(mobileNumberValidationMessage("9876543210")).toBeNull();
  });

  test("rejects invalid Indian mobile numbers", () => {
    expect(validateIndianMobile("987654321")).toBe(false);
    expect(validateIndianMobile("98765432101")).toBe(false);
    expect(validateIndianMobile("1234567890")).toBe(false);
    expect(validateIndianMobile("98765abc10")).toBe(false);
    expect(validateIndianMobile("", { required: true })).toBe(false);
    expect(validateIndianMobile("", { required: false })).toBe(true);
  });

  test("sanitizes live mobile input and normalizes legacy +91 records", () => {
    expect(sanitizeMobileInput("98a76b54321099")).toBe("9876543210");
    expect(normalizeMobileNumber("+919876543210", { stripCountryCode: true })).toBe("9876543210");
  });

  test("validates emails, pincodes, landlines, numbers, percentages, and dates", () => {
    expect(isNonBlankString("   ")).toBe(false);
    expect(validateEmail("mr@mediatehealthcare.com")).toBe(true);
    expect(validateEmail("not-an-email")).toBe(false);
    expect(validatePincode("411005")).toBe(true);
    expect(validatePincode("4110")).toBe(false);
    expect(validateLandlineOrPhone("022-26512345")).toBe(true);
    expect(validateLandlineOrPhone("022-abc")).toBe(false);
    expect(validatePositiveNumber(10)).toBe(true);
    expect(validatePositiveNumber(0)).toBe(false);
    expect(validateNonNegativeNumber(0)).toBe(true);
    expect(validateNonNegativeNumber(-1)).toBe(false);
    expect(validatePercentage(50)).toBe(true);
    expect(validatePercentage(120)).toBe(false);
    expect(validateIsoDate("2026-04-01")).toBe(true);
    expect(validateIsoDate("2026-02-31")).toBe(false);
    expect(validateDateRange("2026-04-01", "2026-04-10")).toBe(true);
    expect(validateDateRange("2026-04-10", "2026-04-01")).toBe(false);
  });
});
