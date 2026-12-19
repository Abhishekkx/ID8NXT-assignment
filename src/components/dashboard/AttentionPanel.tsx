import type { ServiceSummary } from "@/lib/analytics/types";
import { formatDay, formatRange } from "@/lib/format";
import { Sparkline } from "../ui/Sparkline";
import { StatusMark } from "../ui/StatusMark";
import styles from "./AttentionPanel.module.css";

interface AttentionPanelProps {
  services: ServiceSummary[];
  windowDays: number;
  onOpen: (service: string) => void;
}

/**
 * The first thing read each morning, written like a handover note: one line
 * per service that is getting worse, saying what changed and since when.
 * Each line opens that service's chart and day-by-day ledger.
 */
export function AttentionPanel({ services, windowDays, onOpen }: AttentionPanelProps) {
  const flagged = services.filter((s) => s.trend.status === "critical" || s.trend.status === "warning");
  const sample = services.find((s) => s.trend.current && s.trend.previous)?.trend;
  const comparison =
    sample?.current && sample.previous
      ? `${formatRange(sample.current.start, sample.current.end)} against ${formatRange(sample.previous.start, sample.previous.end)}`
      : null;

  if (services.length > 0 && services.every((s) => s.trend.status === "insufficient")) {
    return (
      <section className={styles.brief} aria-label="Needs attention">
        <p className={styles.quiet}>
          <span className={styles.glyph}>○</span>
          This range is too short to compare. Pick at least 4 days to see which services are getting worse
        </p>
      </section>
    );
  }

  if (flagged.length === 0) {
    return (
      <section className={styles.brief} aria-label="Needs attention">
        <p className={styles.quiet}>
          <span className={styles.glyph}>·</span>
          Nothing is getting worse. Latency, errors and spend are steady over the last {windowDays} days
          {comparison && <span className={`${styles.meta} num`}>{comparison}</span>}
        </p>
      </section>
    );
  }

  return (
    <section className={styles.brief} aria-labelledby="attention-heading">
      <div className={styles.head}>
        <h2 id="attention-heading" className={styles.title}>
          {flagged.length} of {services.length} {services.length === 1 ? "service needs" : "services need"} attention
        </h2>
        {comparison && <p className={`${styles.meta} num`}>{comparison}</p>}
      </div>
      <ol className={styles.list}>
        {flagged.map((s) => (
          <li key={s.service}>
            <button type="button" className={styles.row} onClick={() => onOpen(s.service)}>
              <span className={styles.name}>
                <StatusMark status={s.trend.status} compact />
                {s.service}
              </span>
              <span className={styles.reasons}>
                {s.trend.signals.map((signal, i) => (
                  <span key={signal.metric}>
                    {i === 0 ? capitalize(signal.message) : signal.message}
                    {i < s.trend.signals.length - 1 ? "; " : ""}
                  </span>
                ))}
              </span>
              <span className={`${styles.since} num`}>
                {s.trend.degradingSince ? `since ${formatDay(s.trend.degradingSince)}` : ""}
              </span>
              <Sparkline
                values={s.daily.map((d) => d.p95Ms)}
                width={112}
                highlightLast={windowDays}
                tone={s.trend.status}
                label={`${s.service} p95 latency, daily`}
              />
              <span className={styles.open} aria-hidden="true">
                Open
              </span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

function capitalize(text: string): string {
  // "p95" is a unit name and stays lower-case.
  if (/^p\d/.test(text)) return text;
  return text.charAt(0).toUpperCase() + text.slice(1);
}
