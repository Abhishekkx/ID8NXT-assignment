import type { CleanResult } from "./types";

export type LoadedUsageData = CleanResult & { source: string };

export function resolveDataFile(): string {
  throw new Error("not implemented");
}

export function clearUsageDataCache(): void {}

export function loadUsageData(_file?: string): LoadedUsageData {
  throw new Error("not implemented");
}
