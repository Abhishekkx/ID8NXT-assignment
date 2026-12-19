"use client";

import { useCallback, useDeferredValue, useMemo } from "react";
import { buildDashboard } from "@/lib/analytics/dashboard";
import { TREND_RULES } from "@/lib/analytics/trends";
import type { CleanResult } from "@/lib/data/types";
import { formatRange } from "@/lib/format";
import { AttentionPanel } from "./AttentionPanel";
import { DataQualityPanel } from "./DataQualityPanel";
import { FilterBar } from "./FilterBar";
import { KpiCards } from "./KpiCards";
import { ServiceTable } from "./ServiceTable";
import { TrendChart } from "./TrendChart";
import { useUrlQuery } from "./useUrlQuery";
import styles from "./Dashboard.module.css";

export type DashboardData = Pick<CleanResult, "records" | "services" | "dateRange" | "issues" | "stats"> & {
  source: string;
};

/**
 * Client root. The cleaned dataset comes embedded in the page, and every
 * filter change is recomputed in the browser with the same buildDashboard()
 * the API uses. That takes well under a millisecond for this data, so
 * filtering needs no network round trip.
 */
export function Dashboard({ data }: { data: DashboardData }) {
  const { records, services, dateRange, issues, stats, source } = data;
  const known = useMemo(() => ({ services, dateRange }), [services, dateRange]);
  const { query, focus, update, reset } = useUrlQuery(known);

  // Typing in search stays responsive even if the dataset grows a lot.
  const deferredQuery = useDeferredValue(query);
  const dashboard = useMemo(
    () => buildDashboard(records, deferredQuery, dateRange),
    [records, deferredQuery, dateRange],
  );

  const focusedSummary =
    dashboard.services.find((s) => s.service === focus) ?? dashboard.services[0] ?? null;

  const onFocus = useCallback(
    (service: string) => {
      update({ focus: service });
      if (typeof window !== "undefined" && window.matchMedia("(max-width: 900px)").matches) {
        document.getElementById("chart-heading")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    },
    [update],
  );

  if (!dateRange) {
    const reason = issues.find((i) => i.kind === "invalid_root")?.message ?? "The dataset contains no usable rows.";
    return (
      <main className={styles.page}>
        <Header subtitle="No data loaded" />
        <section className={styles.emptyState} role="alert">
          <h2>No usable data</h2>
          <p>{reason}</p>
          <p className={styles.hint}>
            Check <code>data/service-usage.json</code>, or set <code>DATA_FILE</code> to another dataset, then run{" "}
            <code>npm run validate-data</code> for details.
          </p>
        </section>
        <DataQualityPanel issues={issues} stats={stats} source={source} />
      </main>
    );
  }

  const range = dashboard.range ?? dateRange;
  const isPending = deferredQuery !== query;

  return (
    <main className={styles.page}>
      <Header
        subtitle={`${formatRange(range.start, range.end)} · ${services.length} services · ${source}`}
        onQualityClick={() => {
          const el = document.getElementById("data-quality") as HTMLDetailsElement | null;
          if (el) {
            el.open = true;
            el.scrollIntoView({ behavior: "smooth", block: "start" });
          }
        }}
        adjusted={issues.filter((i) => i.severity !== "info").length}
      />

      <FilterBar services={services} dataRange={dateRange} query={query} onChange={update} onReset={reset} />

      <div className={styles.stack} aria-busy={isPending}>
        {dashboard.services.length === 0 ? (
          <section className={styles.emptyState}>
            <h2>Nothing matches these filters</h2>
            <p>
              No rows for {query.search ? <>“{query.search}”</> : "this selection"} in {formatRange(range.start, range.end)}.
            </p>
            <button type="button" className={styles.resetButton} onClick={reset}>
              Clear filters
            </button>
          </section>
        ) : (
          <>
            <AttentionPanel services={dashboard.services} windowDays={dashboard.overview.windowDays} onFocus={onFocus} />
            <KpiCards overview={dashboard.overview} serviceCount={dashboard.services.length} />
            {focusedSummary && (
              <TrendChart
                summary={focusedSummary}
                services={dashboard.services.map((s) => s.service)}
                windowDays={dashboard.overview.windowDays}
                onFocus={onFocus}
              />
            )}
            <ServiceTable
              services={dashboard.services}
              focused={focusedSummary?.service ?? null}
              windowDays={dashboard.overview.windowDays}
              onFocus={onFocus}
            />
          </>
        )}

        <DataQualityPanel issues={issues} stats={stats} source={source} />
        <Methodology />
      </div>
    </main>
  );
}

function Header({
  subtitle,
  adjusted,
  onQualityClick,
}: {
  subtitle: string;
  adjusted?: number;
  onQualityClick?: () => void;
}) {
  return (
    <header className={styles.header}>
      <div>
        <h1 className={styles.title}>Service health</h1>
        <p className={styles.subtitle}>{subtitle}</p>
      </div>
      {onQualityClick && adjusted !== undefined && adjusted > 0 && (
        <button type="button" className={styles.qualityPill} onClick={onQualityClick}>
          {adjusted} data {adjusted === 1 ? "fix" : "fixes"} applied
        </button>
      )}
    </header>
  );
}

function Methodology() {
  const { p95, errorRate, cost, maxWindowDays } = TREND_RULES;
  return (
    <footer className={styles.method}>
      <h2>How this page decides</h2>
      <ul>
        <li>
          <strong>Trend window:</strong> the last {maxWindowDays} days of the selected range vs the {maxWindowDays} days
          before (shorter ranges use two halves). Each 7-day window has one weekend, so the weekend dip in traffic
          doesn&apos;t look like a change.
        </li>
        <li>
          <strong>Latency:</strong> median daily p95 per window, so one bad day can&apos;t trigger an alert. Critical at +
          {Math.round((p95.critical.ratio - 1) * 100)}% and +{p95.critical.minDeltaMs} ms; watch at +
          {Math.round((p95.warning.ratio - 1) * 100)}% and +{p95.warning.minDeltaMs} ms.
        </li>
        <li>
          <strong>Errors:</strong> errors ÷ requests per window. Critical at {errorRate.critical.ratio}× and +
          {errorRate.critical.minDeltaPp}pp, or above {errorRate.critical.absolute * 100}%; watch at{" "}
          {errorRate.warning.ratio}× and +{errorRate.warning.minDeltaPp}pp.
        </li>
        <li>
          <strong>Spend:</strong> watch when mean daily cost rises {Math.round((cost.warning.ratio - 1) * 100)}% or more.
        </li>
        <li>
          <strong>Missing or bad values</strong> are left out, never counted as zero. Every correction is listed under
          Data quality.
        </li>
      </ul>
    </footer>
  );
}
