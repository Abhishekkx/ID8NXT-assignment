# Service Health: Morning Brief

The first page an operations lead opens each morning. It turns 30 days of usage data for eight services into three questions it can answer in seconds:

1. **Is anything getting worse, and since when?**
2. **Are users seeing more errors than last week?**
3. **Is spend under control?**

On the provided data it opens on one alert: **search** p95 latency rose 317% (264 ms → 1,102 ms) and its error rate rose 1.9pp (0.84% → 2.7%) over the last 7 days, getting worse since Oct 21. The other seven services are stable.

**Live demo:** _add the Vercel URL here after deploying (see [Deploy](#deploy-to-vercel))_

---

## Run it

Requires Node.js 20.9 or newer.

```bash
npm install && npm run dev
```

Then open http://localhost:3000.

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server with hot reload |
| `npm run preview` | Production build, then serve it, as it runs on Vercel |
| `npm test` | Run the test suite (106 tests, under a second) |
| `npm run check` | Typecheck, lint and test in one go (CI runs this plus a build) |
| `npm run validate-data -- <file>` | Check any dataset from the terminal (see below) |

### Use a different dataset

The app reads `data/service-usage.json` by default. Point it at any file with the same row shape:

```bash
# See what the cleaning step would do with it, and the trend check per service
npm run validate-data -- path/to/other.json

# Run the dashboard on it
DATA_FILE=path/to/other.json npm run dev
# PowerShell: $env:DATA_FILE="path/to/other.json"; npm run dev
```

`tests/fixtures/messy.json` is a deliberately broken sample that is useful to try: mixed date formats, numeric strings, duplicates, negatives, junk values, missing days and failover regions. A plain array of rows works, and so does an object that wraps the rows in `data`, `records`, `rows` or `items`.

---

## What's on the page

The page reads like a shift handover log: plain type, hairline rules instead of boxes, and one amber accent for the line being watched. Status is shown as a fixed-width mark plus a word (**■ Critical**, **▲ Watch**, **· Stable**), so it reads without colour as well.

Top to bottom, in the order someone reads it. **Everything that shows data can be clicked:**

| Section | Decision it supports | What clicking does |
| --- | --- | --- |
| **Needs attention** | Which service to look at first. One line per service that is getting worse, with the reason in plain words ("p95 latency up 317%"), when it started, and a sparkline. If nothing is wrong, it says so in one line. | Opens that service in the chart and day ledger |
| **Need attention** figure | How many services are getting worse (critical + watch) | Lists only those services in the table |
| **Error rate** figure | Error rate for the last 7 days vs the 7 before: the user-facing signal | Charts error rate and ranks services by it |
| **Spend** figure | Total spend for the selected days, its daily trend, and cost per 1k requests | Charts cost and ranks services by spend |
| **Chart** | Daily p95, error rate, requests or cost for one service. A dashed line shows the level in the previous window, an amber rule marks the day it started getting worse, and missing days show as × so a gap never looks like a drop. | Click a day to open it in the ledger. Click the region to filter to that region. |
| **Day ledger** (next to the chart) | Every day for that service, newest first. Days the cleaning step corrected carry a †, and a selected day lists exactly what was changed. | Click a day to mark it on the chart |
| **Services table** | Every service with status, totals, change vs the previous window and a p95 sparkline | Click a row to chart it, a region to filter by it, or a header to sort |
| **Data quality** | Every correction the cleaning step made, filterable by kind. Nothing is fixed silently. | Click an issue to open that service on that day |
| **How this page decides** | The exact thresholds, so anyone can check an alert | |

**Filters and state in the URL:** the service, days (with 7d / 14d / All presets), search, and the view state (`focus`, `metric`, `sort`, `view=attention`, `day`) are all stored in the URL. Any view can be bookmarked or shared. For example, `/?focus=search&day=2026-10-27` opens search on Oct 27. Invalid params are ignored one by one instead of breaking the page.

---

## Rough edges in the data and how each is handled

The cleaning step (`src/lib/data/clean.ts`) never guesses a value. A field it can't trust becomes `null` and is left out of the maths, and every change is recorded as an issue that the page and the API both show.

**Found in `service-usage.json`:**

| Row(s) | Problem | Handling |
| --- | --- | --- |
| payments-api, Oct 12 | Exact duplicate row | Second copy dropped |
| `Payments-API`, Oct 19 | Mis-cased name. Its values (588K requests, 46 ms p95, $147) are web-gateway's, and web-gateway is missing that day | **Moved to web-gateway.** Just lower-casing the name would have given payments-api two rows that day and a fake 6× traffic spike. The rule is general: a mis-spelled row that clashes with a canonical row is moved only if it matches exactly one service that's missing that day (every metric within ±50% of that service's median). Otherwise it's dropped and flagged. |
| search, Oct 9 | Negative cost (−130.28) | Excluded rather than sign-flipped. The absolute value looks plausible, but that's a guess. |
| media-resize Oct 5, auth-api Oct 15 | `p95_ms: null` | Left out of averages and shown as a gap. Never counted as 0 ms. |
| notifications, reports | Some costs are whole numbers | Accepted as numbers |
| All services | Traffic dips at weekends | Trend windows are 7 days, so each holds exactly one weekend |

**Also handled, for other datasets** (all covered by tests): input that isn't a list or is wrapped in an object; rows that aren't objects; ISO timestamps and `YYYY/MM/DD` dates; impossible dates such as Feb 30; blank or non-string service names; `snake_case`, spaced or mixed-case names; missing regions; numeric strings like `"1,200"` or `"$4.50"`; booleans, objects, `NaN` and `Infinity`; negative values; fractional counts; more errors than requests; rows with no usable metric; one service in several regions (kept apart, then combined per day); conflicting rows; days missing inside the range; missing files; malformed JSON; a byte-order mark at the start of the file.

---

## How "getting worse" is decided

`src/lib/analytics/trends.ts` compares the **last N days of the selected range with the N days before**, where N = 7 or half the range if that's shorter.

| Signal | Critical | Watch |
| --- | --- | --- |
| p95 latency (median of daily p95 in each window) | +50% **and** +50 ms | +20% **and** +20 ms |
| Error rate (errors ÷ requests in each window) | 2× **and** +0.5pp, or ≥ 5% | 1.5× **and** +0.2pp |
| Average daily spend | — | +30% |

Why it's built this way:

- **The median** of daily p95 means one bad day can't trigger an alert, but a sustained climb will.
- **Minimum absolute changes** stop a 6 → 12 ms change on a fast service from counting as "+100%".
- **Higher spend is only ever "watch"**: worth a look, but not an incident.
- **Not enough data:** if a window has data on fewer than half its days, the status is "Not enough data", not a guess.
- **"Getting worse since"** walks back from the last day while each day is still worse than the previous window's baseline.

All thresholds live in one `TREND_RULES` object, and the page's footer is generated from it, so the explanation can't drift from the code.

---

## API

All endpoints are `GET`. They accept the same filters and return JSON.

| Endpoint | Returns |
| --- | --- |
| `/api/usage` | Cleaned daily rows, plus metadata (source, date range, services, issue counts) |
| `/api/summary` | The dashboard model: headline numbers, per-service totals and trend checks, combined daily series. Add `daily=false` to leave out per-service series. |
| `/api/quality` | Cleaning report: row counts, issue counts by severity, and every issue |

**Query params:** `service` (repeatable or comma-separated; `all` means no filter), `from` and `to` (`YYYY-MM-DD`, clamped to the data range), and `q` (search text).

```bash
curl "localhost:3000/api/summary?service=search&daily=false"
curl "localhost:3000/api/usage?service=search,auth-api&from=2026-10-20"
curl "localhost:3000/api/quality"
```

- **Bad input** returns `400`, with every problem listed at once:
  ```json
  { "error": "invalid_query", "details": ["Unknown service \"billing\". Known services: …", "\"to\" must be a real date in YYYY-MM-DD form, got \"bad\"."] }
  ```
- **Unreadable data file:** endpoints return an empty result with the load error under issues. They don't crash.
- **Caching:** successful responses send `Cache-Control: public, s-maxage=300, stale-while-revalidate=86400`, so the CDN answers repeat requests. Errors send `no-store`.

---

## How it's built

**Stack:**

- **Next.js 16 (App Router) and React 19** for the API routes and the page, in one app.
- **TypeScript** in strict mode with `noUncheckedIndexedAccess`.
- **Plain CSS Modules** for styling, with IBM Plex Sans and IBM Plex Mono self-hosted through `next/font`.
- **Vitest** for tests.
- **Charts are hand-written SVG**, with no charting or UI library.

```
data/service-usage.json        raw dataset, never modified
src/
  lib/                         framework-free logic, unit tested
    data/       types.ts       domain types (UsageRecord, DataIssue)
                clean.ts       raw JSON → trusted records + issues
                load.ts        read from disk, cache by file mtime, DATA_FILE override
    analytics/  filters.ts     query parsing/validation shared by API and page
                aggregate.ts   per-day roll-up across regions, totals
                trends.ts      window comparison, alert rules, onset date
                dashboard.ts   buildDashboard(): one pure function behind API and page
    api/http.ts                route plumbing: validation → 400, caching headers, errors
    dates.ts, format.ts        UTC date maths; locale-fixed formatting
  app/
    page.tsx                   server component: loads data, prerendered at build
    api/{usage,summary,quality}/route.ts
  components/
    dashboard/                 page sections, DayLedger, useUrlQuery (all state ⇄ URL)
    ui/                        StatusMark (status glyph), Sparkline
scripts/validate-data.ts       CLI to inspect any dataset
tests/                         unit + API tests, fixtures/ with messy and broken data
```

**Data flow.** Load and clean once per server instance, cached until the file changes. `buildDashboard(records, query)` is a pure function. The API routes call it on the server, and the page calls the same function in the browser.

**Why it's fast:**

- **Static page.** The page is prerendered at build time with the cleaned dataset embedded; the whole HTML document is about 12 KB gzipped. Vercel serves it from the CDN as static HTML, with no function cold start before first paint.
- **Filtering in the browser.** Every filter change recomputes in the browser in well under a millisecond, with no network round trip. `useDeferredValue` keeps typing smooth if the data grows.
- **Fast API.** Each API call costs a `stat()` and a cache lookup. Responses are CDN-cacheable.
- **Small bundle.** No chart or UI library, so the JavaScript bundle is small.

**Scaling path.** Only `load.ts` knows where data comes from. Swapping the JSON file for a database or a metrics API only changes that module. For much larger datasets the page would call `/api/summary` instead of embedding the rows, and everything downstream stays the same.

---

## Testing

```bash
npm test
```

There are 106 tests across eight files, all on pure logic plus the route handlers:

| File | Covers |
| --- | --- |
| `clean.test.ts` | Every rough edge above, plus assertions on the provided file (240 rows kept, the duplicate dropped, the mislabelled row moved, nulls preserved) |
| `load.test.ts` | Default path, the `DATA_FILE` override, caching, wrapped JSON, a missing file, broken JSON, the messy fixture |
| `filters.test.ts` | Query validation, clamping, multi-service, search normalisation |
| `aggregate.test.ts` | Combining regions, gaps, zero requests, weighted p95, cost per 1k |
| `trends.test.ts` | Healthy, critical and watch levels; single-day spikes ignored; tiny absolute changes ignored; absolute error rates; spend; improvements; short ranges; sparse windows |
| `dashboard.test.ts` | End-to-end on the real data (search is the only critical service), filters, empty results, missing cost values |
| `api.test.ts` | Status codes, 400 details, cache headers, payload shape, unreadable data |
| `format.test.ts` | Display formatting, including missing values and signed zero |

**Checked by hand as well:**

- The production build in a browser at desktop and mobile widths.
- Every filter, the presets, search with spaces, and bad URL params.
- The messy and broken fixtures through `DATA_FILE`.
- Each API endpoint with `curl`.

Doing that turned up two bugs that are now fixed and covered by tests:

- With the messy data, the headline spend fell 90%, only because some cost values were missing.
- A dataset shorter than 7 days highlighted the 7d preset instead of All.

---

## Deploy to Vercel

1. Push this repo to GitHub (it's already set up as `origin`).
2. In Vercel, go to **Add New → Project**, import the repo, and keep the detected Next.js defaults (build `next build`, install `npm install`).
3. Click **Deploy**. Every push to `main` then redeploys, and every branch gets a preview URL.

No environment variables are needed. `DATA_FILE` is optional. The page reads the dataset at build time and the API reads it at request time, and `next.config.ts` ships `data/` with the serverless functions.

---

## One thing I'd change

**Compare against a stable baseline, not just the previous window of the current view.**

The trend check compares the last N days with the N days just before, inside whatever range is selected. On the full 30 days that works well. But if you narrow the view to the last 7 days, the "before" window is Oct 24–27, which is already degraded, so search shows only a "watch" (+23%) instead of "critical". The page is right about the change, but it understates the state.

I'd add a fixed baseline per service, for example the median of a trailing 28 days with flagged days excluded, that doesn't move with the filter. Each alert would then show two things: "worse than last week" and "worse than normal". With a stable baseline, the onset date and the thresholds would also stand up better to slow drifts that never jump much from one week to the next.

**Smaller follow-ups:**

- Read raw p95 histograms, if they exist, instead of request-weighting regional p95s. A percentile can't be exactly rebuilt from other percentiles.
- Add a short browser test (Playwright) for the filter-to-URL round trip.
- Mark days with excluded values directly on the chart, in addition to the data quality list.

## Where I stopped

Everything in the core and all the stretches are done:

- API and page.
- Decision numbers.
- Service filter.
- Date range filter and search.
- Automatic alerts for degrading services.
- Tests for the data handling.

What's left is the baseline change and the follow-ups above.
