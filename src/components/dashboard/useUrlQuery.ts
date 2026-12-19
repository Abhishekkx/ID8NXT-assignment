"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { parseUsageQuery } from "@/lib/analytics/filters";
import type { UsageQuery } from "@/lib/analytics/types";
import type { DateRange } from "@/lib/data/types";
import { isValidIsoDate } from "@/lib/dates";

/**
 * All dashboard state lives in the URL, so any view can be bookmarked or
 * shared: filters (service, from, to, q) and view state (focused service,
 * chart metric, table sort, attention-only view, selected day).
 *
 * Reads location.search through useSyncExternalStore. The server snapshot
 * is empty, so the static HTML shows the default view and the URL state
 * applies on hydration. Writes use history.replaceState: no navigation and
 * no server round trip.
 */

export const METRICS = ["p95Ms", "errorRate", "requests", "costUsd"] as const;
export type MetricKey = (typeof METRICS)[number];

export const SORT_KEYS = ["status", "service", "requests", "errorRate", "p95", "cost", "costPer1k"] as const;
export type SortKey = (typeof SORT_KEYS)[number];
export interface Sort {
  key: SortKey;
  dir: 1 | -1;
}

export type View = "all" | "attention";

export interface DashboardUrlState {
  query: UsageQuery;
  focus: string | null;
  metric: MetricKey;
  sort: Sort;
  view: View;
  day: string | null;
}

export interface UrlStateUpdate {
  services?: string[];
  from?: string | null;
  to?: string | null;
  search?: string;
  focus?: string | null;
  metric?: MetricKey;
  sort?: Sort;
  view?: View;
  day?: string | null;
}

const URL_EVENT = "dashboard:urlchange";
const DEFAULT_SORT: Sort = { key: "status", dir: 1 };

function subscribe(onChange: () => void): () => void {
  window.addEventListener("popstate", onChange);
  window.addEventListener(URL_EVENT, onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener(URL_EVENT, onChange);
  };
}

const getSnapshot = () => window.location.search;
const getServerSnapshot = () => "";

/**
 * Like parseUsageQuery, but each bad param is ignored on its own instead
 * of discarding the whole state, so one hand-edited value doesn't reset
 * the page.
 */
function lenientParse(
  search: string,
  known: { services: string[]; dateRange: DateRange | null },
): DashboardUrlState {
  const params = new URLSearchParams(search);
  const query: UsageQuery = { services: [] };

  const services = parseUsageQuery({ service: params.getAll("service") }, known);
  if (services.ok) query.services = services.query.services;

  const dates = parseUsageQuery({ from: params.get("from") ?? undefined, to: params.get("to") ?? undefined }, known);
  if (dates.ok) {
    if (dates.query.from) query.from = dates.query.from;
    if (dates.query.to) query.to = dates.query.to;
  }

  const q = parseUsageQuery({ q: params.get("q") ?? undefined }, known);
  if (q.ok && q.query.search) query.search = q.query.search;

  const focus = params.get("focus");
  const metric = params.get("metric");
  const rawSort = params.get("sort") ?? "";
  const sortKey = rawSort.replace(/^-/, "");
  const day = params.get("day");

  return {
    query,
    focus: focus && known.services.includes(focus) ? focus : null,
    metric: (METRICS as readonly string[]).includes(metric ?? "") ? (metric as MetricKey) : "p95Ms",
    sort: (SORT_KEYS as readonly string[]).includes(sortKey)
      ? { key: sortKey as SortKey, dir: rawSort.startsWith("-") ? -1 : 1 }
      : DEFAULT_SORT,
    view: params.get("view") === "attention" ? "attention" : "all",
    day: day && isValidIsoDate(day) ? day : null,
  };
}

export function useUrlQuery(known: { services: string[]; dateRange: DateRange | null }) {
  const search = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const { services, dateRange } = known;
  const state = useMemo(() => lenientParse(search, { services, dateRange }), [search, services, dateRange]);

  const update = useCallback((patch: UrlStateUpdate) => {
    const params = new URLSearchParams(window.location.search);
    const set = (key: string, value: string | null | undefined) => {
      if (value) params.set(key, value);
      else params.delete(key);
    };
    if (patch.services !== undefined) set("service", patch.services.join(","));
    if (patch.from !== undefined) set("from", patch.from);
    if (patch.to !== undefined) set("to", patch.to);
    if (patch.search !== undefined) set("q", patch.search.trim() ? patch.search : null);
    if (patch.focus !== undefined) set("focus", patch.focus);
    if (patch.metric !== undefined) set("metric", patch.metric === "p95Ms" ? null : patch.metric);
    if (patch.sort !== undefined) {
      const isDefault = patch.sort.key === DEFAULT_SORT.key && patch.sort.dir === DEFAULT_SORT.dir;
      set("sort", isDefault ? null : `${patch.sort.dir === -1 ? "-" : ""}${patch.sort.key}`);
    }
    if (patch.view !== undefined) set("view", patch.view === "all" ? null : patch.view);
    if (patch.day !== undefined) set("day", patch.day);

    const qs = params.toString();
    const url = `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`;
    window.history.replaceState(window.history.state, "", url);
    window.dispatchEvent(new Event(URL_EVENT));
  }, []);

  const reset = useCallback(() => {
    window.history.replaceState(window.history.state, "", window.location.pathname);
    window.dispatchEvent(new Event(URL_EVENT));
  }, []);

  return { ...state, update, reset };
}
