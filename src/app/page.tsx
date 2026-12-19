import { Dashboard, type DashboardData } from "@/components/dashboard/Dashboard";
import { loadUsageData } from "@/lib/data/load";

/**
 * The page is prerendered at build time with the cleaned dataset embedded,
 * so it's served as static HTML from the CDN with no function cold start.
 * Filtering then runs in the browser. The same data is available over
 * /api/usage, /api/summary and /api/quality.
 */
export default function Page() {
  const { records, services, dateRange, issues, stats, source } = loadUsageData();
  const data: DashboardData = { records, services, dateRange, issues, stats, source };
  return <Dashboard data={data} />;
}
