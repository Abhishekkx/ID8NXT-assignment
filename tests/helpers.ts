import { readFileSync } from "node:fs";
import path from "node:path";

export type RawRow = Record<string, unknown>;

/** A well-formed raw row; override any field per test. */
export function rawRow(overrides: RawRow = {}): RawRow {
  return {
    date: "2026-10-01",
    service: "auth-api",
    region: "ap-south-1",
    requests: 1000,
    errors: 10,
    p95_ms: 100,
    cost_usd: 5,
    ...overrides,
  };
}

/** One row per service per day, with constant values unless `metric` says otherwise. */
export function rawSeries(
  service: string,
  days: number,
  metric: (dayIndex: number) => RawRow = () => ({}),
  start = "2026-10-01",
): RawRow[] {
  const startMs = Date.parse(`${start}T00:00:00Z`);
  return Array.from({ length: days }, (_, i) => {
    const date = new Date(startMs + i * 86_400_000).toISOString().slice(0, 10);
    return rawRow({ date, service, ...metric(i) });
  });
}

export function loadFixture(name: string): unknown {
  return JSON.parse(readFileSync(path.join(__dirname, "fixtures", name), "utf8"));
}

export function loadProvidedDataset(): unknown {
  return JSON.parse(
    readFileSync(path.join(__dirname, "..", "data", "service-usage.json"), "utf8"),
  );
}
