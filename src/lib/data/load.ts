import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { cleanUsageData } from "./clean";
import type { CleanResult } from "./types";

/**
 * Reads the usage dataset from disk and cleans it, using server-side code only.
 *
 * The result is cached per file path and modification time. The work is
 * done once per server instance and again only when the file changes, so
 * repeat API calls cost a stat() and a map lookup.
 */

export type LoadedUsageData = CleanResult & {
  /** File name of the dataset, for display. */
  source: string;
};

const DEFAULT_DATA_FILE = path.join("data", "service-usage.json");

interface CacheEntry {
  mtimeMs: number;
  data: LoadedUsageData;
}

const cache = new Map<string, CacheEntry>();

export function resolveDataFile(): string {
  const configured = process.env.DATA_FILE?.trim();
  const file = configured || DEFAULT_DATA_FILE;
  // The data folder is shipped by outputFileTracingIncludes in next.config.ts,
  // so tell the bundler not to trace the whole project from this dynamic path.
  return path.isAbsolute(file) ? file : path.join(/* turbopackIgnore: true */ process.cwd(), file);
}

export function clearUsageDataCache(): void {
  cache.clear();
}

export function loadUsageData(file: string = resolveDataFile()): LoadedUsageData {
  const source = path.basename(file);

  let mtimeMs: number;
  try {
    mtimeMs = statSync(file).mtimeMs;
  } catch (err) {
    return failure(source, `Could not read data file "${source}": ${reason(err)}`);
  }

  const hit = cache.get(file);
  if (hit && hit.mtimeMs === mtimeMs) return hit.data;

  let parsed: unknown;
  try {
    // Remove a UTF-8 byte-order mark, which some editors add on Windows.
    parsed = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  } catch (err) {
    return failure(
      source,
      err instanceof SyntaxError
        ? `Data file "${source}" is not valid JSON: ${err.message}`
        : `Could not read data file "${source}": ${reason(err)}`,
    );
  }

  const data: LoadedUsageData = { ...cleanUsageData(parsed), source };
  cache.set(file, { mtimeMs, data });
  return data;
}

function failure(source: string, message: string): LoadedUsageData {
  return {
    source,
    records: [],
    services: [],
    dateRange: null,
    issues: [{ kind: "invalid_root", severity: "error", message }],
    stats: { inputRows: 0, keptRows: 0, droppedRows: 0 },
  };
}

function reason(err: unknown): string {
  if (err && typeof err === "object" && "code" in err && err.code === "ENOENT") return "file not found";
  return err instanceof Error ? err.message : String(err);
}
