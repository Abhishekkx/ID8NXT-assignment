import type { Overview } from "@/lib/analytics/types";
import { formatChange, formatPercent, formatPp, formatUsd } from "@/lib/format";
import styles from "./KpiCards.module.css";

interface KpiCardsProps {
  overview: Overview;
  serviceCount: number;
}

type Tone = "bad" | "good" | "neutral";

/**
 * Three numbers, each tied to a decision:
 * - Needs attention: should I dig in today, and where?
 * - Error rate (last window): are users being hurt more than last week?
 * - Spend: is cost under control, and what does a request cost?
 */
export function KpiCards({ overview, serviceCount }: KpiCardsProps) {
  const { attention, errorRate, spend, windowDays, totals } = overview;
  const flagged = attention.critical.length + attention.warning.length;
  const hasWindow = windowDays >= 2;

  const errorTone: Tone =
    errorRate.changePp == null ? "neutral" : errorRate.changePp > 0.05 ? "bad" : errorRate.changePp < -0.05 ? "good" : "neutral";
  const spendTone: Tone =
    spend.change == null ? "neutral" : spend.change > 0.1 ? "bad" : spend.change < -0.1 ? "good" : "neutral";

  return (
    <section className={styles.grid} aria-label="Headline numbers">
      <article className={`${styles.card} ${attention.critical.length ? styles.alert : ""}`}>
        <h3 className={styles.label}>Needs attention</h3>
        <p className={`${styles.value} num`}>
          {flagged}
          <span className={styles.of}> / {serviceCount}</span>
        </p>
        <p className={styles.detail}>
          {flagged === 0
            ? "All services stable"
            : [
                attention.critical.length ? `${attention.critical.length} critical` : null,
                attention.warning.length ? `${attention.warning.length} to watch` : null,
              ]
                .filter(Boolean)
                .join(" · ")}
        </p>
      </article>

      <article className={styles.card}>
        <h3 className={styles.label}>Error rate{hasWindow ? ` · last ${windowDays}d` : ""}</h3>
        <p className={`${styles.value} num`}>{formatPercent(hasWindow ? errorRate.current : totals.errorRate)}</p>
        <p className={styles.detail}>
          {hasWindow && errorRate.changePp != null ? (
            <>
              <span className={`${styles.delta} ${styles[errorTone]}`}>{formatPp(errorRate.changePp)}</span> vs{" "}
              {formatPercent(errorRate.previous)} the {windowDays} days before
            </>
          ) : (
            "Over the selected range"
          )}
        </p>
      </article>

      <article className={styles.card}>
        <h3 className={styles.label}>Spend · selected range</h3>
        <p className={`${styles.value} num`}>{formatUsd(spend.total)}</p>
        <p className={styles.detail}>
          {hasWindow && spend.change != null && (
            <>
              <span className={`${styles.delta} ${styles[spendTone]}`}>{formatChange(spend.change)}</span> last{" "}
              {windowDays}d vs before ·{" "}
            </>
          )}
          {formatUsd(totals.costPer1k, { precise: true })} per 1k requests
        </p>
      </article>
    </section>
  );
}
