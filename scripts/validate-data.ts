/**
 * Check a usage dataset from the command line before pointing the
 * dashboard at it.
 *
 *   npm run validate-data                         # data/service-usage.json, or DATA_FILE if set
 *   npm run validate-data -- path/to/other.json   # any file
 *
 * Prints what the cleaning step kept, dropped and changed, plus the trend
 * check for each service. Exits with 1 if the file has no usable rows, so
 * it can gate a data refresh in CI.
 */
import path from "node:path";
import { buildDashboard } from "../src/lib/analytics/dashboard";
import { loadUsageData, resolveDataFile } from "../src/lib/data/load";
import type { IssueSeverity } from "../src/lib/data/types";
import { formatMs, formatPercent, formatRange, formatUsd } from "../src/lib/format";

const arg = process.argv[2];
const file = arg ? path.resolve(process.cwd(), arg) : resolveDataFile();
const data = loadUsageData(file);

const line = (s = "") => process.stdout.write(`${s}\n`);
const LABEL: Record<IssueSeverity, string> = { error: "DROPPED", warning: "ADJUSTED", info: "NOTE" };

line(`Dataset: ${file}`);
line(
  `Rows: ${data.stats.inputRows} in, ${data.stats.keptRows} kept, ${data.stats.droppedRows} dropped` +
    (data.dateRange ? ` | ${formatRange(data.dateRange.start, data.dateRange.end)}` : "") +
    ` | ${data.services.length} services`,
);
line();

if (data.issues.length === 0) {
  line("No issues found.");
} else {
  line(`Issues (${data.issues.length}):`);
  for (const severity of ["error", "warning", "info"] as const) {
    for (const issue of data.issues.filter((i) => i.severity === severity)) {
      line(`  ${LABEL[severity].padEnd(8)} ${issue.kind.padEnd(22)} ${issue.message}`);
    }
  }
}

if (data.records.length > 0) {
  const dash = buildDashboard(data.records, { services: [] }, data.dateRange);
  line();
  line(`Trend check (last ${dash.overview.windowDays} days vs the ${dash.overview.windowDays} before):`);
  for (const s of dash.services) {
    const t = s.trend;
    const detail = t.signals.length ? t.signals.map((x) => x.message).join("; ") : "steady";
    line(
      `  ${t.status.toUpperCase().padEnd(12)} ${s.service.padEnd(16)} err ${formatPercent(s.totals.errorRate).padStart(6)}  p95 ${formatMs(s.totals.avgP95Ms).padStart(9)}  cost ${formatUsd(s.totals.costUsd).padStart(8)}  ${detail}`,
    );
  }
}

if (data.records.length === 0) {
  line();
  line("No usable rows. The dashboard would show an empty state.");
  process.exitCode = 1;
}
