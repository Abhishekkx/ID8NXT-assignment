import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { GET as getQuality } from "@/app/api/quality/route";
import { GET as getSummary } from "@/app/api/summary/route";
import { GET as getUsage } from "@/app/api/usage/route";
import { clearUsageDataCache } from "@/lib/data/load";

const req = (pathAndQuery: string) => new Request(`http://localhost${pathAndQuery}`);

afterEach(() => {
  delete process.env.DATA_FILE;
  clearUsageDataCache();
});

describe("GET /api/usage", () => {
  it("returns all cleaned records with metadata", async () => {
    const res = await getUsage(req("/api/usage"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.records).toHaveLength(240);
    expect(body.meta).toMatchObject({
      source: "service-usage.json",
      count: 240,
      dateRange: { start: "2026-10-01", end: "2026-10-30" },
    });
    expect(body.meta.services).toHaveLength(8);
    expect(body.records[0]).toHaveProperty("p95Ms");
  });

  it("filters by service and date range", async () => {
    const res = await getUsage(req("/api/usage?service=search&from=2026-10-25&to=2026-10-30"));
    const body = await res.json();
    expect(body.records).toHaveLength(6);
    expect(new Set(body.records.map((r: { service: string }) => r.service))).toEqual(new Set(["search"]));
  });

  it("returns 400 with every validation error", async () => {
    const res = await getUsage(req("/api/usage?service=billing&from=nope"));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe("invalid_query");
    expect(body.details).toHaveLength(2);
  });

  it("sets cache headers so the CDN can serve repeat requests", async () => {
    const res = await getUsage(req("/api/usage"));
    expect(res.headers.get("cache-control")).toMatch(/s-maxage=\d+/);
    expect(res.headers.get("content-type")).toMatch(/application\/json/);
  });
});

describe("GET /api/summary", () => {
  it("returns the dashboard model with search flagged", async () => {
    const res = await getSummary(req("/api/summary"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.overview.attention.critical).toEqual(["search"]);
    expect(body.services).toHaveLength(8);
    expect(body.daily).toHaveLength(30);
    expect(body.meta.issueCounts).toMatchObject({ error: 0, warning: expect.any(Number) });
  });

  it("can leave out per-service daily series to keep the payload small", async () => {
    const res = await getSummary(req("/api/summary?daily=false"));
    const body = await res.json();
    expect(body.services[0].daily).toBeUndefined();
  });

  it("returns 400 for an inverted date range", async () => {
    const res = await getSummary(req("/api/summary?from=2026-10-20&to=2026-10-01"));
    expect(res.status).toBe(400);
  });
});

describe("GET /api/quality", () => {
  it("lists data issues with counts", async () => {
    const res = await getQuality(req("/api/quality"));
    const body = await res.json();
    expect(body.stats).toEqual({ inputRows: 241, keptRows: 240, droppedRows: 1 });
    expect(body.issues.map((i: { kind: string }) => i.kind)).toEqual(
      expect.arrayContaining(["duplicate_row", "reassigned_row", "negative_value", "missing_value"]),
    );
    expect(body.counts.warning).toBe(body.issues.filter((i: { severity: string }) => i.severity === "warning").length);
  });
});

describe("API with an unreadable dataset", () => {
  it("serves an empty result with the load error instead of crashing", async () => {
    process.env.DATA_FILE = path.join(__dirname, "fixtures", "broken.json");
    const summary = await getSummary(req("/api/summary"));
    expect(summary.status).toBe(200);
    const body = await summary.json();
    expect(body.services).toEqual([]);
    expect(body.meta.issueCounts.error).toBe(1);

    const quality = await (await getQuality(req("/api/quality"))).json();
    expect(quality.issues[0].message).toMatch(/not valid JSON/);
  });
});
