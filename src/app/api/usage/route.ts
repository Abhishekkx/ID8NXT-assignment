import { filterRecords } from "@/lib/analytics/filters";
import { handleQuery, metaFor } from "@/lib/api/http";

/**
 * GET /api/usage
 * Cleaned daily records.
 * Query: service (repeatable or comma-separated), from, to (YYYY-MM-DD), q (search).
 */
export function GET(request: Request): Response {
  return handleQuery(request, ({ data, query }) => {
    const records = filterRecords(data.records, query);
    return { meta: { ...metaFor(data), query, count: records.length }, records };
  });
}
