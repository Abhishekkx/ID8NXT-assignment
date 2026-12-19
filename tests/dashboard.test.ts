import { beforeAll, describe, expect, it } from "vitest";
import { buildDashboard } from "@/lib/analytics/dashboard";
import { cleanUsageData } from "@/lib/data/clean";
import type { CleanResult } from "@/lib/data/types";
import { loadProvidedDataset } from "./helpers";

let data: CleanResult;
beforeAll(() => {
  data = cleanUsageData(loadProvidedDataset());
});

describe("buildDashboard on the provided dataset", () => {
  it("flags search as the one critical service, and puts it first", () => {
    const dash = buildDashboard(data.records, { services: [] }, data.dateRange);
    expect(dash.overview.attention.critical).toEqual(["search"]);
    expect(dash.overview.attention.warning).toEqual([]);
    expect(dash.services[0]?.service).toBe("search");
    expect(dash.services[0]?.trend.signals.map((s) => s.metric)).toEqual(
      expect.arrayContaining(["p95", "errorRate"]),
    );
    const others = dash.services.slice(1).map((s) => s.trend.status);
    expect(new Set(others)).toEqual(new Set(["healthy"]));
  });

  it("dates the start of the search degradation to the week of 10-23", () => {
    const dash = buildDashboard(data.records, { services: ["search"] }, data.dateRange);
    const since = dash.services[0]?.trend.degradingSince;
    expect(since && since >= "2026-10-21" && since <= "2026-10-24").toBe(true);
  });

  it("reports headline numbers over the whole range", () => {
    const dash = buildDashboard(data.records, { services: [] }, data.dateRange);
    expect(dash.range).toEqual({ start: "2026-10-01", end: "2026-10-30" });
    expect(dash.overview.windowDays).toBe(7);
    expect(dash.daily).toHaveLength(30);
    expect(dash.overview.spend.total).toBeGreaterThan(16_000);
    expect(dash.overview.spend.total).toBeLessThan(17_000);
    expect(dash.overview.errorRate.current).toBeGreaterThan(dash.overview.errorRate.previous ?? 1);
  });

  it("scopes everything to the selected services", () => {
    const dash = buildDashboard(data.records, { services: ["ledger"] }, data.dateRange);
    expect(dash.services.map((s) => s.service)).toEqual(["ledger"]);
    expect(dash.overview.attention.critical).toEqual([]);
    expect(dash.services[0]?.regions).toEqual(["ap-south-1"]);
  });

  it("uses the selected date range for windows and totals", () => {
    const dash = buildDashboard(data.records, { services: [], from: "2026-10-01", to: "2026-10-14" }, data.dateRange);
    expect(dash.range).toEqual({ start: "2026-10-01", end: "2026-10-14" });
    expect(dash.daily).toHaveLength(14);
    expect(dash.overview.attention.critical).toEqual([]);
  });

  it("returns an empty, well-formed dashboard when nothing matches", () => {
    const dash = buildDashboard(data.records, { services: [], search: "zzz" }, data.dateRange);
    expect(dash.services).toEqual([]);
    expect(dash.overview.totals.requests).toBe(0);
    expect(dash.overview.errorRate.current).toBeNull();
  });

  it("does not report a spend drop just because cost values are missing", () => {
    const rows = cleanUsageData(
      Array.from({ length: 14 }, (_, i) => ({
        date: `2026-10-${String(i + 1).padStart(2, "0")}`,
        service: "checkout",
        region: "eu-west-1",
        requests: 1000,
        errors: 1,
        p95_ms: 100,
        // Cost is unknown for most of the last week but steady where it is known.
        cost_usd: i >= 7 && i < 12 ? null : 50,
      })),
    );
    const dash = buildDashboard(rows.records, { services: [] }, rows.dateRange);
    expect(dash.overview.spend.change).toBeCloseTo(0);
  });

  it("handles a completely empty dataset", () => {
    const dash = buildDashboard([], { services: [] }, null);
    expect(dash.range).toBeNull();
    expect(dash.services).toEqual([]);
    expect(dash.daily).toEqual([]);
  });
});
