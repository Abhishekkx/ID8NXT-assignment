import type { HealthStatus } from "@/lib/analytics/types";
import styles from "./StatusMark.module.css";

/**
 * The page's signature: a fixed-width glyph plus a word, like an indicator
 * on an instrument panel. Shape and word carry the meaning as well as
 * colour, so status still reads in greyscale or for colour-blind users.
 */
const MARKS: Record<HealthStatus, { glyph: string; label: string }> = {
  critical: { glyph: "■", label: "Critical" },
  warning: { glyph: "▲", label: "Watch" },
  healthy: { glyph: "·", label: "Stable" },
  insufficient: { glyph: "○", label: "Too little data" },
};

export function StatusMark({ status, compact = false }: { status: HealthStatus; compact?: boolean }) {
  const { glyph, label } = MARKS[status];
  return (
    <span className={`${styles.mark} ${styles[status]}`} title={compact ? label : undefined}>
      <span className={styles.glyph} aria-hidden="true">
        {glyph}
      </span>
      {compact ? <span className="visually-hidden">{label}</span> : label}
    </span>
  );
}
