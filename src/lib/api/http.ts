import { parseUsageQuery } from "../analytics/filters";
import type { UsageQuery } from "../analytics/types";
import { loadUsageData, type LoadedUsageData } from "../data/load";
import type { DataIssue, IssueSeverity } from "../data/types";

/**
 * Shared plumbing for the route handlers, so each route only has to build
 * its response body.
 */

/**
 * The data changes once a day at most. The CDN may serve a cached response
 * for 5 minutes, then stale copies for up to a day while it refreshes in the
 * background, so repeat requests never wait on the function.
 */
const CACHE_CONTROL = "public, s-maxage=300, stale-while-revalidate=86400";

export function json(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: status === 200 ? { "Cache-Control": CACHE_CONTROL } : { "Cache-Control": "no-store" },
  });
}

export function countIssues(issues: DataIssue[]): Record<IssueSeverity, number> {
  const counts: Record<IssueSeverity, number> = { error: 0, warning: 0, info: 0 };
  for (const issue of issues) counts[issue.severity]++;
  return counts;
}

export function metaFor(data: LoadedUsageData) {
  return {
    source: data.source,
    dateRange: data.dateRange,
    services: data.services,
    issueCounts: countIssues(data.issues),
  };
}

type Handler = (ctx: { data: LoadedUsageData; query: UsageQuery; params: URLSearchParams }) => unknown;

/** Loads data, validates the query string, and turns failures into 400 or 500 responses. */
export function handleQuery(request: Request, handler: Handler): Response {
  try {
    const params = new URL(request.url).searchParams;
    const data = loadUsageData();
    const parsed = parseUsageQuery(params, data);
    if (!parsed.ok) {
      return json({ error: "invalid_query", details: parsed.errors }, 400);
    }
    return json(handler({ data, query: parsed.query, params }));
  } catch (err) {
    console.error("[api] unexpected error", err);
    return json({ error: "internal_error" }, 500);
  }
}
