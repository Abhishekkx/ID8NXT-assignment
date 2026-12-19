import type { ServiceSummary } from "@/lib/analytics/types";
import { formatDay, formatRange } from "@/lib/format";
import { Sparkline } from "../ui/Sparkline";
import { StatusBadge } from "../ui/StatusBadge";
import styles from "./AttentionPanel.module.css";

interface AttentionPanelProps {
  services: ServiceSummary[];
  windowDays: number;
  onFocus: (service: string) => void;
}

/**
 * The first thing on the page: services that are getting worse, each with a
 * plain-language reason, or a short all-clear when none are.
 */
export function AttentionPanel({ services, windowDays, onFocus }: AttentionPanelProps) {
  const flagged = services.filter((s) => s.trend.status === "critical" || s.trend.status === "warning");
  const reference = services.find((s) => s.trend.current && s.trend.previous)?.trend;

  if (services.length > 0 && services.every((s) => s.trend.status === "insufficient")) {
    return (
      <section className={`${styles.panel} ${styles.neutral}`} aria-label="Needs attention">
        <p className={styles.calm}>
          This range is too short to compare trends. Pick at least 4 days to see which services are getting worse.
        </p>
      </section>
    );
  }

  if (flagged.length === 0) {
    return (
      <section className={`${styles.panel} ${styles.ok}`} aria-label="Needs attention">
        <p className={styles.calm}>
          <strong>No services are getting worse.</strong> Latency, error rate and spend are steady
          {reference?.current && reference.previous
            ? ` (last ${windowDays} days, ${formatRange(reference.current.start, reference.current.end)}, vs the ${windowDays} days before).`
            : "."}
        </p>
      </section>
    );
  }

  return (
    <section className={styles.panel} aria-labelledby="attention-heading">
      <div className={styles.header}>
        <h2 id="attention-heading" className={styles.title}>
          Needs attention
        </h2>
        {reference?.current && reference.previous && (
          <p className={styles.sub}>
            Last {windowDays} days ({formatRange(reference.current.start, reference.current.end)}) vs the {windowDays}{" "}
            days before
          </p>
        )}
      </div>
      <ul className={styles.list}>
        {flagged.map((s) => (
          <li key={s.service}>
            <button
              type="button"
              className={`${styles.item} ${styles[s.trend.status]}`}
              onClick={() => onFocus(s.service)}
              aria-label={`${s.service}: ${s.trend.signals.map((x) => x.message).join("; ")}. Show in chart.`}
            >
              <div className={styles.itemHead}>
                <span className={styles.service}>{s.service}</span>
                <StatusBadge status={s.trend.status} />
              </div>
              <ul className={styles.signals}>
                {s.trend.signals.map((signal) => (
                  <li key={signal.metric}>{capitalize(signal.message)}</li>
                ))}
              </ul>
              <div className={styles.itemFoot}>
                <span className={styles.since}>
                  {s.trend.degradingSince ? `Getting worse since ${formatDay(s.trend.degradingSince)}` : " "}
                </span>
                <Sparkline
                  values={s.daily.map((d) => d.p95Ms)}
                  highlightLast={windowDays}
                  tone={s.trend.status}
                  label={`${s.service} p95 latency, daily`}
                />
              </div>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function capitalize(text: string): string {
  // "p95" is a unit name and stays lower-case.
  if (/^p\d/.test(text)) return text;
  return text.charAt(0).toUpperCase() + text.slice(1);
}
