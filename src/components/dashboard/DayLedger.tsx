"use client";

import { useEffect, useMemo, useRef } from "react";
import type { ServiceSummary } from "@/lib/analytics/types";
import type { DataIssue } from "@/lib/data/types";
import { formatCount, formatDay, formatMs, formatPercent, formatUsd } from "@/lib/format";
import styles from "./DayLedger.module.css";

interface DayLedgerProps {
  summary: ServiceSummary;
  issues: DataIssue[];
  windowDays: number;
  selectedDay: string | null;
  onSelectDay: (day: string | null) => void;
}

/**
 * Day-by-day figures for the service in the chart, newest first. Days the
 * cleaning step touched carry a dagger, and the selected day lists exactly
 * what was changed, so a number on the chart can always be traced to its row.
 */
export function DayLedger({ summary, issues, windowDays, selectedDay, onSelectDay }: DayLedgerProps) {
  const notes = useMemo(() => {
    const byDay = new Map<string, DataIssue[]>();
    for (const issue of issues) {
      if (issue.service !== summary.service || !issue.date || issue.severity === "info") continue;
      const list = byDay.get(issue.date);
      if (list) list.push(issue);
      else byDay.set(issue.date, [issue]);
    }
    return byDay;
  }, [issues, summary.service]);

  const days = useMemo(() => [...summary.daily].reverse(), [summary.daily]);
  const windowStart = windowDays >= 2 && summary.daily.length >= windowDays * 2 ? summary.daily[summary.daily.length - windowDays]?.date : null;
  const selected = selectedDay ? summary.daily.find((d) => d.date === selectedDay) : undefined;

  // Keep the selected row visible when it's chosen from the chart.
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!selectedDay) return;
    const row = scrollRef.current?.querySelector<HTMLElement>(`[data-day="${selectedDay}"]`);
    row?.scrollIntoView({ block: "nearest" });
  }, [selectedDay, summary.service]);

  const t = summary.totals;

  return (
    <aside className={styles.ledger} aria-labelledby="ledger-heading">
      <div className={styles.head}>
        <h3 id="ledger-heading" className={styles.title}>
          {selected ? formatDay(selected.date, true) : "Day by day"}
        </h3>
        {selected && (
          <button type="button" className={styles.link} onClick={() => onSelectDay(null)}>
            All days
          </button>
        )}
      </div>

      {selected ? (
        <dl className={`${styles.facts} num`}>
          <dt>Requests</dt>
          <dd>{formatCount(selected.requests)}</dd>
          <dt>Errors</dt>
          <dd>
            {formatCount(selected.errors)} <span className={styles.dim}>{formatPercent(selected.errorRate)}</span>
          </dd>
          <dt>p95</dt>
          <dd>{formatMs(selected.p95Ms)}</dd>
          <dt>Cost</dt>
          <dd>{formatUsd(selected.costUsd, { precise: true })}</dd>
        </dl>
      ) : (
        <dl className={`${styles.facts} num`}>
          <dt>Requests</dt>
          <dd>{formatCount(t.requests)}</dd>
          <dt>Error rate</dt>
          <dd>{formatPercent(t.errorRate)}</dd>
          <dt>Avg p95</dt>
          <dd>
            {formatMs(t.avgP95Ms)} <span className={styles.dim}>peak {formatMs(t.peakP95Ms)}</span>
          </dd>
          <dt>Cost</dt>
          <dd>
            {formatUsd(t.costUsd)} <span className={styles.dim}>{formatUsd(t.costPer1k, { precise: true })}/1k</span>
          </dd>
        </dl>
      )}

      {selected && (notes.get(selected.date)?.length ?? 0) > 0 && (
        <ul className={styles.notes}>
          {notes.get(selected.date)!.map((n, i) => (
            <li key={i}>
              <span className={styles.dagger}>†</span>
              {n.message}
            </li>
          ))}
        </ul>
      )}

      <div ref={scrollRef} className={styles.scroll}>
        <table className={`${styles.table} num`}>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Req</th>
              <th scope="col">Err</th>
              <th scope="col">p95 ms</th>
              <th scope="col">Cost</th>
            </tr>
          </thead>
          <tbody>
            {days.map((d) => {
              const dayNotes = notes.get(d.date);
              const inWindow = windowStart !== null && windowStart !== undefined && d.date >= windowStart;
              const empty = d.requests === null && d.p95Ms === null && d.costUsd === null;
              return (
                <tr
                  key={d.date}
                  data-day={d.date}
                  className={[
                    d.date === selectedDay ? styles.selected : "",
                    inWindow ? styles.inWindow : "",
                    empty ? styles.emptyRow : "",
                  ].join(" ")}
                  onClick={() => onSelectDay(d.date === selectedDay ? null : d.date)}
                >
                  <th scope="row">
                    <button
                      type="button"
                      className={styles.dayButton}
                      aria-pressed={d.date === selectedDay}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectDay(d.date === selectedDay ? null : d.date);
                      }}
                    >
                      {formatDay(d.date)}
                      {dayNotes && (
                        <span className={styles.dagger} title={dayNotes.map((n) => n.message).join("\n")}>
                          †
                        </span>
                      )}
                    </button>
                  </th>
                  <td>{formatCount(d.requests)}</td>
                  <td>{d.errorRate === null ? "—" : `${(d.errorRate * 100).toFixed(1)}%`}</td>
                  <td>{d.p95Ms === null ? "—" : Math.round(d.p95Ms).toLocaleString("en-US")}</td>
                  <td>{d.costUsd === null ? "—" : `$${Math.round(d.costUsd).toLocaleString("en-US")}`}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className={styles.foot}>
        {windowStart ? (
          <>
            <i className={styles.windowKey} aria-hidden="true" /> last {windowDays} days
          </>
        ) : null}
        <span>
          <span className={styles.dagger}>†</span> corrected on this day
        </span>
      </p>
    </aside>
  );
}
