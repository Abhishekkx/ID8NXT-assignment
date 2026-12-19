"use client";

import { useMemo, useState } from "react";
import type { HealthStatus, ServiceSummary } from "@/lib/analytics/types";
import { formatChange, formatCount, formatMs, formatPercent, formatPp, formatUsd } from "@/lib/format";
import { Sparkline } from "../ui/Sparkline";
import { StatusBadge } from "../ui/StatusBadge";
import styles from "./ServiceTable.module.css";

type SortKey = "status" | "service" | "requests" | "errorRate" | "p95" | "cost" | "costPer1k";

const STATUS_RANK: Record<HealthStatus, number> = { critical: 0, warning: 1, insufficient: 2, healthy: 3 };

const COLUMNS: { key: SortKey; label: string; numeric?: boolean; title?: string }[] = [
  { key: "service", label: "Service" },
  { key: "status", label: "Status" },
  { key: "requests", label: "Requests", numeric: true },
  { key: "errorRate", label: "Error rate", numeric: true, title: "Errors ÷ requests over the selected range; change is last window vs the one before" },
  { key: "p95", label: "Avg p95", numeric: true, title: "Mean of daily p95; change compares the median of each window" },
  { key: "cost", label: "Cost", numeric: true },
  { key: "costPer1k", label: "Cost / 1k req", numeric: true },
];

interface ServiceTableProps {
  services: ServiceSummary[];
  focused: string | null;
  windowDays: number;
  onFocus: (service: string) => void;
}

export function ServiceTable({ services, focused, windowDays, onFocus }: ServiceTableProps) {
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "status", dir: 1 });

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
    // Sorting by status keeps the urgency order from buildDashboard.
    if (sort.key === "status" && sort.dir === 1) return services;
    return [...services].sort((a, b) => {
      const va = value(a);
      const vb = value(b);
      const cmp = typeof va === "string" ? va.localeCompare(vb as string) : va - (vb as number);
      return cmp * sort.dir || a.service.localeCompare(b.service);
    });
  }, [services, sort]);

  const toggle = (key: SortKey) =>
    setSort((s) =>
      s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: key === "service" || key === "status" ? 1 : -1 },
    );

  return (
    <section className={styles.panel} aria-labelledby="services-heading">
      <div className={styles.header}>
        <h2 id="services-heading" className={styles.title}>
          Services
        </h2>
        <p className={styles.sub}>Click a row to chart it. Column headers sort.</p>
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
                  <button type="button" className={styles.sortButton} onClick={() => toggle(c.key)} title={c.title}>
                    {c.label}
                    <span className={styles.sortIcon} aria-hidden="true">
                      {sort.key === c.key ? (sort.dir === 1 ? "▲" : "▼") : ""}
                    </span>
                  </button>
                </th>
              ))}
              <th scope="col" className={styles.trendCol}>
                p95 trend
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => {
              const t = s.trend;
              return (
                <tr
                  key={s.service}
                  className={s.service === focused ? styles.focused : undefined}
                  onClick={() => onFocus(s.service)}
                >
                  <th scope="row">
                    <button
                      type="button"
                      className={styles.rowButton}
                      onClick={(e) => {
                        e.stopPropagation();
                        onFocus(s.service);
                      }}
                      aria-pressed={s.service === focused}
                    >
                      <span className={styles.name}>{s.service}</span>
                      <span className={styles.region}>{s.regions.join(", ")}</span>
                    </button>
                  </th>
                  <td>
                    <StatusBadge status={t.status} />
                  </td>
                  <td className={`${styles.numeric} num`}>{formatCount(s.totals.requests)}</td>
                  <td className={`${styles.numeric} num`}>
                    {formatPercent(s.totals.errorRate)}
                    <Delta text={formatPp(t.errorRateChangePp)} bad={(t.errorRateChangePp ?? 0) >= 0.2} good={(t.errorRateChangePp ?? 0) <= -0.2} show={t.errorRateChangePp != null} />
                  </td>
                  <td className={`${styles.numeric} num`}>
                    {formatMs(s.totals.avgP95Ms)}
                    <Delta text={formatChange(t.p95Change)} bad={(t.p95Change ?? 0) >= 0.2} good={(t.p95Change ?? 0) <= -0.2} show={t.p95Change != null} />
                  </td>
                  <td className={`${styles.numeric} num`}>
                    {formatUsd(s.totals.costUsd)}
                    <Delta text={formatChange(t.costChange)} bad={(t.costChange ?? 0) >= 0.3} good={false} show={t.costChange != null} />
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
