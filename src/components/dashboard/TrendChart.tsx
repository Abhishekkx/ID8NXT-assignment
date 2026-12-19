"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { DailyPoint, ServiceSummary } from "@/lib/analytics/types";
import { formatCount, formatDay, formatMs, formatPercent, formatUsd } from "@/lib/format";
import { StatusBadge } from "../ui/StatusBadge";
import styles from "./TrendChart.module.css";

type MetricKey = "p95Ms" | "errorRate" | "requests" | "costUsd";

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
  onFocus: (service: string) => void;
}

const HEIGHT = 260;
const M = { top: 16, right: 16, bottom: 28, left: 64 };

/**
 * Daily line chart for one service, drawn in plain SVG. The current trend
 * window is shaded so it's clear which days the alert compares. Missing
 * days break the line instead of dropping to zero.
 */
export function TrendChart({ summary, services, windowDays, onFocus }: TrendChartProps) {
  const [metric, setMetric] = useState<MetricKey>("p95Ms");
  const [hover, setHover] = useState<number | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const width = useWidth(wrapRef);

  const def = METRICS.find((m) => m.key === metric)!;
  const points = summary.daily;
  const values = useMemo(() => points.map((p) => p[metric]), [points, metric]);
  const geometry = useMemo(() => layout(values, width), [values, width]);

  const shadeStart = windowDays >= 2 && points.length >= windowDays * 2 ? points.length - windowDays : null;
  const hovered = hover !== null ? points[hover] : undefined;

  return (
    <section className={styles.panel} aria-labelledby="chart-heading">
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
          <StatusBadge status={summary.trend.status} />
          <span className={styles.regions}>{summary.regions.join(", ")}</span>
        </div>
        <div className={styles.tabs} role="tablist" aria-label="Metric">
          {METRICS.map((m) => (
            <button
              key={m.key}
              type="button"
              role="tab"
              aria-selected={metric === m.key}
              className={styles.tab}
              onClick={() => setMetric(m.key)}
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
            aria-label={`${summary.service} ${def.label}, daily from ${formatDay(points[0]?.date)} to ${formatDay(points[points.length - 1]?.date)}`}
            onMouseLeave={() => setHover(null)}
            onMouseMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const i = Math.round((e.clientX - rect.left - M.left) / geometry.step);
              setHover(i >= 0 && i < points.length ? i : null);
            }}
          >
            {shadeStart !== null && (
              <>
                <rect
                  x={geometry.x(shadeStart) - geometry.step / 2}
                  y={M.top}
                  width={width - M.right - geometry.x(shadeStart) + geometry.step / 2}
                  height={HEIGHT - M.top - M.bottom}
                  fill="var(--accent-soft)"
                />
                <text x={width - M.right - 4} y={M.top + 12} textAnchor="end" className={styles.shadeLabel}>
                  last {windowDays} days
                </text>
              </>
            )}

            {geometry.ticks.map((t) => (
              <g key={t}>
                <line x1={M.left} x2={width - M.right} y1={geometry.y(t)} y2={geometry.y(t)} stroke="var(--border)" />
                <text x={M.left - 8} y={geometry.y(t)} dy="0.32em" textAnchor="end" className={styles.axis}>
                  {def.format(t)}
                </text>
              </g>
            ))}

            {points.map((p, i) =>
              i % geometry.labelEvery === 0 || i === points.length - 1 ? (
                <text key={p.date} x={geometry.x(i)} y={HEIGHT - 8} textAnchor="middle" className={styles.axis}>
                  {formatDay(p.date)}
                </text>
              ) : null,
            )}

            <path d={geometry.path} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinejoin="round" />
            {values.map((v, i) =>
              v !== null && isIsolated(values, i) ? (
                <circle key={i} cx={geometry.x(i)} cy={geometry.y(v)} r={2.5} fill="var(--accent)" />
              ) : null,
            )}
            {values.map((v, i) =>
              v === null ? (
                <text key={`gap-${i}`} x={geometry.x(i)} y={HEIGHT - M.bottom - 4} textAnchor="middle" className={styles.gap}>
                  ×
                </text>
              ) : null,
            )}

            {hover !== null && hovered && (
              <g pointerEvents="none">
                <line
                  x1={geometry.x(hover)}
                  x2={geometry.x(hover)}
                  y1={M.top}
                  y2={HEIGHT - M.bottom}
                  stroke="var(--text-subtle)"
                  strokeDasharray="3 3"
                />
                {values[hover] != null && (
                  <circle cx={geometry.x(hover)} cy={geometry.y(values[hover]!)} r={4} fill="var(--surface)" stroke="var(--accent)" strokeWidth={2} />
                )}
              </g>
            )}
          </svg>
        )}
        {!geometry && width > 0 && <p className={styles.empty}>No {def.label.toLowerCase()} data in this range.</p>}
        {hovered && geometry && (
          <Tooltip point={hovered} left={geometry.x(hover!)} width={width} />
        )}
      </div>
      <p className={styles.legend}>
        × marks a day with no usable value. Missing values are left out, not counted as zero.
      </p>
    </section>
  );
}

function Tooltip({ point, left, width }: { point: DailyPoint; left: number; width: number }) {
  const flip = left > width - 190;
  return (
    <div className={styles.tooltip} style={flip ? { right: width - left + 12 } : { left: left + 12 }} role="status">
      <strong>{formatDay(point.date, true)}</strong>
      <dl>
        <dt>p95</dt>
        <dd>{formatMs(point.p95Ms)}</dd>
        <dt>Error rate</dt>
        <dd>{formatPercent(point.errorRate)}</dd>
        <dt>Requests</dt>
        <dd>{formatCount(point.requests)}</dd>
        <dt>Errors</dt>
        <dd>{formatCount(point.errors)}</dd>
        <dt>Cost</dt>
        <dd>{formatUsd(point.costUsd, { precise: true })}</dd>
      </dl>
    </div>
  );
}

function layout(values: (number | null)[], width: number) {
  const known = values.filter((v): v is number => v !== null);
  if (known.length === 0 || width <= 0) return null;

  const max = niceCeil(Math.max(...known) * 1.08);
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
  const labelEvery = Math.max(1, Math.ceil(values.length / Math.max(2, Math.floor(innerW / 70))));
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
