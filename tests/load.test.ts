import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { clearUsageDataCache, loadUsageData, resolveDataFile } from "@/lib/data/load";

const fixture = (name: string) => path.join(__dirname, "fixtures", name);

afterEach(() => {
  delete process.env.DATA_FILE;
  clearUsageDataCache();
});

describe("resolveDataFile", () => {
  it("defaults to data/service-usage.json under the project root", () => {
    expect(resolveDataFile()).toBe(path.join(process.cwd(), "data", "service-usage.json"));
  });

  it("honours DATA_FILE, resolving relative paths from the project root", () => {
    process.env.DATA_FILE = "tests/fixtures/messy.json";
    expect(resolveDataFile()).toBe(path.join(process.cwd(), "tests", "fixtures", "messy.json"));
  });
});

describe("loadUsageData", () => {
  it("loads and cleans the default dataset", () => {
    const data = loadUsageData();
    expect(data.records).toHaveLength(240);
    expect(data.source).toBe("service-usage.json");
  });

  it("returns the cached result on repeat calls", () => {
    expect(loadUsageData()).toBe(loadUsageData());
  });

  it("loads a wrapped dataset", () => {
    expect(loadUsageData(fixture("wrapped.json")).records).toHaveLength(2);
  });

  it("does not throw on a missing file; reports it instead", () => {
    const data = loadUsageData(fixture("does-not-exist.json"));
    expect(data.records).toEqual([]);
    expect(data.issues[0]).toMatchObject({ kind: "invalid_root", severity: "error" });
    expect(data.issues[0]?.message).toMatch(/could not read/i);
  });

  it("does not throw on malformed JSON; reports it instead", () => {
    const data = loadUsageData(fixture("broken.json"));
    expect(data.records).toEqual([]);
    expect(data.issues[0]?.message).toMatch(/not valid JSON/i);
  });

  it("cleans a messy dataset into trusted rows", () => {
    const data = loadUsageData(fixture("messy.json"));
    const checkout = data.records.filter((r) => r.service === "checkout");
    expect(checkout.map((r) => r.date)).toEqual(["2026-10-01", "2026-10-02", "2026-10-03", "2026-10-04"]);
    expect(checkout[1]).toMatchObject({ requests: 51200, errors: 90, costUsd: 41 });
    expect(checkout[2]).toMatchObject({ errors: null, p95Ms: null });
    expect(checkout[3]).toMatchObject({ p95Ms: null, costUsd: null });
    expect(data.records.filter((r) => r.service === "inventory")).toHaveLength(4);
    expect(data.issues.filter((i) => i.severity === "error").length).toBeGreaterThanOrEqual(5);
  });
});
