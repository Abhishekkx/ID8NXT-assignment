"use client";

import { useMemo } from "react";
import type { HealthStatus, ServiceSummary } from "@/lib/analytics/types";
import { formatChange, formatCount, formatMs, formatPercent, formatPp, formatUsd } from "@/lib/format";
import { Sparkline } from "../ui/Sparkline";
import { StatusMark } from "../ui/StatusMark";
import type { Sort, SortKey, View } from "./useUrlQuery";
import styles from "./ServiceTable.module.css";

const STATUS_RANK: Record<HealthStatus, number> = { critical: 0, warning: 1, insufficient: 2, healthy: 3 };

const COLUMNS: { key: SortKey; label: string; numeric?: boolean; title?: string }[] = [
  { key: "service", label: "Service" },
  { key: "status", label: "Status" },
  { key: "requests", label: "Requests", numeric: true },
  { key: "errorRate", label: "Error rate", numeric: true, title: "Errors ÷ requests over the selected days; below it, the change in the last window" },
  { key: "p95", label: "Avg p95", numeric: true, title: "Mean of daily p95; below it, the change between window medians" },
  { key: "cost", label: "Cost", numeric: true },
  { key: "costPer1k", label: "Per 1k req", numeric: true },
];

interface ServiceTableProps {
  services: ServiceSummary[];
  total: number;
  view: View;
  flagged: number;
  focused: string | null;
  sort: Sort;
  windowDays: number;
  onSort: (sort: Sort) => void;
  onShowAll: () => void;
  onOpen: (service: string) => void;
  onSearchRegion: (region: string) => void;
}

export function ServiceTable({
  services,
  total,
  view,
  flagged,
  focused,
  sort,
  windowDays,
  onSort,
  onShowAll,
  onOpen,
  onSearchRegion,
}: ServiceTableProps) {
  const rows = useMemo(() => {
    const value = (s: ServiceSummary): number | string => {
      switch (sort.key) {
        case "status":
          return STATUS_RANK[s.trend.status];
        case "service":
          return s.service;
        case "requests":
          return s.totals.requests;
        case "errorRate":
          return s.totals.errorRate ?? -1;
        case "p95":
          return s.totals.avgP95Ms ?? -1;
        case "cost":
          return s.totals.costUsd;
        case "costPer1k":
          return s.totals.costPer1k ?? -1;
      }
    };
    // Ascending status keeps the urgency order from buildDashboard.
    if (sort.key === "status" && sort.dir === 1) return services;
    return [...services].sort((a, b) => {
      const va = value(a);
      const vb = value(b);
      const cmp = typeof va === "string" ? va.localeCompare(vb as string) : va - (vb as number);
      return cmp * sort.dir || a.service.localeCompare(b.service);
    });
  }, [services, sort]);

  const toggle = (key: SortKey) =>
    onSort(
      sort.key === key
        ? { key, dir: sort.dir === 1 ? -1 : 1 }
        : { key, dir: key === "service" || key === "status" ? 1 : -1 },
    );

  return (
    <section id="services" className={styles.section} aria-labelledby="services-heading">
      <div className={styles.head}>
        <h2 id="services-heading" className={styles.title}>
          Services
        </h2>
        {view === "attention" ? (
          <p className={styles.sub}>
            Showing the {flagged} that need attention, of {total}.{" "}
            <button type="button" className={styles.link} onClick={onShowAll}>
              Show all
            </button>
          </p>
        ) : (
          <p className={styles.sub}>Select a service to chart it. Headers sort</p>
        )}
      </div>
      <div className={styles.scroll}>
        <table className={styles.table}>
          <thead>
            <tr>
              {COLUMNS.map((c) => (
                <th
                  key={c.key}
                  scope="col"
                  className={c.numeric ? styles.numeric : undefined}
                  aria-sort={sort.key === c.key ? (sort.dir === 1 ? "ascending" : "descending") : "none"}
                >
                  <button
                    type="button"
                    className={`${styles.sortButton} ${sort.key === c.key ? styles.sorted : ""}`}
                    onClick={() => toggle(c.key)}
                    title={c.title}
                  >
                    {c.label}
                    <span className={styles.arrow} aria-hidden="true">
                      {sort.key === c.key ? (sort.dir === 1 ? "↑" : "↓") : ""}
                    </span>
                  </button>
                </th>
              ))}
              <th scope="col" className={styles.trendCol}>
                p95, daily
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => {
              const t = s.trend;
              const isFocused = s.service === focused;
              return (
                <tr key={s.service} className={isFocused ? styles.focused : undefined} onClick={() => onOpen(s.service)}>
                  <th scope="row">
                    <button
                      type="button"
                      className={styles.name}
                      aria-current={isFocused ? "true" : undefined}
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpen(s.service);
                      }}
                    >
                      {s.service}
                    </button>
                    <span className={styles.regions}>
                      {s.regions.map((r) => (
                        <button
                          key={r}
                          type="button"
                          className={`${styles.region} num`}
                          title={`Show every service in ${r}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSearchRegion(r);
                          }}
                        >
                          {r}
                        </button>
                      ))}
                    </span>
                  </th>
                  <td>
                    <StatusMark status={t.status} />
                  </td>
                  <td className={`${styles.numeric} num`}>{formatCount(s.totals.requests)}</td>
                  <td className={`${styles.numeric} num`}>
                    {formatPercent(s.totals.errorRate)}
                    <Delta show={t.errorRateChangePp != null} text={formatPp(t.errorRateChangePp)} bad={(t.errorRateChangePp ?? 0) >= 0.2} good={(t.errorRateChangePp ?? 0) <= -0.2} />
                  </td>
                  <td className={`${styles.numeric} num`}>
                    {formatMs(s.totals.avgP95Ms)}
                    <Delta show={t.p95Change != null} text={formatChange(t.p95Change)} bad={(t.p95Change ?? 0) >= 0.2} good={(t.p95Change ?? 0) <= -0.2} />
                  </td>
                  <td className={`${styles.numeric} num`}>
                    {formatUsd(s.totals.costUsd)}
                    <Delta show={t.costChange != null} text={formatChange(t.costChange)} bad={(t.costChange ?? 0) >= 0.3} good={false} />
                  </td>
                  <td className={`${styles.numeric} num`}>{formatUsd(s.totals.costPer1k, { precise: true })}</td>
                  <td className={styles.trendCol}>
                    <Sparkline
                      values={s.daily.map((d) => d.p95Ms)}
                      highlightLast={windowDays >= 2 ? windowDays : 0}
                      tone={t.status}
                      label={`${s.service} p95 latency, daily`}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Delta({ text, bad, good, show }: { text: string; bad: boolean; good: boolean; show: boolean }) {
  if (!show) return null;
  return <span className={`${styles.delta} ${bad ? styles.bad : good ? styles.good : ""}`}>{text}</span>;
}
