/**
 * Number and date formatting for display. These functions are pure and
 * locale-fixed (en-US), so server and client render the same text and
 * hydration matches.
 */

const DASH = "—";

export function formatCount(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return DASH;
  const abs = Math.abs(n);
  if (abs >= 1e9) return `${trim(n / 1e9)}B`;
  if (abs >= 1e6) return `${trim(n / 1e6)}M`;
  if (abs >= 1e4) return `${trim(n / 1e3)}K`;
  return Math.round(n).toLocaleString("en-US");
}

export function formatPercent(ratio: number | null | undefined): string {
  if (ratio == null || !Number.isFinite(ratio)) return DASH;
  const pct = ratio * 100;
  const digits = pct >= 10 ? 0 : pct >= 1 ? 1 : 2;
  return `${pct.toFixed(digits)}%`;
}

export function formatMs(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms)) return DASH;
  return `${Math.round(ms).toLocaleString("en-US")} ms`;
}

export function formatUsd(n: number | null | undefined, opts: { precise?: boolean } = {}): string {
  if (n == null || !Number.isFinite(n)) return DASH;
  const digits = opts.precise || Math.abs(n) < 100 ? 2 : 0;
  return `$${n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

/** Signed relative change, e.g. +42% or −3%. */
export function formatChange(ratio: number | null | undefined): string {
  if (ratio == null || !Number.isFinite(ratio)) return DASH;
  const pct = Math.round(ratio * 100);
  return `${pct > 0 ? "+" : pct < 0 ? "−" : "±"}${Math.abs(pct)}%`;
}

/** Signed percentage-point change, e.g. +0.26pp. */
export function formatPp(pp: number | null | undefined): string {
  if (pp == null || !Number.isFinite(pp)) return DASH;
  const digits = Math.abs(pp) >= 1 ? 1 : 2;
  const text = Math.abs(pp).toFixed(digits);
  // Choose the sign from the rounded value, so -0.001 shows as ±0.00pp, not −0.00pp.
  const sign = Number(text) === 0 ? "±" : pp > 0 ? "+" : "−";
  return `${sign}${text}pp`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** `2026-10-21` → `Oct 21`; with the year: `Oct 21, 2026`. */
export function formatDay(day: string | null | undefined, withYear = false): string {
  if (!day) return DASH;
  const [y, m, d] = day.split("-");
  const month = MONTHS[Number(m) - 1];
  if (!month || !d) return day;
  return withYear ? `${month} ${Number(d)}, ${y}` : `${month} ${Number(d)}`;
}

export function formatRange(start: string | null | undefined, end: string | null | undefined): string {
  if (!start || !end) return DASH;
  if (start === end) return formatDay(start, true);
  const sameYear = start.slice(0, 4) === end.slice(0, 4);
  return `${formatDay(start, !sameYear)} – ${formatDay(end, true)}`;
}

function trim(n: number): string {
  return (Math.abs(n) >= 100 ? n.toFixed(0) : n.toFixed(1)).replace(/\.0$/, "");
}
