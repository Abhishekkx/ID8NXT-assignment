import type { HealthStatus } from "@/lib/analytics/types";
import styles from "./StatusBadge.module.css";

const LABELS: Record<HealthStatus, string> = {
  critical: "Critical",
  warning: "Watch",
  healthy: "Stable",
  insufficient: "Not enough data",
};

export function StatusBadge({ status }: { status: HealthStatus }) {
  return (
    <span className={`${styles.badge} ${styles[status]}`}>
      <span className={styles.dot} aria-hidden="true" />
      {LABELS[status]}
    </span>
  );
}
