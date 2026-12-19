"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { DailyPoint, ServiceSummary } from "@/lib/analytics/types";
import { formatCount, formatDay, formatMs, formatPercent, formatUsd } from "@/lib/format";
import { StatusMark } from "../ui/StatusMark";
import type { MetricKey } from "./useUrlQuery";
import styles from "./TrendChart.module.css";

const METRICS: { key: MetricKey; label: string; format: (v: number | null) => string }[] = [
  { key: "p95Ms", label: "p95 latency", format: formatMs },
  { key: "errorRate", label: "Error rate", format: formatPercent },
  { key: "requests", label: "Requests", format: formatCount },
  { key: "costUsd", label: "Cost", format: (v) => formatUsd(v, { precise: true }) },
];

interface TrendChartProps {
  summary: ServiceSummary;
  services: string[];
  windowDays: number;
  metric: MetricKey;
  selectedDay: string | null;
  onMetric: (metric: MetricKey) => void;
  onFocus: (service: string) => void;
  onSelectDay: (day: string | null) => void;
  onSearchRegion: (region: string) => void;
}

const HEIGHT = 320;
const M = { top: 24, right: 16, bottom: 32, left: 64 };

/**
 * The main chart, drawn in plain SVG. On top of the daily line it shows the
 * two things the alert is based on: the "before" level as a dashed line, and
 * the day the service started getting worse. Click a day to open it in the
 * ledger next to the chart. Missing days break the line instead of dropping
 * to zero.
 */
export function TrendChart({
  summary,
  services,
  windowDays,
  metric,
  selectedDay,
  onMetric,
  onFocus,
  onSelectDay,
  onSearchRegion,
}: TrendChartProps) {
  const [hover, setHover] = useState<number | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const width = useWidth(wrapRef);

  const def = METRICS.find((m) => m.key === metric)!;
  const points = summary.daily;
  const values = useMemo(() => points.map((p) => p[metric]), [points, metric]);
  const baseline = useMemo(() => baselineFor(summary, metric, windowDays), [summary, metric, windowDays]);
  const geometry = useMemo(() => layout(values, baseline, width), [values, baseline, width]);

  const status = summary.trend.status;
  const lineColor = status === "critical" || status === "warning" ? "var(--accent)" : "var(--text)";
  const shadeStart = windowDays >= 2 && points.length >= windowDays * 2 ? points.length - windowDays : null;
  const onsetIndex = summary.trend.degradingSince ? points.findIndex((p) => p.date === summary.trend.degradingSince) : -1;
  const selectedIndex = selectedDay ? points.findIndex((p) => p.date === selectedDay) : -1;
  const hovered = hover !== null ? points[hover] : undefined;

  const indexAt = (clientX: number, rect: DOMRect) => {
    if (!geometry) return null;
    const i = Math.round((clientX - rect.left - M.left) / geometry.step);
    return i >= 0 && i < points.length ? i : null;
  };

  return (
    <div className={styles.panel}>
      <div className={styles.header}>
        <div className={styles.titleRow}>
          <h2 id="chart-heading" className={styles.title}>
            <label className="visually-hidden" htmlFor="chart-service">
              Service shown in chart
            </label>
            <select
              id="chart-service"
              className={styles.serviceSelect}
              value={summary.service}
              onChange={(e) => onFocus(e.target.value)}
            >
              {services.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </h2>
          <StatusMark status={status} />
          <span className={styles.regions}>
            {summary.regions.map((r) => (
              <button
                key={r}
                type="button"
                className={`${styles.region} num`}
                onClick={() => onSearchRegion(r)}
                title={`Show every service in ${r}`}
              >
                {r}
              </button>
            ))}
          </span>
        </div>
        <div className={styles.tabs} role="tablist" aria-label="Metric">
          {METRICS.map((m) => (
            <button
              key={m.key}
              type="button"
              role="tab"
              aria-selected={metric === m.key}
              className={styles.tab}
              onClick={() => onMetric(m.key)}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      <div ref={wrapRef} className={styles.canvas}>
        {width > 0 && geometry && (
          <svg
            width={width}
            height={HEIGHT}
            role="img"
            aria-label={`${summary.service} ${def.label}, daily from ${formatDay(points[0]?.date)} to ${formatDay(points[points.length - 1]?.date)}. Click a day for details.`}
            onMouseLeave={() => setHover(null)}
            onMouseMove={(e) => setHover(indexAt(e.clientX, e.currentTarget.getBoundingClientRect()))}
            onClick={(e) => {
              const i = indexAt(e.clientX, e.currentTarget.getBoundingClientRect());
              if (i === null) return;
              const d = points[i]!.date;
              onSelectDay(d === selectedDay ? null : d);
            }}
          >
            {shadeStart !== null && (
              <rect
                x={geometry.x(shadeStart) - geometry.step / 2}
                y={M.top}
                width={width - M.right - geometry.x(shadeStart) + geometry.step / 2}
                height={HEIGHT - M.top - M.bottom}
                fill="var(--raised)"
              />
            )}

            {geometry.ticks.map((t) => (
              <g key={t}>
                <line x1={M.left} x2={width - M.right} y1={geometry.y(t)} y2={geometry.y(t)} stroke="var(--hairline)" />
                <text x={M.left - 12} y={geometry.y(t)} dy="0.32em" textAnchor="end" className={styles.axis}>
                  {def.format(t)}
                </text>
              </g>
            ))}

            {points.map((p, i) =>
              i % geometry.labelEvery === 0 || i === points.length - 1 ? (
                <text key={p.date} x={geometry.x(i)} y={HEIGHT - 10} textAnchor="middle" className={styles.axis}>
                  {formatDay(p.date)}
                </text>
              ) : null,
            )}

            {/* Skip the window label when it would collide with the onset label on narrow screens. */}
            {shadeStart !== null && (onsetIndex < 0 || geometry.x(onsetIndex) < width - M.right - 96) && (
              <text x={width - M.right} y={M.top - 8} textAnchor="end" className={styles.note}>
                last {windowDays} days
              </text>
            )}

            {baseline !== null && (
              <g>
                <line
                  x1={M.left}
                  x2={width - M.right}
                  y1={geometry.y(baseline)}
                  y2={geometry.y(baseline)}
                  stroke="var(--text-3)"
                  strokeDasharray="4 4"
                />
                <text x={M.left + 8} y={geometry.y(baseline) - 6} className={styles.note}>
                  before {def.format(baseline)}
                </text>
              </g>
            )}

            {onsetIndex >= 0 && (
              <g>
                <line
                  x1={geometry.x(onsetIndex)}
                  x2={geometry.x(onsetIndex)}
                  y1={M.top}
                  y2={HEIGHT - M.bottom}
                  stroke="var(--accent)"
                  strokeWidth={1}
                />
                <text x={geometry.x(onsetIndex) - 6} y={M.top - 8} textAnchor="end" className={styles.onset}>
                  worse since {formatDay(points[onsetIndex]!.date)}
                </text>
              </g>
            )}

            <path d={geometry.path} fill="none" stroke={lineColor} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {values.map((v, i) =>
              v !== null && isIsolated(values, i) ? (
                <circle key={i} cx={geometry.x(i)} cy={geometry.y(v)} r={2.5} fill={lineColor} />
              ) : null,
            )}
            {values.map((v, i) =>
              v === null ? (
                <text key={`gap-${i}`} x={geometry.x(i)} y={HEIGHT - M.bottom - 6} textAnchor="middle" className={styles.gap}>
                  ×
                </text>
              ) : null,
            )}

            {selectedIndex >= 0 && (
              <g pointerEvents="none">
                <line
                  x1={geometry.x(selectedIndex)}
                  x2={geometry.x(selectedIndex)}
                  y1={M.top}
                  y2={HEIGHT - M.bottom}
                  stroke="var(--text)"
                />
                {values[selectedIndex] != null && (
                  <circle cx={geometry.x(selectedIndex)} cy={geometry.y(values[selectedIndex]!)} r={4} fill="var(--text)" />
                )}
              </g>
            )}

            {hover !== null && hover !== selectedIndex && hovered && (
              <g pointerEvents="none">
                <line
                  x1={geometry.x(hover)}
                  x2={geometry.x(hover)}
                  y1={M.top}
                  y2={HEIGHT - M.bottom}
                  stroke="var(--text-3)"
                  strokeDasharray="2 3"
                />
                {values[hover] != null && (
                  <circle cx={geometry.x(hover)} cy={geometry.y(values[hover]!)} r={4} fill="var(--surface)" stroke={lineColor} strokeWidth={2} />
                )}
              </g>
            )}
          </svg>
        )}
        {!geometry && width > 0 && <p className={styles.empty}>No {def.label.toLowerCase()} data in this range</p>}
        {hovered && geometry && <Tooltip point={hovered} left={geometry.x(hover!)} width={width} />}
      </div>
      <p className={styles.legend}>
        <span>
          <i className={styles.keyDash} aria-hidden="true" /> level in the {windowDays} days before
        </span>
        {onsetIndex >= 0 && (
          <span>
            <i className={styles.keyOnset} aria-hidden="true" /> first day of the current bad run
          </span>
        )}
        <span>× no usable value</span>
        <span>Click a day to see it in the ledger</span>
      </p>
    </div>
  );
}

function Tooltip({ point, left, width }: { point: DailyPoint; left: number; width: number }) {
  const flip = left > width - 200;
  return (
    <div className={styles.tooltip} style={flip ? { right: width - left + 12 } : { left: left + 12 }} role="status">
      <strong>{formatDay(point.date, true)}</strong>
      <dl className="num">
        <dt>p95</dt>
        <dd>{formatMs(point.p95Ms)}</dd>
        <dt>Errors</dt>
        <dd>
          {formatCount(point.errors)} · {formatPercent(point.errorRate)}
        </dd>
        <dt>Requests</dt>
        <dd>{formatCount(point.requests)}</dd>
        <dt>Cost</dt>
        <dd>{formatUsd(point.costUsd, { precise: true })}</dd>
      </dl>
    </div>
  );
}

/** The comparison window's level for a metric, matching what the trend check uses. */
function baselineFor(summary: ServiceSummary, metric: MetricKey, windowDays: number): number | null {
  const prev = summary.trend.previous;
  if (!prev || summary.trend.status === "insufficient") return null;
  if (metric === "p95Ms") return prev.p95Ms;
  if (metric === "errorRate") return prev.errorRate;
  if (metric === "costUsd") return prev.dailyCostUsd;
  const days = summary.daily.slice(-2 * windowDays, -windowDays).map((d) => d.requests).filter((v): v is number => v !== null);
  return days.length ? days.reduce((a, b) => a + b, 0) / days.length : null;
}

function layout(values: (number | null)[], baseline: number | null, width: number) {
  const known = values.filter((v): v is number => v !== null);
  if (known.length === 0 || width <= 0) return null;

  const max = niceCeil(Math.max(...known, baseline ?? 0) * 1.08);
  const innerW = width - M.left - M.right;
  const innerH = HEIGHT - M.top - M.bottom;
  const step = values.length > 1 ? innerW / (values.length - 1) : 0;
  const x = (i: number) => M.left + (values.length > 1 ? i * step : innerW / 2);
  const y = (v: number) => M.top + innerH - (max > 0 ? (v / max) * innerH : 0);

  let path = "";
  let penDown = false;
  values.forEach((v, i) => {
    if (v === null) {
      penDown = false;
      return;
    }
    path += `${penDown ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
    penDown = true;
  });

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);
  const labelEvery = Math.max(1, Math.ceil(values.length / Math.max(2, Math.floor(innerW / 72))));
  return { x, y, step: step || innerW, path, ticks, labelEvery };
}

function niceCeil(v: number): number {
  if (v <= 0) return 1;
  const exp = Math.pow(10, Math.floor(Math.log10(v)));
  const f = v / exp;
  const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return nice * exp;
}

function isIsolated(values: (number | null)[], i: number): boolean {
  return (i === 0 || values[i - 1] == null) && (i === values.length - 1 || values[i + 1] == null);
}

function useWidth(ref: React.RefObject<HTMLDivElement | null>): number {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.floor(entry.contentRect.width));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}
