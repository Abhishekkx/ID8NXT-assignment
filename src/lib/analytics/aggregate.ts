import type { UsageRecord } from "../data/types";
import { addDays } from "../dates";
import type { DailyPoint, Totals } from "./types";

interface DayAccumulator {
  requests: number;
  hasRequests: boolean;
  errors: number;
  hasErrors: boolean;
  /** Requests and errors from rows where both are known, for the error rate. */
  rateRequests: number;
  rateErrors: number;
  cost: number;
  hasCost: boolean;
  p95Weighted: number;
  p95Weight: number;
  p95Sum: number;
  p95Count: number;
}

const emptyAcc = (): DayAccumulator => ({
  requests: 0,
  hasRequests: false,
  errors: 0,
  hasErrors: false,
  rateRequests: 0,
  rateErrors: 0,
  cost: 0,
  hasCost: false,
  p95Weighted: 0,
  p95Weight: 0,
  p95Sum: 0,
  p95Count: 0,
});

/**
 * Combines records into one point per calendar day from `from` to `to`,
 * inclusive. Days without data are kept as null points so charts show the
 * gap and averages skip it.
 *
 * Combining p95 across regions: a percentile can't be rebuilt from other
 * percentiles, so this uses a request-weighted average of the regional
 * p95 values. If request counts are missing it uses a plain average.
 */
export function dailySeries(records: UsageRecord[], from: string, to: string): DailyPoint[] {
  if (from > to) return [];

  const byDay = new Map<string, DayAccumulator>();
  for (const r of records) {
    if (r.date < from || r.date > to) continue;
    let acc = byDay.get(r.date);
    if (!acc) {
      acc = emptyAcc();
      byDay.set(r.date, acc);
    }
    if (r.requests !== null) {
      acc.requests += r.requests;
      acc.hasRequests = true;
    }
    if (r.errors !== null) {
      acc.errors += r.errors;
      acc.hasErrors = true;
    }
    if (r.requests !== null && r.errors !== null) {
      acc.rateRequests += r.requests;
      acc.rateErrors += r.errors;
    }
    if (r.costUsd !== null) {
      acc.cost += r.costUsd;
      acc.hasCost = true;
    }
    if (r.p95Ms !== null) {
      acc.p95Sum += r.p95Ms;
      acc.p95Count++;
      if (r.requests !== null && r.requests > 0) {
        acc.p95Weighted += r.p95Ms * r.requests;
        acc.p95Weight += r.requests;
      }
    }
  }

  const points: DailyPoint[] = [];
  for (let date = from; date <= to; date = addDays(date, 1)) {
    const acc = byDay.get(date);
    if (!acc) {
      points.push({ date, requests: null, errors: null, errorRate: null, p95Ms: null, costUsd: null });
      continue;
    }
    points.push({
      date,
      requests: acc.hasRequests ? acc.requests : null,
      errors: acc.hasErrors ? acc.errors : null,
      errorRate: acc.rateRequests > 0 ? acc.rateErrors / acc.rateRequests : null,
      p95Ms:
        acc.p95Weight > 0
          ? acc.p95Weighted / acc.p95Weight
          : acc.p95Count > 0
            ? acc.p95Sum / acc.p95Count
            : null,
      costUsd: acc.hasCost ? round2(acc.cost) : null,
    });
  }
  return points;
}

export function computeTotals(daily: DailyPoint[]): Totals {
  let requests = 0;
  let errors = 0;
  let rateRequests = 0;
  let rateErrors = 0;
  let cost = 0;
  let costRequests = 0;
  let costForRate = 0;
  let p95Sum = 0;
  let p95Count = 0;
  let peak: number | null = null;
  let daysWithData = 0;

  for (const p of daily) {
    const hasAny = p.requests !== null || p.errors !== null || p.p95Ms !== null || p.costUsd !== null;
    if (hasAny) daysWithData++;
    if (p.requests !== null) requests += p.requests;
    if (p.errors !== null) errors += p.errors;
    if (p.errorRate !== null && p.requests !== null && p.requests > 0) {
      // Weight each day's rate by its requests, which equals total errors
      // over total requests for days where both counts are known.
      rateRequests += p.requests;
      rateErrors += p.errorRate * p.requests;
    }
    if (p.costUsd !== null) {
      cost += p.costUsd;
      if (p.requests !== null && p.requests > 0) {
        costForRate += p.costUsd;
        costRequests += p.requests;
      }
    }
    if (p.p95Ms !== null) {
      p95Sum += p.p95Ms;
      p95Count++;
      peak = peak === null ? p.p95Ms : Math.max(peak, p.p95Ms);
    }
  }

  return {
    requests,
    errors,
    errorRate: rateRequests > 0 ? rateErrors / rateRequests : null,
    costUsd: round2(cost),
    costPer1k: costRequests > 0 ? (costForRate / costRequests) * 1000 : null,
    avgP95Ms: p95Count > 0 ? p95Sum / p95Count : null,
    peakP95Ms: peak,
    daysWithData,
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
