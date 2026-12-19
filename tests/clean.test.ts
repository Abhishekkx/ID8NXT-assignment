import { beforeAll, describe, expect, it } from "vitest";
import { cleanUsageData, normalizeServiceName } from "@/lib/data/clean";
import type { CleanResult, IssueKind } from "@/lib/data/types";
import { loadProvidedDataset, rawRow, rawSeries } from "./helpers";

const kinds = (issues: { kind: IssueKind }[]) => issues.map((i) => i.kind);

describe("normalizeServiceName", () => {
  it.each([
    ["auth-api", "auth-api"],
    ["Payments-API", "payments-api"],
    ["  search  ", "search"],
    ["media_resize", "media-resize"],
    ["Web Gateway", "web-gateway"],
    ["ledger--", "ledger"],
  ])("%j -> %j", (input, expected) => {
    expect(normalizeServiceName(input)).toBe(expected);
  });
});

describe("cleanUsageData: input shape", () => {
  it("returns an empty result and an error for non-array input", () => {
    for (const input of [null, undefined, 42, "rows", { foo: 1 }]) {
      const result = cleanUsageData(input);
      expect(result.records).toEqual([]);
      expect(kinds(result.issues)).toContain("invalid_root");
      expect(result.dateRange).toBeNull();
    }
  });

  it("accepts an object that wraps the rows in data/records/rows/items", () => {
    const result = cleanUsageData({ data: [rawRow()] });
    expect(result.records).toHaveLength(1);
  });

  it("handles an empty array without issues", () => {
    const result = cleanUsageData([]);
    expect(result.records).toEqual([]);
    expect(result.issues).toEqual([]);
    expect(result.stats).toEqual({ inputRows: 0, keptRows: 0, droppedRows: 0 });
  });

  it("drops rows that are not objects", () => {
    const result = cleanUsageData([rawRow(), null, 7, "x", [1, 2]]);
    expect(result.records).toHaveLength(1);
    expect(result.issues.filter((i) => i.kind === "invalid_row")).toHaveLength(4);
    expect(result.stats.droppedRows).toBe(4);
  });

  it("maps snake_case fields to the record shape and ignores unknown fields", () => {
    const result = cleanUsageData([rawRow({ extra: "ignored" })]);
    expect(result.records[0]).toEqual({
      date: "2026-10-01",
      service: "auth-api",
      region: "ap-south-1",
      requests: 1000,
      errors: 10,
      p95Ms: 100,
      costUsd: 5,
    });
  });
});

describe("cleanUsageData: dates", () => {
  it("normalises ISO timestamps and slash dates to YYYY-MM-DD", () => {
    const result = cleanUsageData([
      rawRow({ date: "2026-10-02T13:45:00Z" }),
      rawRow({ date: "2026/10/03" }),
    ]);
    expect(result.records.map((r) => r.date)).toEqual(["2026-10-02", "2026-10-03"]);
    expect(kinds(result.issues)).toContain("coerced_value");
  });

  it("drops rows with missing, malformed or impossible dates", () => {
    const result = cleanUsageData([
      rawRow({ date: undefined }),
      rawRow({ date: "yesterday" }),
      rawRow({ date: "2026-02-30" }),
      rawRow({ date: 20261001 }),
      rawRow(),
    ]);
    expect(result.records).toHaveLength(1);
    expect(result.issues.filter((i) => i.kind === "invalid_date")).toHaveLength(4);
  });

  it("sorts records by date then service", () => {
    const result = cleanUsageData([
      rawRow({ date: "2026-10-02", service: "b" }),
      rawRow({ date: "2026-10-01", service: "c" }),
      rawRow({ date: "2026-10-02", service: "a" }),
    ]);
    expect(result.records.map((r) => `${r.date}/${r.service}`)).toEqual([
      "2026-10-01/c",
      "2026-10-02/a",
      "2026-10-02/b",
    ]);
    expect(result.dateRange).toEqual({ start: "2026-10-01", end: "2026-10-02" });
  });
});

describe("cleanUsageData: services and regions", () => {
  it("drops rows without a usable service name", () => {
    const result = cleanUsageData([rawRow({ service: "" }), rawRow({ service: 12 }), rawRow()]);
    expect(result.records).toHaveLength(1);
    expect(result.issues.filter((i) => i.kind === "missing_service")).toHaveLength(2);
  });

  it("renames non-canonical spellings and records an info issue", () => {
    const result = cleanUsageData([rawRow({ service: "Auth-API" })]);
    expect(result.records[0]?.service).toBe("auth-api");
    expect(result.issues).toContainEqual(
      expect.objectContaining({ kind: "renamed_service", severity: "info" }),
    );
  });

  it("defaults a missing region to 'unknown'", () => {
    const result = cleanUsageData([rawRow({ region: undefined })]);
    expect(result.records[0]?.region).toBe("unknown");
  });

  it("lists services in sorted order", () => {
    const result = cleanUsageData([rawRow({ service: "search" }), rawRow({ service: "auth-api" })]);
    expect(result.services).toEqual(["auth-api", "search"]);
  });
});

describe("cleanUsageData: numeric values", () => {
  it("keeps null p95 as null rather than zero", () => {
    const result = cleanUsageData([rawRow({ p95_ms: null })]);
    expect(result.records[0]?.p95Ms).toBeNull();
    expect(kinds(result.issues)).toContain("missing_value");
  });

  it("coerces numeric strings, including thousands separators and currency", () => {
    const result = cleanUsageData([rawRow({ requests: "1,200", cost_usd: "$4.50", p95_ms: " 90 " })]);
    expect(result.records[0]).toMatchObject({ requests: 1200, costUsd: 4.5, p95Ms: 90 });
    expect(kinds(result.issues)).toContain("coerced_value");
  });

  it("nulls out non-numeric junk: booleans, objects, NaN, Infinity, words", () => {
    const result = cleanUsageData([
      rawRow({ requests: true, errors: {}, p95_ms: Number.NaN }),
      rawRow({ date: "2026-10-02", requests: Number.POSITIVE_INFINITY, cost_usd: "n/a" }),
    ]);
    expect(result.records[0]).toMatchObject({ requests: null, errors: null, p95Ms: null, costUsd: 5 });
    expect(result.records[1]).toMatchObject({ requests: null, costUsd: null, p95Ms: 100 });
    expect(result.issues.filter((i) => i.kind === "invalid_number").length).toBeGreaterThanOrEqual(5);
  });

  it("excludes negative values instead of guessing their sign", () => {
    const result = cleanUsageData([rawRow({ cost_usd: -130.28, p95_ms: -5 })]);
    expect(result.records[0]).toMatchObject({ costUsd: null, p95Ms: null });
    expect(result.issues.filter((i) => i.kind === "negative_value")).toHaveLength(2);
  });

  it("rounds fractional request and error counts", () => {
    const result = cleanUsageData([rawRow({ requests: 999.6, errors: 3.2 })]);
    expect(result.records[0]).toMatchObject({ requests: 1000, errors: 3 });
  });

  it("accepts integer costs and zero values", () => {
    const result = cleanUsageData([rawRow({ cost_usd: 49, requests: 0, errors: 0 })]);
    expect(result.records[0]).toMatchObject({ costUsd: 49, requests: 0, errors: 0 });
  });

  it("nulls errors when they exceed requests", () => {
    const result = cleanUsageData([rawRow({ requests: 10, errors: 50 })]);
    expect(result.records[0]?.errors).toBeNull();
    expect(kinds(result.issues)).toContain("errors_exceed_requests");
  });

  it("drops a row in which every metric is unusable", () => {
    const result = cleanUsageData([
      rawRow({ requests: null, errors: null, p95_ms: null, cost_usd: null }),
    ]);
    expect(result.records).toHaveLength(0);
    // Only the drop reason is reported, not a note for each field.
    expect(kinds(result.issues)).toEqual(["invalid_row"]);
    expect(result.issues[0]?.message).toMatch(/requests missing, errors missing, p95_ms missing, cost_usd missing/);
  });
});

describe("cleanUsageData: duplicates and conflicts", () => {
  it("drops exact duplicates", () => {
    const result = cleanUsageData([rawRow(), rawRow()]);
    expect(result.records).toHaveLength(1);
    expect(kinds(result.issues)).toContain("duplicate_row");
  });

  it("treats a renamed copy with identical values as a duplicate", () => {
    const result = cleanUsageData([rawRow(), rawRow({ service: "AUTH-API" })]);
    expect(result.records).toHaveLength(1);
    expect(kinds(result.issues)).toContain("duplicate_row");
  });

  it("keeps the same service in different regions as separate rows", () => {
    const result = cleanUsageData([rawRow(), rawRow({ region: "eu-west-1" })]);
    expect(result.records).toHaveLength(2);
  });

  it("keeps the first of two conflicting canonical rows and flags the other", () => {
    const result = cleanUsageData([rawRow({ requests: 1000 }), rawRow({ requests: 2000 })]);
    expect(result.records).toHaveLength(1);
    expect(result.records[0]?.requests).toBe(1000);
    expect(kinds(result.issues)).toContain("conflicting_row");
  });

  it("prefers the canonically spelled row when a mis-spelled row conflicts with it", () => {
    const result = cleanUsageData([
      rawRow({ service: "Auth-API", requests: 2000 }),
      rawRow({ service: "auth-api", requests: 1000 }),
    ]);
    expect(result.records).toHaveLength(1);
    expect(result.records[0]?.requests).toBe(1000);
  });

  it("reassigns a mislabelled row to the one service it matches that is missing that day", () => {
    const payments = rawSeries("payments-api", 10, () => ({ requests: 90_000, errors: 400, p95_ms: 180, cost_usd: 90 }));
    const gateway = rawSeries("web-gateway", 10, () => ({ requests: 600_000, errors: 500, p95_ms: 45, cost_usd: 145 }))
      .filter((r) => r.date !== "2026-10-05");
    const mislabelled = rawRow({
      date: "2026-10-05",
      service: "Payments-API",
      requests: 590_000,
      errors: 700,
      p95_ms: 46,
      cost_usd: 147,
    });

    const result = cleanUsageData([...payments, ...gateway, mislabelled]);

    const onDay = result.records.filter((r) => r.date === "2026-10-05");
    expect(onDay.map((r) => r.service).sort()).toEqual(["payments-api", "web-gateway"]);
    expect(onDay.find((r) => r.service === "payments-api")?.requests).toBe(90_000);
    expect(onDay.find((r) => r.service === "web-gateway")?.requests).toBe(590_000);
    expect(result.issues).toContainEqual(
      expect.objectContaining({ kind: "reassigned_row", severity: "warning", service: "web-gateway" }),
    );
  });

  it("drops a conflicting mislabelled row when no service is a confident match", () => {
    const payments = rawSeries("payments-api", 10, () => ({ requests: 90_000, p95_ms: 180, cost_usd: 90 }));
    const mislabelled = rawRow({ date: "2026-10-05", service: "Payments-API", requests: 5, p95_ms: 9000, cost_usd: 1 });

    const result = cleanUsageData([...payments, mislabelled]);

    expect(result.records).toHaveLength(10);
    expect(kinds(result.issues)).toContain("conflicting_row");
    expect(kinds(result.issues)).not.toContain("reassigned_row");
  });
});

describe("cleanUsageData: gaps", () => {
  it("reports days a service is missing inside the overall date range", () => {
    const rows = [
      ...rawSeries("auth-api", 5),
      ...rawSeries("search", 5).filter((r) => r.date !== "2026-10-03"),
    ];
    const result = cleanUsageData(rows);
    expect(result.issues).toContainEqual(
      expect.objectContaining({ kind: "missing_day", service: "search", date: "2026-10-03" }),
    );
  });
});

describe("cleanUsageData: provided dataset", () => {
  let result: CleanResult;
  beforeAll(() => {
    result = cleanUsageData(loadProvidedDataset());
  });

  it("produces one row per service per day for 30 days", () => {
    expect(result.dateRange).toEqual({ start: "2026-10-01", end: "2026-10-30" });
    expect(result.services).toHaveLength(8);
    expect(result.records).toHaveLength(240);
    expect(result.stats).toEqual({ inputRows: 241, keptRows: 240, droppedRows: 1 });
  });

  it("drops the duplicated payments-api row on 2026-10-12", () => {
    expect(result.issues).toContainEqual(
      expect.objectContaining({ kind: "duplicate_row", date: "2026-10-12", service: "payments-api" }),
    );
  });

  it("moves the 'Payments-API' row on 2026-10-19 to web-gateway", () => {
    const day = result.records.filter((r) => r.date === "2026-10-19");
    expect(day.filter((r) => r.service === "payments-api")).toHaveLength(1);
    expect(day.find((r) => r.service === "web-gateway")?.requests).toBe(588_035);
    expect(result.issues.some((i) => i.kind === "missing_day")).toBe(false);
  });

  it("keeps missing p95 and negative cost out of the numbers", () => {
    const find = (date: string, service: string) =>
      result.records.find((r) => r.date === date && r.service === service);
    expect(find("2026-10-05", "media-resize")?.p95Ms).toBeNull();
    expect(find("2026-10-15", "auth-api")?.p95Ms).toBeNull();
    expect(find("2026-10-09", "search")?.costUsd).toBeNull();
  });
});
