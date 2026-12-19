import type { DateRange, UsageRecord } from "../data/types";
import type { Dashboard, UsageQuery } from "./types";

export function buildDashboard(
  _records: UsageRecord[],
  _query: UsageQuery,
  _dataRange: DateRange | null,
): Dashboard {
  throw new Error("not implemented");
}
