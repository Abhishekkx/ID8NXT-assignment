"use client";

import { useCallback, useDeferredValue, useMemo } from "react";
import { buildDashboard } from "@/lib/analytics/dashboard";
import { TREND_RULES } from "@/lib/analytics/trends";
import type { CleanResult } from "@/lib/data/types";
import { formatRange } from "@/lib/format";
import { AttentionPanel } from "./AttentionPanel";
import { DataQualityPanel } from "./DataQualityPanel";
import { DayLedger } from "./DayLedger";
import { FilterBar } from "./FilterBar";
import { KpiCards } from "./KpiCards";
import { ServiceTable } from "./ServiceTable";
import { TrendChart } from "./TrendChart";
import { useUrlQuery, type UrlStateUpdate } from "./useUrlQuery";
import styles from "./Dashboard.module.css";

export type DashboardData = Pick<CleanResult, "records" | "services" | "dateRange" | "issues" | "stats"> & {
  source: string;
};

/** Scrolls a section into view without moving focus. */
function reveal(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

/**
 * Client root. The cleaned dataset comes embedded in the page, and every
 * change is recomputed in the browser with the same buildDashboard() the API
 * uses. That takes well under a millisecond, so nothing waits on the network.
 *
 * Everything that shows data can be clicked: a figure filters or re-sorts,
 * a service opens its chart and day-by-day ledger, a day or a data issue
 * selects that day.
 */
export function Dashboard({ data }: { data: DashboardData }) {
  const { records, services, dateRange, issues, stats, source } = data;
  const known = useMemo(() => ({ services, dateRange }), [services, dateRange]);
  const state = useUrlQuery(known);
  const { query, focus, metric, sort, view, day, update, reset } = state;

  // Typing in search stays responsive even if the dataset grows a lot.
  const deferredQuery = useDeferredValue(query);
  const dashboard = useMemo(
    () => buildDashboard(records, deferredQuery, dateRange),
    [records, deferredQuery, dateRange],
  );

  const focused = dashboard.services.find((s) => s.service === focus) ?? dashboard.services[0] ?? null;
  const flagged = dashboard.overview.attention.critical.length + dashboard.overview.attention.warning.length;

  const openService = useCallback(
    (service: string, patch: UrlStateUpdate = {}) => {
      update({ focus: service, day: null, ...patch });
      reveal("focus");
    },
    [update],
  );

  const openIssue = useCallback(
    (service: string, issueDay: string | null) => {
      const visible = dashboard.services.some((s) => s.service === service);
      update({
        focus: service,
        day: issueDay,
        // If filters hide that service or day, clear them so the target is visible.
        ...(visible ? {} : { services: [], search: "" }),
        ...(issueDay && dashboard.range && (issueDay < dashboard.range.start || issueDay > dashboard.range.end)
          ? { from: null, to: null }
          : {}),
      });
      reveal("focus");
    },
    [dashboard.services, dashboard.range, update],
  );

  const openQuality = useCallback(() => {
    const el = document.getElementById("data-quality") as HTMLDetailsElement | null;
    if (el) el.open = true;
    reveal("data-quality");
  }, []);

  if (!dateRange) {
    const reason = issues.find((i) => i.kind === "invalid_root")?.message ?? "The dataset contains no usable rows.";
    return (
      <main className={styles.page}>
        <header className={styles.header}>
          <h1 className={styles.title}>Service health</h1>
          <p className={styles.meta}>No data loaded</p>
        </header>
        <section className={styles.empty} role="alert">
          <h2>No usable data</h2>
          <p>{reason}</p>
          <p className={styles.hint}>
            Check <code>data/service-usage.json</code>, or set <code>DATA_FILE</code> to another dataset. Run{" "}
            <code>npm run validate-data</code> for details.
          </p>
        </section>
        <DataQualityPanel issues={issues} stats={stats} source={source} onOpenIssue={null} />
      </main>
    );
  }

  const range = dashboard.range ?? dateRange;
  const corrections = issues.filter((i) => i.severity !== "info").length;
  const tableRows = view === "attention" ? dashboard.services.filter((s) => s.trend.status === "critical" || s.trend.status === "warning") : dashboard.services;

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Service health</h1>
        <p className={`${styles.meta} num`}>
          {formatRange(range.start, range.end)}
          <span className={styles.sep}>/</span>
          {services.length} services
          <span className={styles.sep}>/</span>
          {source}
          {corrections > 0 && (
            <>
              <span className={styles.sep}>/</span>
              <button type="button" className={styles.link} onClick={openQuality}>
                {corrections} {corrections === 1 ? "correction" : "corrections"}
              </button>
            </>
          )}
        </p>
      </header>

      <FilterBar services={services} dataRange={dateRange} query={query} onChange={update} onReset={reset} />

      <div className={styles.stack} aria-busy={deferredQuery !== query}>
        {dashboard.services.length === 0 ? (
          <section className={styles.empty}>
            <h2>Nothing matches these filters</h2>
            <p>
              No rows for {query.search ? <>“{query.search}”</> : "this selection"} in {formatRange(range.start, range.end)}
            </p>
            <button type="button" className={styles.link} onClick={reset}>
              Clear filters
            </button>
          </section>
        ) : (
          <>
            <AttentionPanel
              services={dashboard.services}
              windowDays={dashboard.overview.windowDays}
              onOpen={(service) => openService(service, { metric: "p95Ms" })}
            />

            <KpiCards
              overview={dashboard.overview}
              serviceCount={dashboard.services.length}
              metric={metric}
              view={view}
              onShowAttention={() => {
                update({ view: view === "attention" ? "all" : "attention" });
                if (view !== "attention") reveal("services");
              }}
              onShowErrors={() => {
                update({ metric: "errorRate", sort: { key: "errorRate", dir: -1 } });
                reveal("focus");
              }}
              onShowSpend={() => {
                update({ metric: "costUsd", sort: { key: "cost", dir: -1 } });
                reveal("focus");
              }}
            />

            {focused && (
              <section id="focus" className={styles.focus} aria-label={`${focused.service} detail`}>
                <TrendChart
                  summary={focused}
                  services={dashboard.services.map((s) => s.service)}
                  windowDays={dashboard.overview.windowDays}
                  metric={metric}
                  selectedDay={day}
                  onMetric={(m) => update({ metric: m })}
                  onFocus={(service) => update({ focus: service, day: null })}
                  onSelectDay={(d) => update({ day: d })}
                  onSearchRegion={(region) => update({ search: region })}
                />
                <DayLedger
                  summary={focused}
                  issues={issues}
                  windowDays={dashboard.overview.windowDays}
                  selectedDay={day}
                  onSelectDay={(d) => update({ day: d })}
                />
              </section>
            )}

            <ServiceTable
              services={tableRows}
              total={dashboard.services.length}
              view={view}
              flagged={flagged}
              focused={focused?.service ?? null}
              sort={sort}
              windowDays={dashboard.overview.windowDays}
              onSort={(s) => update({ sort: s })}
              onShowAll={() => update({ view: "all" })}
              onOpen={(service) => openService(service)}
              onSearchRegion={(region) => update({ search: region })}
            />
          </>
        )}

        <DataQualityPanel issues={issues} stats={stats} source={source} onOpenIssue={openIssue} />
        <Methodology />
      </div>
    </main>
  );
}

function Methodology() {
  const { p95, errorRate, cost, maxWindowDays } = TREND_RULES;
  return (
    <footer className={styles.method}>
      <h2>How this page decides</h2>
      <dl>
        <dt>Window</dt>
        <dd>
          The last {maxWindowDays} days of the selected range against the {maxWindowDays} days before; shorter ranges
          use two halves. Each 7-day window holds one weekend, so the weekend dip in traffic isn&apos;t read as a change
        </dd>
        <dt>Latency</dt>
        <dd>
          Median daily p95 in each window, so one bad day can&apos;t raise an alert. Critical at +
          {Math.round((p95.critical.ratio - 1) * 100)}% and +{p95.critical.minDeltaMs} ms, watch at +
          {Math.round((p95.warning.ratio - 1) * 100)}% and +{p95.warning.minDeltaMs} ms
        </dd>
        <dt>Errors</dt>
        <dd>
          Errors ÷ requests in each window. Critical at {errorRate.critical.ratio}× and +{errorRate.critical.minDeltaPp}pp,
          or above {errorRate.critical.absolute * 100}%; watch at {errorRate.warning.ratio}× and +
          {errorRate.warning.minDeltaPp}pp
        </dd>
        <dt>Spend</dt>
        <dd>Watch when average daily cost rises {Math.round((cost.warning.ratio - 1) * 100)}% or more</dd>
        <dt>Gaps</dt>
        <dd>Missing or bad values are left out, never counted as zero. Every correction is listed under Data quality</dd>
      </dl>
    </footer>
  );
}
