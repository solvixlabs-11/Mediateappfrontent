/**
 * Leave days, counted the same way as the server (which decides; this is only the preview on the form):
 * every calendar date from start to end, Sundays included; a one-day leave may be a half day (0.5).
 * Returns null while the dates are incomplete or the end is before the start.
 */
export function countLeaveDays(startDate: string, endDate: string, isHalfDay: boolean): number | null {
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  if (!iso.test(startDate.trim()) || !iso.test(endDate.trim())) return null;
  const start = Date.parse(`${startDate.trim()}T00:00:00Z`);
  const end = Date.parse(`${endDate.trim()}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return null;
  const days = Math.round((end - start) / 86_400_000) + 1;
  if (days === 1) return isHalfDay ? 0.5 : 1;
  return days;
}
