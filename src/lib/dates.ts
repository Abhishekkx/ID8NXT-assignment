/**
 * Date helpers for `YYYY-MM-DD` calendar days. All maths is done in UTC so
 * results don't depend on the server or browser time zone.
 */

const DAY_MS = 86_400_000;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

export function isValidIsoDate(value: string): boolean {
  if (!ISO_DAY.test(value)) return false;
  const ms = Date.parse(`${value}T00:00:00Z`);
  // Reject days that don't exist, such as 2026-02-30, which Date would roll over.
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
}

export function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
}

/** Days from `a` to `b`, counting both ends. Returns 0 when `b` is before `a`. */
export function daysInclusive(a: string, b: string): number {
  const diff = Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);
  return diff < 0 ? 0 : diff + 1;
}
