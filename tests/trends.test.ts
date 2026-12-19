import { describe, expect, it } from "vitest";
import { assessTrend } from "@/lib/analytics/trends";
import type { DailyPoint } from "@/lib/analytics/types";
import { addDays } from "@/lib/dates";

/** A daily series; `at(i)` overrides day i. */
function series(days: number, at: (i: number) => Partial<DailyPoint> = () => ({})): DailyPoint[] {
  return Array.from({ length: days }, (_, i) => ({
    date: addDays("2026-10-01", i),
    requests: 10_000,
    errors: 50,
    errorRate: 0.005,
    p95Ms: 200,
    costUsd: 100,
    ...at(i),
  }));
}

describe("assessTrend", () => {
  it("marks a stable service healthy", () => {
    const trend = assessTrend("ledger", series(30));
    expect(trend.status).toBe("healthy");
    expect(trend.signals).toEqual([]);
    expect(trend.windowDays).toBe(7);
    expect(trend.current).toMatchObject({ start: "2026-10-24", end: "2026-10-30", p95Ms: 200 });
    expect(trend.previous).toMatchObject({ start: "2026-10-17", end: "2026-10-23" });
  });

  it("flags a large, sustained latency rise as critical, with a start date", () => {
    const trend = assessTrend("search", series(30, (i) => (i >= 23 ? { p95Ms: 600 + i * 10 } : {})));
    expect(trend.status).toBe("critical");
    expect(trend.signals[0]).toMatchObject({ metric: "p95", severity: "critical" });
    expect(trend.signals[0]?.message).toMatch(/p95 latency up/i);
    expect(trend.p95Change).toBeGreaterThan(2);
    expect(trend.degradingSince).toBe("2026-10-24");
  });

  it("flags a moderate latency rise as a warning", () => {
    const trend = assessTrend("auth", series(30, (i) => (i >= 23 ? { p95Ms: 260 } : {})));
    expect(trend.status).toBe("warning");
  });

  it("ignores a single-day spike because windows use the median", () => {
    const trend = assessTrend("auth", series(30, (i) => (i === 29 ? { p95Ms: 5000 } : {})));
    expect(trend.status).toBe("healthy");
  });

  it("ignores tiny absolute changes on fast services", () => {
    const trend = assessTrend("gw", series(30, (i) => ({ p95Ms: i >= 23 ? 12 : 6 })));
    expect(trend.status).toBe("healthy");
  });

  it("flags error rate jumps", () => {
    const trend = assessTrend(
      "search",
      series(30, (i) => (i >= 23 ? { errors: 300, errorRate: 0.03 } : {})),
    );
    expect(trend.status).toBe("critical");
    expect(trend.signals.map((s) => s.metric)).toContain("errorRate");
    expect(trend.errorRateChangePp).toBeCloseTo(2.5);
  });

  it("flags a high absolute error rate even without a change", () => {
    const trend = assessTrend("flaky", series(30, () => ({ errors: 800, errorRate: 0.08 })));
    expect(trend.status).toBe("critical");
    expect(trend.signals[0]?.message).toMatch(/8\.0%/);
  });

  it("flags a spend increase as a warning", () => {
    const trend = assessTrend("media", series(30, (i) => (i >= 23 ? { costUsd: 150 } : {})));
    expect(trend.status).toBe("warning");
    expect(trend.signals.map((s) => s.metric)).toEqual(["cost"]);
    expect(trend.costChange).toBeCloseTo(0.5);
  });

  it("does not flag improvements", () => {
    const trend = assessTrend("x", series(30, (i) => (i >= 23 ? { p95Ms: 100, errors: 5, errorRate: 0.0005, costUsd: 50 } : {})));
    expect(trend.status).toBe("healthy");
    expect(trend.p95Change).toBeCloseTo(-0.5);
  });

  it("shrinks the windows for short ranges", () => {
    const trend = assessTrend("x", series(6));
    expect(trend.windowDays).toBe(3);
    expect(trend.current).toMatchObject({ start: "2026-10-04", end: "2026-10-06" });
  });

  it("returns insufficient for ranges too short to compare", () => {
    expect(assessTrend("x", series(3)).status).toBe("insufficient");
    expect(assessTrend("x", []).status).toBe("insufficient");
  });

  it("returns insufficient when a window is mostly missing data", () => {
    const trend = assessTrend(
      "x",
      series(14, (i) => (i < 7 && i !== 0 ? { requests: null, errors: null, errorRate: null, p95Ms: null, costUsd: null } : {})),
    );
    expect(trend.status).toBe("insufficient");
  });

  it("skips null days inside a window rather than counting them as zero", () => {
    const trend = assessTrend("x", series(14, (i) => (i === 10 ? { p95Ms: null, costUsd: null } : {})));
    expect(trend.status).toBe("healthy");
    expect(trend.current?.dailyCostUsd).toBe(100);
  });
});
