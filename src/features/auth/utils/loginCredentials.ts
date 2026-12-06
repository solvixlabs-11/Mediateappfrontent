/**
 * Client-side format checks for sign-in (every role). They only give fast feedback; the server alone decides
 * whether a Registration Code + mobile pair belongs to an active MR.
 */

const REG_CODE_INPUT = /^MED\s*-?\s*0*(\d{1,6})$/;
const INDIAN_MOBILE = /^[6-9]\d{9}$/;

/** Upper-case as the user types; codes are always capitals (MED01). */
export function formatRegCodeInput(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 12);
}

/** Canonical code (med1 -> MED01, MED118 -> MED118), or null when it is not a MED code. */
export function normalizeRegCode(value: string): string | null {
  const match = REG_CODE_INPUT.exec(value.trim().toUpperCase());
  if (!match || Number(match[1]) === 0) return null;
  return `MED${match[1].replace(/^0+/, "").padStart(2, "0")}`;
}

/** Digits only, at most 10; a pasted +91 / 0 prefix is dropped. */
export function formatMobileInput(value: string): string {
  let digits = value.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return digits.slice(0, 10);
}

export function isValidMobile(value: string): boolean {
  return INDIAN_MOBILE.test(value);
}

export interface LoginFieldErrors {
  regCode?: string;
  mobile?: string;
}

export function validateLogin(regCode: string, mobile: string): LoginFieldErrors {
  const errors: LoginFieldErrors = {};
  if (!regCode.trim()) errors.regCode = "Registration Code is required";
  else if (!normalizeRegCode(regCode)) errors.regCode = "Enter a code like MED01";
  if (!mobile) errors.mobile = "Mobile Number is required";
  else if (!isValidMobile(mobile)) errors.mobile = "Enter your 10-digit registered mobile number";
  return errors;
}
