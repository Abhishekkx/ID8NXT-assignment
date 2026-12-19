/**
 * Domain types for service usage data.
 *
 * Raw input is treated as `unknown` and turned into `UsageRecord`s by the
 * cleaning step. A metric that could not be trusted is `null`, never a guess.
 * Downstream maths skips nulls instead of treating them as zero.
 */

/** One service, in one region, on one day, after cleaning. */
export interface UsageRecord {
  /** Calendar day, `YYYY-MM-DD`. */
  date: string;
  /** Canonical service id: lower-case and hyphenated, e.g. `payments-api`. */
  service: string;
  /** Lower-case region id, or `unknown`. */
  region: string;
  requests: number | null;
  errors: number | null;
  p95Ms: number | null;
  costUsd: number | null;
}

export type MetricField = "requests" | "errors" | "p95Ms" | "costUsd";

export type IssueKind =
  | "invalid_root"
  | "invalid_row"
  | "invalid_date"
  | "missing_service"
  | "duplicate_row"
  | "conflicting_row"
  | "renamed_service"
  | "reassigned_row"
  | "invalid_number"
  | "negative_value"
  | "errors_exceed_requests"
  | "missing_value"
  | "coerced_value"
  | "missing_day";

/**
 * - `error`: the row was dropped.
 * - `warning`: a value was changed or excluded, so numbers may shift.
 * - `info`: harmless normalisation, such as a rename or a numeric string.
 */
export type IssueSeverity = "error" | "warning" | "info";

export interface DataIssue {
  kind: IssueKind;
  severity: IssueSeverity;
  message: string;
  /** Zero-based index of the row in the raw input, where one applies. */
  rowIndex?: number;
  date?: string;
  service?: string;
  field?: string;
}

export interface DateRange {
  start: string;
  end: string;
}

export interface CleanResult {
  records: UsageRecord[];
  issues: DataIssue[];
  /** Sorted list of canonical service ids present after cleaning. */
  services: string[];
  dateRange: DateRange | null;
  stats: {
    inputRows: number;
    keptRows: number;
    droppedRows: number;
  };
}
