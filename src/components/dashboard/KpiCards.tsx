import type { Overview } from "@/lib/analytics/types";
import { formatChange, formatPercent, formatPp, formatUsd } from "@/lib/format";
import type { MetricKey, View } from "./useUrlQuery";
import styles from "./KpiCards.module.css";

interface KpiCardsProps {
  overview: Overview;
  serviceCount: number;
  metric: MetricKey;
  view: View;
  onShowAttention: () => void;
  onShowErrors: () => void;
  onShowSpend: () => void;
}

type Tone = "bad" | "good" | "flat";

/**
 * Three figures, each tied to a decision, and each one a control:
 * - Need attention → show only those services in the table
 * - Error rate     → chart error rate and rank services by it
 * - Spend          → chart cost and rank services by it
 */
export function KpiCards({ overview, serviceCount, metric, view, onShowAttention, onShowErrors, onShowSpend }: KpiCardsProps) {
  const { attention, errorRate, spend, windowDays, totals } = overview;
  const flagged = attention.critical.length + attention.warning.length;
  const hasWindow = windowDays >= 2;

  const errorTone: Tone =
    errorRate.changePp == null ? "flat" : errorRate.changePp > 0.05 ? "bad" : errorRate.changePp < -0.05 ? "good" : "flat";
  const spendTone: Tone = spend.change == null ? "flat" : spend.change > 0.1 ? "bad" : spend.change < -0.1 ? "good" : "flat";

  return (
    <section className={styles.strip} aria-label="Headline figures">
      <button
        type="button"
        className={`${styles.cell} ${flagged > 0 ? styles.alarm : ""}`}
        aria-pressed={view === "attention"}
        disabled={flagged === 0}
        onClick={onShowAttention}
      >
        <span className={styles.label}>Need attention</span>
        <span className={`${styles.figure} num`}>
          {flagged}
          <span className={styles.of}>of {serviceCount}</span>
        </span>
        <span className={styles.context}>
          {flagged === 0
            ? "All services steady"
            : [
                attention.critical.length ? `${attention.critical.length} critical` : null,
                attention.warning.length ? `${attention.warning.length} to watch` : null,
              ]
                .filter(Boolean)
                .join(", ")}
        </span>
        {flagged > 0 && <span className={styles.action}>{view === "attention" ? "Showing only these" : "List only these"}</span>}
      </button>

      <button type="button" className={styles.cell} aria-pressed={metric === "errorRate"} onClick={onShowErrors}>
        <span className={styles.label}>Error rate{hasWindow ? `, last ${windowDays} days` : ""}</span>
        <span className={`${styles.figure} num`}>{formatPercent(hasWindow ? errorRate.current : totals.errorRate)}</span>
        <span className={styles.context}>
          {hasWindow && errorRate.changePp != null ? (
            <>
              <span className={`${styles.delta} ${styles[errorTone]} num`}>{formatPp(errorRate.changePp)}</span> against{" "}
              <span className="num">{formatPercent(errorRate.previous)}</span> the {windowDays} days before
            </>
          ) : (
            "Over the selected days"
          )}
        </span>
        <span className={styles.action}>Chart errors, rank by rate</span>
      </button>

      <button type="button" className={styles.cell} aria-pressed={metric === "costUsd"} onClick={onShowSpend}>
        <span className={styles.label}>Spend, selected days</span>
        <span className={`${styles.figure} num`}>{formatUsd(spend.total)}</span>
        <span className={styles.context}>
          {hasWindow && spend.change != null && (
            <>
              <span className={`${styles.delta} ${styles[spendTone]} num`}>{formatChange(spend.change)}</span> daily, last{" "}
              {windowDays} days against before.{" "}
            </>
          )}
          <span className="num">{formatUsd(totals.costPer1k, { precise: true })}</span> per 1k requests
        </span>
        <span className={styles.action}>Chart cost, rank by spend</span>
      </button>
    </section>
  );
}
