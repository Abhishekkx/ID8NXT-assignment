import type { DateRange } from "../data/types";

/** What the user picked on the page or in the API query string. */
export interface UsageQuery {
  /** Canonical service ids. Empty means all services. */
  services: string[];
  /** Inclusive `YYYY-MM-DD` bounds. Missing means the edge of the data. */
  from?: string;
  to?: string;
  /** Case-insensitive match on service or region. */
  search?: string;
}

/** One day for one service, or for a group of services, with regions combined. */
export interface DailyPoint {
  date: string;
  requests: number | null;
  errors: number | null;
  /** errors / requests, using only rows where both are known. */
  errorRate: number | null;
  /** Request-weighted average of the regional p95 values; null if none are known. */
  p95Ms: number | null;
  costUsd: number | null;
}

export interface Totals {
  requests: number;
  errors: number;
  errorRate: number | null;
  costUsd: number;
  /** Cost per 1,000 requests, using only days where both are known. */
  costPer1k: number | null;
  /** Mean of daily p95 over days that have one. */
  avgP95Ms: number | null;
  peakP95Ms: number | null;
  /** Days with at least one usable row. */
  daysWithData: number;
}

export type HealthStatus = "critical" | "warning" | "healthy" | "insufficient";

export interface WindowStats {
  start: string;
  end: string;
  errorRate: number | null;
  /** Median of daily p95, so one spike doesn't sway it. */
  p95Ms: number | null;
  /** Mean daily cost. */
  dailyCostUsd: number | null;
  daysWithData: number;
}

export interface TrendSignal {
  metric: "p95" | "errorRate" | "cost";
  severity: "critical" | "warning";
  message: string;
}

export interface ServiceTrend {
  service: string;
  status: HealthStatus;
  windowDays: number;
  current: WindowStats | null;
  previous: WindowStats | null;
  /** Relative change, e.g. 0.42 for +42%. Null if not comparable. */
  p95Change: number | null;
  /** Change in percentage points of error rate, e.g. 1.9 for +1.9pp. */
  errorRateChangePp: number | null;
  costChange: number | null;
  signals: TrendSignal[];
  /** First day of the current run of bad days, where there is one. */
  degradingSince: string | null;
}

export interface ServiceSummary {
  service: string;
  regions: string[];
  totals: Totals;
  daily: DailyPoint[];
  trend: ServiceTrend;
}

export interface Overview {
  attention: {
    critical: string[];
    warning: string[];
  };
  errorRate: {
    current: number | null;
    previous: number | null;
    changePp: number | null;
  };
  spend: {
    /** Total cost over the selected range. */
    total: number;
    /** Average daily cost summed across services, current and previous windows. */
    currentDaily: number | null;
    previousDaily: number | null;
    change: number | null;
  };
  windowDays: number;
  totals: Totals;
}

export interface Dashboard {
  query: Required<Pick<UsageQuery, "services">> & { from: string | null; to: string | null; search: string };
  range: DateRange | null;
  overview: Overview;
  /** Sorted with the most urgent first. */
  services: ServiceSummary[];
  /** Selected services combined, one point per day, for the main chart. */
  daily: DailyPoint[];
}
