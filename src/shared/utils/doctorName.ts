/**
 * Display name for a doctor with exactly one "Dr." prefix.
 * Stored names may already start with "Dr", "Dr." or "DR." (or even repeat it); the name itself is never altered.
 */
export function formatDoctorName(name: string | null | undefined): string {
  const bare = (name ?? "").trim().replace(/^(?:dr\b\.?\s*)+/i, "").trim();
  return bare ? `Dr. ${bare}` : "";
}
