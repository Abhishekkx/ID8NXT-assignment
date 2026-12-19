import { buildDashboard } from "@/lib/analytics/dashboard";
import { handleQuery, metaFor } from "@/lib/api/http";

/**
 * GET /api/summary
 * Headline numbers, per-service totals and trend checks, and the combined
 * daily series. Takes the same query params as /api/usage, plus
 * daily=false to leave out per-service daily series.
 */
export function GET(request: Request): Response {
  return handleQuery(request, ({ data, query, params }) => {
    const dashboard = buildDashboard(data.records, query, data.dateRange);
    const services =
      params.get("daily") === "false"
        ? dashboard.services.map(({ daily: _daily, ...rest }) => rest)
        : dashboard.services;
    return { meta: metaFor(data), ...dashboard, services };
  });
}
