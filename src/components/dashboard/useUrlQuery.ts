"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { parseUsageQuery } from "@/lib/analytics/filters";
import type { UsageQuery } from "@/lib/analytics/types";
import type { DateRange } from "@/lib/data/types";

/**
 * Keeps the dashboard filters in the URL, so a view can be bookmarked or
 * shared ("?service=search&from=2026-10-20").
 *
 * Reads location.search through useSyncExternalStore. The server snapshot
 * is empty, so the static HTML shows the default view and the URL filters
 * apply on hydration. Writes use history.replaceState, which updates the
 * URL without a navigation or server round trip.
 */

const URL_EVENT = "dashboard:urlchange";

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

export interface DashboardUrlState {
  query: UsageQuery;
  focus: string | null;
}

export interface UrlQueryUpdate {
  services?: string[];
  from?: string | null;
  to?: string | null;
  search?: string;
  focus?: string | null;
}

/**
 * Like parseUsageQuery, but a bad param is ignored instead of discarding the
 * whole query, so one hand-edited value doesn't reset the page.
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
  return { query, focus: focus && known.services.includes(focus) ? focus : null };
}

export function useUrlQuery(known: { services: string[]; dateRange: DateRange | null }) {
  const search = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const { services, dateRange } = known;
  const state = useMemo(() => lenientParse(search, { services, dateRange }), [search, services, dateRange]);

  const update = useCallback((patch: UrlQueryUpdate) => {
    const params = new URLSearchParams(window.location.search);
    const set = (key: string, value: string | null | undefined) => {
      if (value) params.set(key, value);
      else params.delete(key);
    };
    if (patch.services !== undefined) {
      params.delete("service");
      if (patch.services.length > 0) params.set("service", patch.services.join(","));
    }
    if (patch.from !== undefined) set("from", patch.from);
    if (patch.to !== undefined) set("to", patch.to);
    if (patch.search !== undefined) set("q", patch.search.trim() ? patch.search : null);
    if (patch.focus !== undefined) set("focus", patch.focus);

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
