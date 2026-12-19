import { describe, expect, it } from "vitest";
import { filterRecords, parseUsageQuery } from "@/lib/analytics/filters";
import type { UsageRecord } from "@/lib/data/types";

const known = {
  services: ["auth-api", "payments-api", "search"],
  dateRange: { start: "2026-10-01", end: "2026-10-30" },
};

const rec = (date: string, service: string, region = "ap-south-1"): UsageRecord => ({
  date,
  service,
  region,
  requests: 100,
  errors: 1,
  p95Ms: 50,
  costUsd: 1,
});

describe("parseUsageQuery", () => {
  it("returns an all-services, full-range query when nothing is given", () => {
    expect(parseUsageQuery(new URLSearchParams(), known)).toEqual({ ok: true, query: { services: [] } });
  });

  it("accepts comma-separated and repeated service params, normalising names", () => {
    const parsed = parseUsageQuery(new URLSearchParams("service=Search,auth-api&service=payments_api"), known);
    expect(parsed).toEqual({ ok: true, query: { services: ["auth-api", "payments-api", "search"] } });
  });

  it("treats service=all as no service filter", () => {
    expect(parseUsageQuery({ service: "all" }, known)).toEqual({ ok: true, query: { services: [] } });
  });

  it("rejects unknown services", () => {
    const parsed = parseUsageQuery({ service: "billing" }, known);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.errors[0]).toMatch(/unknown service "billing"/i);
  });

  it("accepts valid dates and a trimmed search", () => {
    const parsed = parseUsageQuery({ from: "2026-10-05", to: "2026-10-20", q: "  south " }, known);
    expect(parsed).toEqual({
      ok: true,
      query: { services: [], from: "2026-10-05", to: "2026-10-20", search: "south" },
    });
  });

  it("rejects malformed or impossible dates", () => {
    for (const bad of ["10/05/2026", "2026-13-01", "2026-02-30", "soon"]) {
      expect(parseUsageQuery({ from: bad }, known).ok).toBe(false);
    }
  });

  it("rejects from after to", () => {
    const parsed = parseUsageQuery({ from: "2026-10-20", to: "2026-10-05" }, known);
    expect(parsed.ok).toBe(false);
  });

  it("clamps dates to the data range", () => {
    const parsed = parseUsageQuery({ from: "2026-09-01", to: "2026-12-31" }, known);
    expect(parsed).toEqual({ ok: true, query: { services: [], from: "2026-10-01", to: "2026-10-30" } });
  });

  it("rejects a range that lies entirely outside the data", () => {
    const parsed = parseUsageQuery({ from: "2026-11-01", to: "2026-11-30" }, known);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.errors[0]).toMatch(/outside/i);
  });

  it("collects several errors at once", () => {
    const parsed = parseUsageQuery({ service: "nope", from: "x", to: "y" }, known);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.errors).toHaveLength(3);
  });

  it("caps search length", () => {
    const parsed = parseUsageQuery({ q: "a".repeat(500) }, known);
    expect(parsed.ok && parsed.query.search?.length).toBe(100);
  });
});

describe("filterRecords", () => {
  const records = [
    rec("2026-10-01", "auth-api"),
    rec("2026-10-02", "search", "ap-southeast-1"),
    rec("2026-10-03", "payments-api"),
    rec("2026-10-04", "search", "ap-southeast-1"),
  ];

  it("returns everything for an empty query", () => {
    expect(filterRecords(records, { services: [] })).toHaveLength(4);
  });

  it("filters by service", () => {
    expect(filterRecords(records, { services: ["search"] }).map((r) => r.date)).toEqual([
      "2026-10-02",
      "2026-10-04",
    ]);
  });

  it("filters by inclusive date range", () => {
    expect(filterRecords(records, { services: [], from: "2026-10-02", to: "2026-10-03" })).toHaveLength(2);
  });

  it("searches service and region, case-insensitively", () => {
    expect(filterRecords(records, { services: [], search: "PAY" })).toHaveLength(1);
    expect(filterRecords(records, { services: [], search: "southeast" })).toHaveLength(2);
    expect(filterRecords(records, { services: [], search: "ap southeast" })).toHaveLength(2);
    expect(filterRecords(records, { services: [], search: "payments_api" })).toHaveLength(1);
  });

  it("combines all filters", () => {
    expect(
      filterRecords(records, { services: ["search"], from: "2026-10-03", search: "ap-" }).map((r) => r.date),
    ).toEqual(["2026-10-04"]);
  });
});
