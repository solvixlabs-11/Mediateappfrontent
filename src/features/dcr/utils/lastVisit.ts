export type VisitCustomerType = "DOCTOR" | "CHEMIST" | "STOCKIST" | "HOSPITAL";

/** "2026-05-05" -> "05 May 2026". Parsed as a calendar date (no time-zone shift). Null when it is not a valid date. */
export function formatVisitDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return null;
  const [, y, m, d] = match;
  const date = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  if (Number.isNaN(date.getTime()) || date.getUTCMonth() !== Number(m) - 1) return null;
  return date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
}

/** Backend codes such as HIGHLY_INTERESTED / SUBMITTED -> "Highly interested". No business list is hard-coded. */
export function humanizeCode(code: string | null | undefined): string | null {
  if (!code) return null;
  const text = code.replace(/_/g, " ").trim().toLowerCase();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : null;
}

export interface DirectionsTarget {
  latitude?: number | null;
  longitude?: number | null;
  address?: string | null;
}

/** Google Maps directions link built from the customer's real coordinates, else its real address. Null if neither. */
export function buildDirectionsUrl(target: DirectionsTarget): string | null {
  const { latitude, longitude, address } = target;
  const hasCoords =
    typeof latitude === "number" && typeof longitude === "number" && Number.isFinite(latitude) && Number.isFinite(longitude) &&
    !(latitude === 0 && longitude === 0);
  if (hasCoords) {
    return `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`;
  }
  const text = address?.trim();
  if (text) return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(text)}`;
  return null;
}

/**
 * Lets an async lookup be abandoned when the user picks another customer: only the response of the most
 * recently started request may update the screen, so a slow answer for the previous customer is dropped.
 */
export function createLatestOnlyGuard() {
  let current = 0;
  return {
    start(): number {
      current += 1;
      return current;
    },
    isCurrent(token: number): boolean {
      return token === current;
    },
    cancel(): void {
      current += 1;
    },
  };
}
