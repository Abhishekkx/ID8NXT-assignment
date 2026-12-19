import { median } from "../data/clean";
import type { DailyPoint, ServiceTrend, TrendSignal, WindowStats } from "./types";

/**
 * Is a service getting worse?
 *
 * Compares the last N days of the selected range with the N days before,
 * where N = min(7, half the range). Seven-day windows each include a
 * weekend, so the weekend traffic dip doesn't look like a change.
 *
 * Rules (all tunable here, all covered by tests):
 * - p95: critical at +50% and +50 ms; warning at +20% and +20 ms. Uses the
 *   median of daily p95, so one bad day can't raise an alarm. The minimum
 *   in ms stops a 6 → 12 ms change on a fast service from being flagged.
 * - Error rate: critical at 2x and +0.5pp, or 5% or more in absolute
 *   terms; warning at 1.5x and +0.2pp.
 * - Cost: warning at +30% mean daily spend. Never critical: higher spend
 *   is worth looking at but isn't an incident.
 * A window needs data on at least half its days, or the result is
 * "insufficient" rather than a guess.
 */
export const TREND_RULES = {
  maxWindowDays: 7,
  minWindowDays: 2,
  p95: {
    critical: { ratio: 1.5, minDeltaMs: 50 },
    warning: { ratio: 1.2, minDeltaMs: 20 },
  },
  errorRate: {
    critical: { ratio: 2, minDeltaPp: 0.5, absolute: 0.05 },
    warning: { ratio: 1.5, minDeltaPp: 0.2 },
  },
  cost: { warning: { ratio: 1.3 } },
} as const;

export function assessTrend(service: string, daily: DailyPoint[]): ServiceTrend {
  const windowDays = Math.min(TREND_RULES.maxWindowDays, Math.floor(daily.length / 2));
  const base: ServiceTrend = {
    service,
    status: "insufficient",
    windowDays,
    current: null,
    previous: null,
    p95Change: null,
    errorRateChangePp: null,
    costChange: null,
    signals: [],
    degradingSince: null,
  };
  if (windowDays < TREND_RULES.minWindowDays) return base;

  const currentDays = daily.slice(-windowDays);
  const previousDays = daily.slice(-2 * windowDays, -windowDays);
  const current = windowStats(currentDays);
  const previous = windowStats(previousDays);
  base.current = current;
  base.previous = previous;

  const minDays = Math.ceil(windowDays / 2);
  if (current.daysWithData < minDays || previous.daysWithData < minDays) return base;

  const signals: TrendSignal[] = [];

  // Latency.
  if (current.p95Ms !== null && previous.p95Ms !== null && previous.p95Ms > 0) {
    const ratio = current.p95Ms / previous.p95Ms;
    const delta = current.p95Ms - previous.p95Ms;
    base.p95Change = ratio - 1;
    const { critical, warning } = TREND_RULES.p95;
    const severity =
      ratio >= critical.ratio && delta >= critical.minDeltaMs
        ? "critical"
        : ratio >= warning.ratio && delta >= warning.minDeltaMs
          ? "warning"
          : null;
    if (severity) {
      signals.push({
        metric: "p95",
        severity,
        message: `p95 latency up ${pct(ratio - 1)} (${ms(previous.p95Ms)} → ${ms(current.p95Ms)})`,
      });
    }
  }

  // Error rate.
  if (current.errorRate !== null) {
    const { critical, warning } = TREND_RULES.errorRate;
    let severity: TrendSignal["severity"] | null = null;
    let message = "";
    if (previous.errorRate !== null) {
      const deltaPp = (current.errorRate - previous.errorRate) * 100;
      base.errorRateChangePp = deltaPp;
      const ratio = previous.errorRate > 0 ? current.errorRate / previous.errorRate : Infinity;
      if (ratio >= critical.ratio && deltaPp >= critical.minDeltaPp) severity = "critical";
      else if (ratio >= warning.ratio && deltaPp >= warning.minDeltaPp) severity = "warning";
      if (severity) {
        message = `error rate up ${deltaPp.toFixed(1)}pp (${rate(previous.errorRate)} → ${rate(current.errorRate)})`;
      }
    }
    if (severity !== "critical" && current.errorRate >= critical.absolute) {
      severity = "critical";
      message = `error rate is ${rate(current.errorRate)}`;
    }
    if (severity) signals.push({ metric: "errorRate", severity, message });
  }

  // Spend.
  if (current.dailyCostUsd !== null && previous.dailyCostUsd !== null && previous.dailyCostUsd > 0) {
    const ratio = current.dailyCostUsd / previous.dailyCostUsd;
    base.costChange = ratio - 1;
    if (ratio >= TREND_RULES.cost.warning.ratio) {
      signals.push({
        metric: "cost",
        severity: "warning",
        message: `daily spend up ${pct(ratio - 1)} ($${previous.dailyCostUsd.toFixed(0)} → $${current.dailyCostUsd.toFixed(0)}/day)`,
      });
    }
  }

  signals.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === "critical" ? -1 : 1));
  base.signals = signals;
  base.status = signals.some((s) => s.severity === "critical")
    ? "critical"
    : signals.length > 0
      ? "warning"
      : "healthy";

  if (base.status !== "healthy") {
    base.degradingSince = findOnset(daily, previous);
  }
  return base;
}

function windowStats(days: DailyPoint[]): WindowStats {
  let requests = 0;
  let errors = 0;
  let cost = 0;
  let costDays = 0;
  let daysWithData = 0;
  const p95s: number[] = [];

  for (const d of days) {
    if (d.requests !== null || d.errors !== null || d.p95Ms !== null || d.costUsd !== null) daysWithData++;
    if (d.errorRate !== null && d.requests !== null && d.requests > 0) {
      requests += d.requests;
      errors += d.errorRate * d.requests;
    }
    if (d.p95Ms !== null) p95s.push(d.p95Ms);
    if (d.costUsd !== null) {
      cost += d.costUsd;
      costDays++;
    }
  }

  return {
    start: days[0]?.date ?? "",
    end: days[days.length - 1]?.date ?? "",
    errorRate: requests > 0 ? errors / requests : null,
    p95Ms: median(p95s),
    dailyCostUsd: costDays > 0 ? cost / costDays : null,
    daysWithData,
  };
}

/**
 * Walks back from the last day while each day is worse than the previous
 * window's baseline. Returns the first day of that run. Days without data
 * don't end the run.
 */
function findOnset(daily: DailyPoint[], baseline: WindowStats): string | null {
  const isBad = (d: DailyPoint): boolean | null => {
    let known = false;
    let bad = false;
    if (d.p95Ms !== null && baseline.p95Ms !== null) {
      known = true;
      if (d.p95Ms >= baseline.p95Ms * TREND_RULES.p95.warning.ratio) bad = true;
    }
    if (d.errorRate !== null && baseline.errorRate !== null) {
      known = true;
      if (d.errorRate >= baseline.errorRate * TREND_RULES.errorRate.warning.ratio) bad = true;
    }
    return known ? bad : null;
  };

  let onset: string | null = null;
  for (let i = daily.length - 1; i >= 0; i--) {
    const verdict = isBad(daily[i]!);
    if (verdict === null) continue;
    if (!verdict) break;
    onset = daily[i]!.date;
  }
  return onset;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const ms = (x: number) => `${Math.round(x).toLocaleString("en-US")} ms`;
const rate = (x: number) => `${(x * 100).toFixed(x >= 0.1 ? 0 : x >= 0.01 ? 1 : 2)}%`;
