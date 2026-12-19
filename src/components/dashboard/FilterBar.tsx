"use client";

import { useState } from "react";
import type { UsageQuery } from "@/lib/analytics/types";
import type { DateRange } from "@/lib/data/types";
import { addDays } from "@/lib/dates";
import type { UrlQueryUpdate } from "./useUrlQuery";
import styles from "./FilterBar.module.css";

interface FilterBarProps {
  services: string[];
  dataRange: DateRange;
  query: UsageQuery;
  onChange: (patch: UrlQueryUpdate) => void;
  onReset: () => void;
}

const PRESETS = [
  { label: "7d", days: 7 },
  { label: "14d", days: 14 },
  { label: "All", days: null },
] as const;

export function FilterBar({ services, dataRange, query, onChange, onReset }: FilterBarProps) {
  const from = query.from ?? dataRange.start;
  const to = query.to ?? dataRange.end;
  const selected = query.services.length === 1 ? query.services[0]! : query.services.length > 1 ? "__multi" : "";

  // Keep the typed text locally so trailing spaces survive while typing.
  // The URL only stores the trimmed value.
  // When the URL changes from outside (Reset, back button, a shared link),
  // update the input during render rather than in an effect.
  const urlSearch = query.search ?? "";
  const [searchText, setSearchText] = useState(urlSearch);
  const [syncedSearch, setSyncedSearch] = useState(urlSearch);
  if (urlSearch !== syncedSearch) {
    setSyncedSearch(urlSearch);
    if (searchText.trim() !== urlSearch) setSearchText(urlSearch);
  }

  // "All" wins when the data is shorter than a preset, so 7d isn't
  // highlighted on a 5-day dataset.
  const isAll = from === dataRange.start && to === dataRange.end;
  const activePreset = isAll
    ? "All"
    : PRESETS.find(
        (p) => p.days !== null && to === dataRange.end && from === addDays(dataRange.end, -(p.days - 1)),
      )?.label;

  const isFiltered =
    query.services.length > 0 || Boolean(query.search) || from !== dataRange.start || to !== dataRange.end;

  return (
    <div className={styles.bar} role="search" aria-label="Filter the dashboard">
      <label className={styles.field}>
        <span className={styles.label}>Service</span>
        <select
          className={styles.control}
          value={selected}
          onChange={(e) => onChange({ services: e.target.value ? [e.target.value] : [], focus: null })}
        >
          <option value="">All services ({services.length})</option>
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
          Date range
        </span>
        <div className={styles.range} role="group" aria-labelledby="range-label">
          <input
            type="date"
            className={styles.control}
            aria-label="From"
            value={from}
            min={dataRange.start}
            max={to}
            onChange={(e) => e.target.value && onChange({ from: e.target.value === dataRange.start ? null : e.target.value })}
          />
          <span className={styles.sep} aria-hidden="true">
            →
          </span>
          <input
            type="date"
            className={styles.control}
            aria-label="To"
            value={to}
            min={from}
            max={dataRange.end}
            onChange={(e) => e.target.value && onChange({ to: e.target.value === dataRange.end ? null : e.target.value })}
          />
          <div className={styles.presets} role="group" aria-label="Quick ranges">
            {PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                className={styles.preset}
                aria-pressed={activePreset === p.label}
                onClick={() =>
                  onChange(
                    p.days === null
                      ? { from: null, to: null }
                      : { from: maxDate(dataRange.start, addDays(dataRange.end, -(p.days - 1))), to: null },
                  )
                }
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <label className={`${styles.field} ${styles.grow}`}>
        <span className={styles.label}>Search</span>
        <input
          type="search"
          className={styles.control}
          placeholder="Service or region, e.g. pay or eu-west"
          value={searchText}
          maxLength={100}
          onChange={(e) => {
            setSearchText(e.target.value);
            onChange({ search: e.target.value.trim() });
          }}
        />
      </label>

      <button type="button" className={styles.reset} onClick={onReset} disabled={!isFiltered}>
        Reset
      </button>
    </div>
  );
}

function maxDate(a: string, b: string): string {
  return a > b ? a : b;
}
