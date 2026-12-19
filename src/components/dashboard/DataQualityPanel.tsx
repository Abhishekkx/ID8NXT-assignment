"use client";

import { useMemo, useState } from "react";
import type { CleanResult, DataIssue, IssueSeverity } from "@/lib/data/types";
import { formatDay } from "@/lib/format";
import styles from "./DataQualityPanel.module.css";

interface DataQualityPanelProps {
  issues: DataIssue[];
  stats: CleanResult["stats"];
  source: string;
  /** Opens the service and day an issue refers to; null when there is nothing to open. */
  onOpenIssue: ((service: string, day: string | null) => void) | null;
}

const SEVERITIES: { key: IssueSeverity; label: string; help: string }[] = [
  { key: "error", label: "Dropped", help: "Rows that could not be used" },
  { key: "warning", label: "Adjusted", help: "Values excluded or moved; numbers may shift" },
  { key: "info", label: "Normalised", help: "Harmless clean-up such as renames" },
];

const PAGE = 50;

/** Every correction the cleaning step made. Nothing is fixed silently. */
export function DataQualityPanel({ issues, stats, source, onOpenIssue }: DataQualityPanelProps) {
  const counts = useMemo(() => {
    const c: Record<IssueSeverity, number> = { error: 0, warning: 0, info: 0 };
    for (const i of issues) c[i.severity]++;
    return c;
  }, [issues]);

  const [active, setActive] = useState<Set<IssueSeverity>>(() => new Set(["error", "warning", "info"]));
  const [limit, setLimit] = useState(PAGE);
  const visible = useMemo(() => issues.filter((i) => active.has(i.severity)), [issues, active]);

  const toggle = (key: IssueSeverity) =>
    setActive((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  return (
    <details className={styles.panel} id="data-quality">
      <summary className={styles.summary}>
        <span className={styles.title}>Data quality</span>
        <span className={`${styles.meta} num`}>
          {stats.inputRows.toLocaleString("en-US")} rows in {source}, {stats.keptRows.toLocaleString("en-US")} used,{" "}
          {stats.droppedRows.toLocaleString("en-US")} dropped
          {counts.warning > 0 && `, ${counts.warning} adjusted`}
        </span>
      </summary>

      <div className={styles.body}>
        {issues.length === 0 ? (
          <p className={styles.empty}>No problems found. Every row was used as provided</p>
        ) : (
          <>
            <div className={styles.filters} role="group" aria-label="Filter by kind">
              {SEVERITIES.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  className={styles.filter}
                  aria-pressed={active.has(s.key)}
                  onClick={() => toggle(s.key)}
                  title={s.help}
                  disabled={counts[s.key] === 0}
                >
                  {s.label} <span className="num">{counts[s.key]}</span>
                </button>
              ))}
            </div>
            <div className={styles.scroll}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Kind</th>
                    <th scope="col">Day</th>
                    <th scope="col">Service</th>
                    <th scope="col">What happened</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.slice(0, limit).map((issue, i) => {
                    const openable = Boolean(onOpenIssue && issue.service);
                    const open = () => openable && onOpenIssue!(issue.service!, issue.date ?? null);
                    return (
                      <tr
                        key={`${issue.kind}-${issue.rowIndex ?? "x"}-${issue.field ?? ""}-${issue.date ?? ""}-${i}`}
                        className={openable ? styles.openable : undefined}
                        onClick={open}
                      >
                        <td>
                          <span className={`${styles.kind} ${styles[issue.severity]}`}>{issue.kind.replaceAll("_", " ")}</span>
                        </td>
                        <td className="num">{issue.date ? formatDay(issue.date) : "—"}</td>
                        <td>
                          {openable ? (
                            <button
                              type="button"
                              className={styles.serviceLink}
                              onClick={(e) => {
                                e.stopPropagation();
                                open();
                              }}
                              title={`Open ${issue.service}${issue.date ? ` on ${formatDay(issue.date)}` : ""}`}
                            >
                              {issue.service}
                            </button>
                          ) : (
                            (issue.service ?? "—")
                          )}
                        </td>
                        <td className={styles.message}>{issue.message}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {visible.length > limit && (
              <button type="button" className={styles.more} onClick={() => setLimit((l) => l + PAGE * 4)}>
                Show {Math.min(visible.length - limit, PAGE * 4)} more of {visible.length - limit}
              </button>
            )}
          </>
        )}
      </div>
    </details>
  );
}
