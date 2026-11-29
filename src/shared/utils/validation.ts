/**
 * Shared client-side validation utilities for Mediate MR Mobile (React Native).
 * Mirrors FastAPI backend and Web portal validation rules.
 */

export const INDIAN_MOBILE_REGEX = /^[6-9]\d{9}$/;
export const EMAIL_REGEX = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
export const PINCODE_REGEX = /^\d{6}$/;
export const LANDLINE_ALLOWED_CHARS_REGEX = /^[0-9+\-\s()]+$/;
export const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export interface MobileValidationOptions {
  required?: boolean;
  label?: string;
}

export interface MobileNormalizationOptions {
  stripCountryCode?: boolean;
}

/**
 * Sanitizes live input for Indian mobile number fields: retains numeric digits only and caps at 10 digits.
 */
export function sanitizeMobileInput(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.replace(/\D/g, "").slice(0, 10);
}

/**
 * Normalizes a mobile string.
 * Trims surrounding whitespace by default; pass `{ stripCountryCode: true }` when prefilling stored `+91` values on edit.
 */
export function normalizeMobileNumber(
  value?: string | null,
  options?: MobileNormalizationOptions,
): string {
  const trimmed = typeof value === "string" ? value.trim() : "";
  if (!trimmed) return "";

  if (options?.stripCountryCode) {
    const compact = trimmed.replace(/[\s\-()]/g, "");
    const e164Match = /^(?:\+91|91|0)([6-9]\d{9})$/.exec(compact);
    if (e164Match) {
      return e164Match[1];
    }
  }

  return trimmed;
}

/**
 * Returns null if the mobile number is valid (or optional empty), otherwise a user-friendly error message.
 */
export function mobileNumberValidationMessage(
  value?: string | null,
  options?: MobileValidationOptions,
): string | null {
  const label = options?.label ?? "Mobile number";
  const required = Boolean(options?.required);
  const normalized = normalizeMobileNumber(value);

  if (!normalized) {
    return required ? `${label} is required.` : null;
  }

  if (/\D/.test(normalized)) {
    return `${label} must contain numeric digits only.`;
  }

  if (normalized.length < 10) {
    return `${label} must be exactly 10 digits.`;
  }

  if (normalized.length > 10) {
    return `${label} cannot exceed 10 digits.`;
  }

  if (!INDIAN_MOBILE_REGEX.test(normalized)) {
    return `${label} must be a valid 10-digit Indian mobile starting with 6, 7, 8, or 9.`;
  }

  return null;
}

/**
 * Returns true if the mobile number satisfies Indian 10-digit rules (or is empty when optional).
 */
export function validateIndianMobile(
  value?: string | null,
  options?: MobileValidationOptions,
): boolean {
  return mobileNumberValidationMessage(value, options) === null;
}

export function isNonBlankString(value: unknown): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

export function validateEmail(
  value?: string | null,
  options?: { required?: boolean },
): boolean {
  const trimmed = typeof value === "string" ? value.trim() : "";
  if (!trimmed) return !options?.required;
  return EMAIL_REGEX.test(trimmed);
}

export function validatePincode(
  value?: string | null,
  options?: { required?: boolean },
): boolean {
  const trimmed = typeof value === "string" ? value.trim() : "";
  if (!trimmed) return !options?.required;
  return PINCODE_REGEX.test(trimmed);
}

export function validateLandlineOrPhone(
  value?: string | null,
  options?: { required?: boolean },
): boolean {
  const trimmed = typeof value === "string" ? value.trim() : "";
  if (!trimmed) return !options?.required;
  if (!LANDLINE_ALLOWED_CHARS_REGEX.test(trimmed)) return false;
  const digitCount = trimmed.replace(/\D/g, "").length;
  return digitCount >= 6 && digitCount <= 15;
}

export function validatePositiveNumber(
  value: unknown,
  options?: { required?: boolean },
): boolean {
  if (value === undefined || value === null || value === "") {
    return !options?.required;
  }
  const num = Number(value);
  return Number.isFinite(num) && num > 0;
}

export function validateNonNegativeNumber(
  value: unknown,
  options?: { required?: boolean },
): boolean {
  if (value === undefined || value === null || value === "") {
    return !options?.required;
  }
  const num = Number(value);
  return Number.isFinite(num) && num >= 0;
}

export function validatePercentage(
  value: unknown,
  options?: { required?: boolean },
): boolean {
  if (value === undefined || value === null || value === "") {
    return !options?.required;
  }
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 && num <= 100;
}

export function validateIsoDate(
  value?: string | null,
  options?: { required?: boolean },
): boolean {
  const trimmed = typeof value === "string" ? value.trim() : "";
  if (!trimmed) return !options?.required;
  if (!ISO_DATE_REGEX.test(trimmed)) return false;

  const [y, m, d] = trimmed.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() + 1 === m &&
    dt.getUTCDate() === d
  );
}

export function validateDateRange(
  startDate?: string | null,
  endDate?: string | null,
): boolean {
  if (!startDate || !endDate) return true;
  if (!validateIsoDate(startDate) || !validateIsoDate(endDate)) return false;
  return startDate.trim() <= endDate.trim();
}
