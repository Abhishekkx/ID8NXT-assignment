import { normalizeServiceName } from "../data/clean";
import type { DateRange, UsageRecord } from "../data/types";
import { isValidIsoDate } from "../dates";
import type { UsageQuery } from "./types";

export type QueryInput = URLSearchParams | Record<string, string | string[] | undefined>;

export type ParsedQuery = { ok: true; query: UsageQuery } | { ok: false; errors: string[] };

const MAX_SEARCH_LENGTH = 100;

function getAll(input: QueryInput, key: string): string[] {
  if (input instanceof URLSearchParams) return input.getAll(key);
  const value = input[key];
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

function getOne(input: QueryInput, key: string): string | undefined {
  const value = getAll(input, key)[0]?.trim();
  return value ? value : undefined;
}

/**
 * Checks a query string against the loaded data. The API and the page both
 * use it, so they accept the same input and return the same errors.
 *
 * Params: `service` (repeatable or comma-separated; `all` means no filter),
 * `from`, `to` (YYYY-MM-DD, clamped to the data range), `q` (search text).
 */
export function parseUsageQuery(
  input: QueryInput,
  known: { services: string[]; dateRange: DateRange | null },
): ParsedQuery {
  const errors: string[] = [];
  const query: UsageQuery = { services: [] };

  const requested = getAll(input, "service")
    .flatMap((v) => v.split(","))
    .map(normalizeServiceName)
    .filter(Boolean);
  if (!requested.includes("all")) {
    const knownSet = new Set(known.services);
    for (const s of requested) {
      if (!knownSet.has(s)) errors.push(`Unknown service "${s}". Known services: ${known.services.join(", ")}.`);
    }
    query.services = [...new Set(requested)].filter((s) => knownSet.has(s)).sort();
  }

  let from = getOne(input, "from");
  let to = getOne(input, "to");
  for (const [name, value] of [["from", from], ["to", to]] as const) {
    if (value !== undefined && !isValidIsoDate(value)) {
      errors.push(`"${name}" must be a real date in YYYY-MM-DD form, got "${value}".`);
    }
  }
  const fromValid = from !== undefined && isValidIsoDate(from);
  const toValid = to !== undefined && isValidIsoDate(to);

  if (fromValid && toValid && from! > to!) {
    errors.push(`"from" (${from}) is after "to" (${to}).`);
  } else if (known.dateRange && (fromValid || toValid)) {
    const { start, end } = known.dateRange;
    if ((fromValid && from! > end) || (toValid && to! < start)) {
      errors.push(`The requested dates are outside the data, which covers ${start} to ${end}.`);
    } else {
      if (fromValid) from = from! < start ? start : from;
      if (toValid) to = to! > end ? end : to;
    }
  }
  if (fromValid) query.from = from;
  if (toValid) query.to = to;

  const search = getOne(input, "q");
  if (search) query.search = search.slice(0, MAX_SEARCH_LENGTH);

  return errors.length > 0 ? { ok: false, errors } : { ok: true, query };
}

/** Applies a query to records. Records are already sorted, so order is kept. */
export function filterRecords(records: UsageRecord[], query: UsageQuery): UsageRecord[] {
  const services = query.services.length > 0 ? new Set(query.services) : null;
  // Normalise the search the same way as service names, so "us east" finds
  // us-east-1 and "media resize" finds media-resize.
  const needle = query.search ? normalizeServiceName(query.search) : undefined;
  const { from, to } = query;

  return records.filter(
    (r) =>
      (!services || services.has(r.service)) &&
      (!from || r.date >= from) &&
      (!to || r.date <= to) &&
      (!needle || r.service.includes(needle) || r.region.includes(needle)),
  );
}
