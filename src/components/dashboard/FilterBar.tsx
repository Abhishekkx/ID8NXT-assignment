"use client";

import { useState } from "react";
import type { UsageQuery } from "@/lib/analytics/types";
import type { DateRange } from "@/lib/data/types";
import { addDays } from "@/lib/dates";
import type { UrlStateUpdate } from "./useUrlQuery";
import styles from "./FilterBar.module.css";

interface FilterBarProps {
  services: string[];
  dataRange: DateRange;
  query: UsageQuery;
  onChange: (patch: UrlStateUpdate) => void;
  onReset: () => void;
}

const PRESETS = [
  { label: "Last 7 days", short: "7d", days: 7 },
  { label: "Last 14 days", short: "14d", days: 14 },
  { label: "All days", short: "All", days: null },
] as const;

export function FilterBar({ services, dataRange, query, onChange, onReset }: FilterBarProps) {
  const from = query.from ?? dataRange.start;
  const to = query.to ?? dataRange.end;
  const selected = query.services.length === 1 ? query.services[0]! : query.services.length > 1 ? "__multi" : "";

  // Keep the typed text locally so trailing spaces survive while typing. When
  // the URL changes from outside (Clear, back button, a shared link), update
  // the input during render rather than in an effect.
  const urlSearch = query.search ?? "";
  const [searchText, setSearchText] = useState(urlSearch);
  const [syncedSearch, setSyncedSearch] = useState(urlSearch);
  if (urlSearch !== syncedSearch) {
    setSyncedSearch(urlSearch);
    if (searchText.trim() !== urlSearch) setSearchText(urlSearch);
  }

  // "All" wins when the data is shorter than a preset.
  const isAll = from === dataRange.start && to === dataRange.end;
  const activePreset = isAll
    ? "All"
    : PRESETS.find((p) => p.days !== null && to === dataRange.end && from === addDays(dataRange.end, -(p.days - 1)))
        ?.short;

  const isFiltered = query.services.length > 0 || Boolean(query.search) || !isAll;

  return (
    <div className={styles.bar} role="search" aria-label="Filter the dashboard">
      <label className={styles.field}>
        <span className={styles.label}>Service</span>
        <select
          className={styles.control}
          value={selected}
          onChange={(e) =>
            onChange({ services: e.target.value ? [e.target.value] : [], focus: e.target.value || null, day: null })
          }
        >
          <option value="">All {services.length}</option>
          {selected === "__multi" && <option value="__multi">{query.services.length} selected</option>}
          {services.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </label>

      <div className={styles.field}>
        <span className={styles.label} id="range-label">
          Days
        </span>
        <div className={styles.range} role="group" aria-labelledby="range-label">
          <input
            type="date"
            className={`${styles.control} num`}
            aria-label="From"
            value={from}
            min={dataRange.start}
            max={to}
            onChange={(e) =>
              e.target.value && onChange({ from: e.target.value === dataRange.start ? null : e.target.value })
            }
          />
          <span className={styles.to} aria-hidden="true">
            to
          </span>
          <input
            type="date"
            className={`${styles.control} num`}
            aria-label="To"
            value={to}
            min={from}
            max={dataRange.end}
            onChange={(e) => e.target.value && onChange({ to: e.target.value === dataRange.end ? null : e.target.value })}
          />
          <div className={styles.presets} role="group" aria-label="Quick ranges">
            {PRESETS.map((p) => (
              <button
                key={p.short}
                type="button"
                className={`${styles.preset} num`}
                aria-pressed={activePreset === p.short}
                aria-label={p.label}
                onClick={() =>
                  onChange(
                    p.days === null
                      ? { from: null, to: null }
                      : { from: later(dataRange.start, addDays(dataRange.end, -(p.days - 1))), to: null },
                  )
                }
              >
                {p.short}
              </button>
            ))}
          </div>
        </div>
      </div>

      <label className={`${styles.field} ${styles.grow}`}>
        <span className={styles.label}>Find</span>
        <input
          type="search"
          className={styles.control}
          placeholder="Service or region"
          value={searchText}
          maxLength={100}
          onChange={(e) => {
            setSearchText(e.target.value);
            onChange({ search: e.target.value.trim() });
          }}
        />
      </label>

      <button type="button" className={styles.clear} onClick={onReset} disabled={!isFiltered}>
        Clear
      </button>
    </div>
  );
}

function later(a: string, b: string): string {
  return a > b ? a : b;
}
