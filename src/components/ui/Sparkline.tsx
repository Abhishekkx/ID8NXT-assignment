import { memo } from "react";

interface SparklineProps {
  values: (number | null)[];
  width?: number;
  height?: number;
  /** Number of trailing points to shade, e.g. the current trend window. */
  highlightLast?: number;
  tone?: "critical" | "warning" | "healthy" | "insufficient";
  label: string;
}

const TONE: Record<NonNullable<SparklineProps["tone"]>, string> = {
  critical: "var(--bad)",
  warning: "var(--accent)",
  healthy: "var(--text-3)",
  insufficient: "var(--text-3)",
};

/**
 * Small inline trend line. Null values break the line instead of dropping
 * to zero. It's plain SVG with no charting library, so it costs nothing in
 * the bundle.
 */
export const Sparkline = memo(function Sparkline({
  values,
  width = 120,
  height = 28,
  highlightLast = 0,
  tone = "healthy",
  label,
}: SparklineProps) {
  const known = values.filter((v): v is number => v !== null);
  if (known.length < 2) {
    return <svg width={width} height={height} role="img" aria-label={`${label}: not enough data`} />;
  }

  // Zero-based, so ordinary day-to-day noise stays flat and only real
  // changes, such as a latency climb, stand out between rows.
  const min = Math.min(0, ...known);
  const max = Math.max(...known);
  const span = max - min || 1;
  const pad = 2;
  const step = values.length > 1 ? (width - pad * 2) / (values.length - 1) : 0;
  const x = (i: number) => pad + i * step;
  const y = (v: number) => height - pad - ((v - min) / span) * (height - pad * 2);

  let d = "";
  let penDown = false;
  values.forEach((v, i) => {
    if (v === null) {
      penDown = false;
      return;
    }
    d += `${penDown ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
    penDown = true;
  });

  const shadeFrom = highlightLast > 0 ? x(Math.max(0, values.length - highlightLast)) : null;

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
      {shadeFrom !== null && (
        <rect x={shadeFrom} y={0} width={width - shadeFrom} height={height} fill="var(--raised)" />
      )}
      <path d={d} fill="none" stroke={TONE[tone]} strokeWidth={tone === "healthy" || tone === "insufficient" ? 1 : 1.5} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
});
