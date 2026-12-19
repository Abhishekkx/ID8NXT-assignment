import { describe, expect, it } from "vitest";
import { computeTotals, dailySeries } from "@/lib/analytics/aggregate";
import type { UsageRecord } from "@/lib/data/types";

const rec = (overrides: Partial<UsageRecord>): UsageRecord => ({
  date: "2026-10-01",
  service: "search",
  region: "ap-south-1",
  requests: 1000,
  errors: 10,
  p95Ms: 100,
  costUsd: 10,
  ...overrides,
});

describe("dailySeries", () => {
  it("emits one point per day, with nulls for missing days", () => {
    const series = dailySeries([rec({ date: "2026-10-01" }), rec({ date: "2026-10-03" })], "2026-10-01", "2026-10-03");
    expect(series.map((p) => p.date)).toEqual(["2026-10-01", "2026-10-02", "2026-10-03"]);
    expect(series[1]).toEqual({
      date: "2026-10-02",
      requests: null,
      errors: null,
      errorRate: null,
      p95Ms: null,
      costUsd: null,
    });
  });

  it("sums requests, errors and cost across regions and request-weights p95", () => {
    const [point] = dailySeries(
      [
        rec({ region: "a", requests: 3000, errors: 30, p95Ms: 100, costUsd: 5 }),
        rec({ region: "b", requests: 1000, errors: 50, p95Ms: 300, costUsd: 2.5 }),
      ],
      "2026-10-01",
      "2026-10-01",
    );
    expect(point).toMatchObject({ requests: 4000, errors: 80, costUsd: 7.5, p95Ms: 150 });
    expect(point?.errorRate).toBeCloseTo(0.02);
  });

  it("computes error rate only from rows where both counts are known", () => {
    const [point] = dailySeries(
      [rec({ region: "a", requests: 1000, errors: null }), rec({ region: "b", requests: 1000, errors: 20 })],
      "2026-10-01",
      "2026-10-01",
    );
    expect(point?.requests).toBe(2000);
    expect(point?.errorRate).toBeCloseTo(0.02);
  });

  it("returns null error rate when there are zero requests", () => {
    const [point] = dailySeries([rec({ requests: 0, errors: 0 })], "2026-10-01", "2026-10-01");
    expect(point?.errorRate).toBeNull();
  });

  it("keeps p95 null when no region reports it", () => {
    const [point] = dailySeries([rec({ p95Ms: null })], "2026-10-01", "2026-10-01");
    expect(point?.p95Ms).toBeNull();
  });

  it("falls back to a plain mean of p95 when request counts are missing", () => {
    const [point] = dailySeries(
      [rec({ region: "a", requests: null, p95Ms: 100 }), rec({ region: "b", requests: null, p95Ms: 200 })],
      "2026-10-01",
      "2026-10-01",
    );
    expect(point?.p95Ms).toBe(150);
  });

  it("returns an empty series for an inverted range", () => {
    expect(dailySeries([rec({})], "2026-10-05", "2026-10-01")).toEqual([]);
  });
});

describe("computeTotals", () => {
  it("summarises a series and ignores nulls", () => {
    const series = dailySeries(
      [
        rec({ date: "2026-10-01", requests: 1000, errors: 10, p95Ms: 100, costUsd: 10 }),
        rec({ date: "2026-10-02", requests: 3000, errors: 30, p95Ms: null, costUsd: null }),
        rec({ date: "2026-10-03", requests: 1000, errors: 10, p95Ms: 300, costUsd: 10 }),
      ],
      "2026-10-01",
      "2026-10-04",
    );
    const totals = computeTotals(series);
    expect(totals).toMatchObject({
      requests: 5000,
      errors: 50,
      costUsd: 20,
      avgP95Ms: 200,
      peakP95Ms: 300,
      daysWithData: 3,
    });
    expect(totals.errorRate).toBeCloseTo(0.01);
    // Cost per 1k uses only days where both cost and requests are known: $20 / 2,000 requests.
    expect(totals.costPer1k).toBeCloseTo(10);
  });

  it("handles an empty series", () => {
    expect(computeTotals([])).toEqual({
      requests: 0,
      errors: 0,
      errorRate: null,
      costUsd: 0,
      costPer1k: null,
      avgP95Ms: null,
      peakP95Ms: null,
      daysWithData: 0,
    });
  });
});
