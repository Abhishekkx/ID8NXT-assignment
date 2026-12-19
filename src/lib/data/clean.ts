import { addDays, isValidIsoDate } from "../dates";
import type {
  CleanResult,
  DataIssue,
  IssueSeverity,
  MetricField,
  UsageRecord,
} from "./types";

/**
 * Turns raw usage rows into trusted records, recording every change in a
 * list of issues that the page shows to the user.
 *
 * Rules:
 * - A value that cannot be trusted becomes `null`. It is never set to zero
 *   and its sign is never guessed.
 * - A row is dropped only when it cannot be placed: no valid date, no
 *   service, no usable metric, or a duplicate or conflict that cannot be
 *   resolved.
 * - A row is unique by (date, service, region).
 *
 * Runs in O(n), apart from the final sort.
 */

const ROOT_KEYS = ["data", "records", "rows", "items"] as const;

/** Raw field names, in priority order, for each metric. */
const FIELD_ALIASES: Record<MetricField, readonly string[]> = {
  requests: ["requests", "request_count"],
  errors: ["errors", "error_count"],
  p95Ms: ["p95_ms", "p95Ms", "p95"],
  costUsd: ["cost_usd", "costUsd", "cost"],
};

const METRICS: readonly MetricField[] = ["requests", "errors", "p95Ms", "costUsd"];
const COUNT_METRICS = new Set<MetricField>(["requests", "errors"]);

/**
 * A mislabelled row is reassigned only if every metric it has is within
 * this factor of the target service's median. 1.5 means 50% either way.
 */
const REASSIGN_TOLERANCE = Math.log(1.5);

export function normalizeServiceName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "");
}

interface Candidate {
  record: UsageRecord;
  rowIndex: number;
  /** True when the raw service string was already canonical. */
  canonicalSpelling: boolean;
  rawService: string;
}

export function cleanUsageData(input: unknown): CleanResult {
  const issues: DataIssue[] = [];
  const add = (
    kind: DataIssue["kind"],
    severity: IssueSeverity,
    message: string,
    extra: Omit<DataIssue, "kind" | "severity" | "message"> = {},
  ) => issues.push({ kind, severity, message, ...extra });

  const rows = extractRows(input);
  if (rows === null) {
    add("invalid_root", "error", "Input is not a list of usage rows.");
    return emptyResult(issues);
  }

  // Pass 1: parse each row.
  const candidates: Candidate[] = [];
  let dropped = 0;

  rows.forEach((raw, rowIndex) => {
    if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
      add("invalid_row", "error", `Row ${rowIndex} is not an object; dropped.`, { rowIndex });
      dropped++;
      return;
    }
    const row = raw as Record<string, unknown>;
    // If the row is dropped later, its per-field notes are discarded and only
    // the drop reason is reported.
    const mark = issues.length;

    const date = parseDate(row.date);
    if (date.value === null) {
      add("invalid_date", "error", `Row ${rowIndex} has an invalid date (${describe(row.date)}); dropped.`, {
        rowIndex,
        field: "date",
      });
      dropped++;
      return;
    }
    if (date.coerced) {
      add("coerced_value", "info", `Row ${rowIndex}: date ${describe(row.date)} read as ${date.value}.`, {
        rowIndex,
        date: date.value,
        field: "date",
      });
    }

    const rawService = typeof row.service === "string" ? row.service : "";
    const service = normalizeServiceName(rawService);
    if (!service) {
      issues.length = mark;
      add("missing_service", "error", `Row ${rowIndex} has no service name; dropped.`, {
        rowIndex,
        date: date.value,
        field: "service",
      });
      dropped++;
      return;
    }
    const canonicalSpelling = rawService === service;

    let region = "unknown";
    if (typeof row.region === "string" && row.region.trim()) {
      region = row.region.trim().toLowerCase();
    } else {
      add("missing_value", "info", `Row ${rowIndex}: region missing; set to "unknown".`, {
        rowIndex,
        date: date.value,
        service,
        field: "region",
      });
    }

    const ctx = { rowIndex, date: date.value, service };
    const record: UsageRecord = {
      date: date.value,
      service,
      region,
      requests: null,
      errors: null,
      p95Ms: null,
      costUsd: null,
    };

    for (const metric of METRICS) {
      record[metric] = parseMetric(row, metric, (kind, severity, message) =>
        add(kind, severity, `${service} on ${date.value}: ${message}`, { ...ctx, field: metric }),
      );
    }

    if (record.requests !== null && record.errors !== null && record.errors > record.requests) {
      add(
        "errors_exceed_requests",
        "warning",
        `${service} on ${date.value}: ${record.errors} errors but only ${record.requests} requests; errors excluded.`,
        { ...ctx, field: "errors" },
      );
      record.errors = null;
    }

    if (METRICS.every((m) => record[m] === null)) {
      const fields = issues.splice(mark).filter((i) => i.field && i.field in FIELD_ALIASES);
      const detail = fields.map((i) => `${FIELD_ALIASES[i.field as MetricField][0]} ${i.kind === "missing_value" ? "missing" : "invalid"}`);
      add(
        "invalid_row",
        "error",
        `${service} on ${date.value}: no usable metrics (${detail.join(", ")}); dropped.`,
        ctx,
      );
      dropped++;
      return;
    }

    candidates.push({ record, rowIndex, canonicalSpelling, rawService });
  });

  // Pass 2: settle duplicates and conflicts on (date, service, region).
  const kept = new Map<string, Candidate>();
  const orphans: Candidate[] = [];

  for (const candidate of candidates) {
    const key = recordKey(candidate.record);
    const existing = kept.get(key);
    if (!existing) {
      kept.set(key, candidate);
      continue;
    }
    const { record, rowIndex } = candidate;
    const ctx = { rowIndex, date: record.date, service: record.service };

    if (sameMetrics(existing.record, record)) {
      add("duplicate_row", "warning", `${record.service} on ${record.date}: exact duplicate row; dropped.`, ctx);
      dropped++;
      continue;
    }

    // If only one of the two rows uses the canonical spelling, trust that
    // one. The other is probably another service's data under the wrong
    // name, so try to place it in pass 3.
    if (candidate.canonicalSpelling && !existing.canonicalSpelling) {
      kept.set(key, candidate);
      orphans.push(existing);
    } else if (!candidate.canonicalSpelling && existing.canonicalSpelling) {
      orphans.push(candidate);
    } else {
      add(
        "conflicting_row",
        "warning",
        `${record.service} on ${record.date}: two rows with different values; kept the first.`,
        ctx,
      );
      dropped++;
    }
  }

  // Pass 3: try to reassign each orphan to the one service it matches that
  // has no row on that day.
  if (orphans.length > 0) {
    const keptRecords = [...kept.values()].map((c) => c.record);
    const profiles = buildProfiles(keptRecords);
    const covered = new Set(keptRecords.map((r) => `${r.date}|${r.service}`));
    for (const orphan of orphans) {
      const target = findReassignTarget(orphan.record, profiles, covered);
      const { record, rowIndex } = orphan;
      if (target) {
        const moved: UsageRecord = { ...record, service: target };
        kept.set(recordKey(moved), { ...orphan, record: moved, canonicalSpelling: true });
        covered.add(`${moved.date}|${moved.service}`);
        add(
          "reassigned_row",
          "warning",
          `Row labelled "${orphan.rawService}" on ${record.date} conflicts with ${record.service} but matches ${target}, which had no row that day; moved to ${target}.`,
          { rowIndex, date: record.date, service: target },
        );
      } else {
        add(
          "conflicting_row",
          "warning",
          `Row labelled "${orphan.rawService}" on ${record.date} conflicts with ${record.service} and matches no other service; dropped.`,
          { rowIndex, date: record.date, service: record.service },
        );
        dropped++;
      }
    }
  }

  // Report renames only for rows that survived and were not reassigned.
  for (const c of kept.values()) {
    if (!c.canonicalSpelling) {
      add("renamed_service", "info", `"${c.rawService}" read as ${c.record.service}.`, {
        rowIndex: c.rowIndex,
        date: c.record.date,
        service: c.record.service,
        field: "service",
      });
    }
  }

  const records = [...kept.values()].map((c) => c.record).sort(compareRecords);
  const services = [...new Set(records.map((r) => r.service))].sort();
  const dateRange =
    records.length > 0
      ? { start: records[0]!.date, end: records[records.length - 1]!.date }
      : null;

  if (dateRange) reportMissingDays(records, services, dateRange, add);

  return {
    records,
    issues,
    services,
    dateRange,
    stats: { inputRows: rows.length, keptRows: records.length, droppedRows: dropped },
  };
}

function emptyResult(issues: DataIssue[]): CleanResult {
  return {
    records: [],
    issues,
    services: [],
    dateRange: null,
    stats: { inputRows: 0, keptRows: 0, droppedRows: 0 },
  };
}

function extractRows(input: unknown): unknown[] | null {
  if (Array.isArray(input)) return input;
  if (input && typeof input === "object") {
    for (const key of ROOT_KEYS) {
      const value = (input as Record<string, unknown>)[key];
      if (Array.isArray(value)) return value;
    }
  }
  return null;
}

function parseDate(raw: unknown): { value: string | null; coerced: boolean } {
  if (typeof raw !== "string") return { value: null, coerced: false };
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return { value: isValidIsoDate(trimmed) ? trimmed : null, coerced: false };
  }
  const slash = /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(trimmed);
  if (slash) {
    const iso = `${slash[1]}-${slash[2]!.padStart(2, "0")}-${slash[3]!.padStart(2, "0")}`;
    return { value: isValidIsoDate(iso) ? iso : null, coerced: true };
  }
  // ISO timestamp: use the calendar day as written and ignore the time.
  const stamp = /^(\d{4}-\d{2}-\d{2})T[\d:.]+(Z|[+-]\d{2}:?\d{2})?$/.exec(trimmed);
  if (stamp && isValidIsoDate(stamp[1]!)) return { value: stamp[1]!, coerced: true };
  return { value: null, coerced: false };
}

type Report = (kind: DataIssue["kind"], severity: IssueSeverity, message: string) => void;

function parseMetric(row: Record<string, unknown>, metric: MetricField, report: Report): number | null {
  const alias = FIELD_ALIASES[metric].find((key) => key in row);
  const raw = alias === undefined ? undefined : row[alias];
  const label = FIELD_ALIASES[metric][0];

  if (raw === undefined || raw === null || raw === "") {
    report("missing_value", "warning", `${label} is missing; left out of calculations.`);
    return null;
  }

  let value: number;
  if (typeof raw === "number") {
    value = raw;
  } else if (typeof raw === "string") {
    const cleaned = raw.trim().replace(/^\$/, "").replace(/,/g, "");
    value = /^-?\d+(\.\d+)?$/.test(cleaned) ? Number(cleaned) : Number.NaN;
    if (Number.isFinite(value)) {
      report("coerced_value", "info", `${label} given as text (${JSON.stringify(raw)}); read as ${value}.`);
    }
  } else {
    value = Number.NaN;
  }

  if (!Number.isFinite(value)) {
    report("invalid_number", "warning", `${label} is not a number (${describe(raw)}); excluded.`);
    return null;
  }
  if (value < 0) {
    report("negative_value", "warning", `${label} is negative (${value}); excluded.`);
    return null;
  }
  if (COUNT_METRICS.has(metric) && !Number.isInteger(value)) {
    const rounded = Math.round(value);
    report("coerced_value", "info", `${label} ${value} is not a whole number; rounded to ${rounded}.`);
    return rounded;
  }
  return value;
}

function describe(value: unknown): string {
  if (value === undefined) return "missing";
  if (typeof value === "number" && !Number.isFinite(value)) return String(value);
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

function recordKey(r: UsageRecord): string {
  return `${r.date}|${r.service}|${r.region}`;
}

function sameMetrics(a: UsageRecord, b: UsageRecord): boolean {
  return METRICS.every((m) => a[m] === b[m]);
}

function compareRecords(a: UsageRecord, b: UsageRecord): number {
  return (
    a.date.localeCompare(b.date) ||
    a.service.localeCompare(b.service) ||
    a.region.localeCompare(b.region)
  );
}

type Profile = Partial<Record<MetricField, number>>;

function buildProfiles(records: UsageRecord[]): Map<string, Profile> {
  const samples = new Map<string, Record<MetricField, number[]>>();
  for (const r of records) {
    let s = samples.get(r.service);
    if (!s) {
      s = { requests: [], errors: [], p95Ms: [], costUsd: [] };
      samples.set(r.service, s);
    }
    for (const m of METRICS) {
      const v = r[m];
      if (v !== null) s[m].push(v);
    }
  }
  const profiles = new Map<string, Profile>();
  for (const [service, s] of samples) {
    const profile: Profile = {};
    for (const m of METRICS) {
      const med = median(s[m]);
      if (med !== null) profile[m] = med;
    }
    profiles.set(service, profile);
  }
  return profiles;
}

function findReassignTarget(
  record: UsageRecord,
  profiles: Map<string, Profile>,
  covered: Set<string>,
): string | null {
  // Errors swing too much from day to day to identify a service, so match
  // on the steadier metrics only.
  const signals: MetricField[] = ["requests", "p95Ms", "costUsd"];
  const matches: string[] = [];

  for (const [service, profile] of profiles) {
    if (service === record.service) continue;
    if (covered.has(`${record.date}|${service}`)) continue;

    let compared = 0;
    let fits = true;
    for (const m of signals) {
      const value = record[m];
      const ref = profile[m];
      if (value === null || ref === undefined) continue;
      if (value <= 0 || ref <= 0) {
        fits = false;
        break;
      }
      compared++;
      if (Math.abs(Math.log(value / ref)) > REASSIGN_TOLERANCE) {
        fits = false;
        break;
      }
    }
    if (fits && compared >= 2) matches.push(service);
  }
  return matches.length === 1 ? matches[0]! : null;
}

function reportMissingDays(
  records: UsageRecord[],
  services: string[],
  range: { start: string; end: string },
  add: (kind: DataIssue["kind"], severity: IssueSeverity, message: string, extra?: Omit<DataIssue, "kind" | "severity" | "message">) => void,
): void {
  const seen = new Set(records.map((r) => `${r.date}|${r.service}`));
  for (const service of services) {
    for (let d = range.start; d <= range.end; d = addDays(d, 1)) {
      if (!seen.has(`${d}|${service}`)) {
        add("missing_day", "warning", `${service} has no data for ${d}.`, { date: d, service });
      }
    }
  }
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}
