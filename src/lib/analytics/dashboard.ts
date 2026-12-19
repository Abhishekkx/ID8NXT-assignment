import type { DateRange, UsageRecord } from "../data/types";
import { computeTotals, dailySeries } from "./aggregate";
import { filterRecords } from "./filters";
import { assessTrend } from "./trends";
import type { Dashboard, HealthStatus, Overview, ServiceSummary, UsageQuery } from "./types";

const STATUS_ORDER: Record<HealthStatus, number> = {
  critical: 0,
  warning: 1,
  insufficient: 2,
  healthy: 3,
};

/**
 * Builds everything the page shows from cleaned records and a query, as one
 * pure function. The API route and the page both call it, so they always
 * show the same numbers.
 *
 * Cost: one filter pass, one grouping pass, then O(days) work per service.
 */
export function buildDashboard(
  records: UsageRecord[],
  query: UsageQuery,
  dataRange: DateRange | null,
): Dashboard {
  const normalizedQuery = {
    services: query.services,
    from: query.from ?? null,
    to: query.to ?? null,
    search: query.search ?? "",
  };

  const range: DateRange | null = dataRange
    ? { start: query.from ?? dataRange.start, end: query.to ?? dataRange.end }
    : null;

  if (!range || range.start > range.end) {
    return {
      query: normalizedQuery,
      range: null,
      overview: buildOverview([], [], 0),
      services: [],
      daily: [],
    };
  }

  const filtered = filterRecords(records, { ...query, from: range.start, to: range.end });

  const byService = new Map<string, UsageRecord[]>();
  for (const r of filtered) {
    const list = byService.get(r.service);
    if (list) list.push(r);
    else byService.set(r.service, [r]);
  }

  const services: ServiceSummary[] = [];
  for (const [service, rows] of byService) {
    const daily = dailySeries(rows, range.start, range.end);
    services.push({
      service,
      regions: [...new Set(rows.map((r) => r.region))].sort(),
      totals: computeTotals(daily),
      daily,
      trend: assessTrend(service, daily),
    });
  }

  services.sort(
    (a, b) =>
      STATUS_ORDER[a.trend.status] - STATUS_ORDER[b.trend.status] ||
      (b.trend.p95Change ?? 0) + (b.trend.errorRateChangePp ?? 0) -
        ((a.trend.p95Change ?? 0) + (a.trend.errorRateChangePp ?? 0)) ||
      a.service.localeCompare(b.service),
  );

  const daily = dailySeries(filtered, range.start, range.end);
  const windowDays = services[0]?.trend.windowDays ?? Math.min(7, Math.floor(daily.length / 2));

  return {
    query: normalizedQuery,
    range,
    overview: buildOverview(services, daily, windowDays),
    services,
    daily,
  };
}

function buildOverview(services: ServiceSummary[], daily: Dashboard["daily"], windowDays: number): Overview {
  const totals = computeTotals(daily);
  const overall = windowDays >= 2 ? assessWindows(daily, windowDays) : null;

  // Compare spend as average daily cost per service, using only services
  // with cost data in both windows. Comparing raw window totals would show
  // a fake drop whenever cost values are missing or excluded.
  let spendCurrent = 0;
  let spendPrevious = 0;
  let spendComparable = false;
  for (const s of services) {
    const cur = s.trend.current?.dailyCostUsd;
    const prev = s.trend.previous?.dailyCostUsd;
    if (cur != null && prev != null) {
      spendCurrent += cur;
      spendPrevious += prev;
      spendComparable = true;
    }
  }

  return {
    attention: {
      critical: services.filter((s) => s.trend.status === "critical").map((s) => s.service),
      warning: services.filter((s) => s.trend.status === "warning").map((s) => s.service),
    },
    errorRate: {
      current: overall?.current.errorRate ?? null,
      previous: overall?.previous.errorRate ?? null,
      changePp:
        overall?.current.errorRate != null && overall.previous.errorRate != null
          ? (overall.current.errorRate - overall.previous.errorRate) * 100
          : null,
    },
    spend: {
      total: totals.costUsd,
      currentDaily: spendComparable ? round2(spendCurrent) : null,
      previousDaily: spendComparable ? round2(spendPrevious) : null,
      change: spendComparable && spendPrevious > 0 ? spendCurrent / spendPrevious - 1 : null,
    },
    windowDays,
    totals,
  };
}

/** Error rate for the current and previous windows, all services combined. */
function assessWindows(daily: Dashboard["daily"], windowDays: number) {
  const current = computeTotals(daily.slice(-windowDays));
  const previous = computeTotals(daily.slice(-2 * windowDays, -windowDays));
  return { current: { errorRate: current.errorRate }, previous: { errorRate: previous.errorRate } };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
