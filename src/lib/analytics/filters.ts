import type { DateRange, UsageRecord } from "../data/types";
import type { UsageQuery } from "./types";

export type QueryInput = URLSearchParams | Record<string, string | string[] | undefined>;

export type ParsedQuery = { ok: true; query: UsageQuery } | { ok: false; errors: string[] };

export function parseUsageQuery(
  _input: QueryInput,
  _known: { services: string[]; dateRange: DateRange | null },
): ParsedQuery {
  throw new Error("not implemented");
}

export function filterRecords(_records: UsageRecord[], _query: UsageQuery): UsageRecord[] {
  throw new Error("not implemented");
}
