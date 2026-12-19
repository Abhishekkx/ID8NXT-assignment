import { countIssues, json } from "@/lib/api/http";
import { loadUsageData } from "@/lib/data/load";

/**
 * GET /api/quality
 * What the cleaning step found and changed in the raw data.
 */
export function GET(): Response {
  try {
    const data = loadUsageData();
    return json({
      source: data.source,
      stats: data.stats,
      counts: countIssues(data.issues),
      issues: data.issues,
    });
  } catch (err) {
    console.error("[api] unexpected error", err);
    return json({ error: "internal_error" }, 500);
  }
}
