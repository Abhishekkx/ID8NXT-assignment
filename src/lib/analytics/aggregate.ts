import type { UsageRecord } from "../data/types";
import type { DailyPoint, Totals } from "./types";

export function dailySeries(_records: UsageRecord[], _from: string, _to: string): DailyPoint[] {
  throw new Error("not implemented");
}

export function computeTotals(_daily: DailyPoint[]): Totals {
  throw new Error("not implemented");
}
