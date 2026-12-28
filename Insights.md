# Neko Insights

## Open the private dashboard

Use **Tools/Insights.command** on a Mac signed in to the operator's Cloudflare account. The launcher reads the latest private snapshot, fetches public release counts from GitHub and opens a self-contained HTML report in your default browser. The Spanish interface has a time selector, a keyboard-friendly activity chart, playback metrics and a printable report. Run the launcher again to refresh. The exported HTML is a static copy. Keep it private, especially with small cohorts.

From a checkout with Node 22 or newer:

```sh
npm ci --prefix Deploy
(cd Deploy && node_modules/.bin/wrangler whoami)
node Tools/Insights/report.mjs
```

The command writes `dist/private/Neko.html` with owner-only permissions. Pass another HTML file path to choose its destination. Cloudflare access to the configured KV namespace is required. A report older than three hours or from a previous Bogotá day is rejected. The previous file stays intact. If GitHub is unavailable, download counts show as unavailable. The report contains no credentials and makes no network requests once open. It is never included in the landing page or app packages.

## What the numbers mean

| Metric | Definition |
| --- | --- |
| Web acquisition | Google Analytics measures consented website visits and clicks. The [website guide](Web-guide.md) lists the events. App analytics and web consent operate independently. |
| GitHub downloads | Cumulative download counts by **release date**. Mac DMGs, iPhone IPAs and Mac ZIPs are separate. Builds, checks and repeat downloads can increase those counts. Sparkle uses the ZIP. Neither clicks nor downloads establish an installation or a conversion rate. |
| First reports | First observed day for a participating installation. Includes people updating to the first version with analytics. A fresh install estimate uses the absence of prior Neko profile and preference markers on first launch. Resetting or restoring settings can affect the estimate. |
| Active devices | A reporting installation with at least 10 active foreground seconds in a day or a playback start. Counted once per window. Windows end today in Bogotá, including the partial current day. Previous windows do not overlap. A shared Mac may represent several people. One person on multiple devices can count several times. |
| Sessions and time | A first interaction or activity after 30 minutes of inactivity starts a session. Active time excludes background and idle time after 60 seconds unless media advances. Time played counts observed foreground playback time, excluding buffering, pauses and seeks. |
| Playback | Starts require advancing playback. A completion requires an ended event. Early exits count leaving or switching before 60 watched seconds without an end or a terminal error. Starts and endings can cross days. The startup mean uses measured starts only. A stall is at least a second of reported waiting after playback starts, excluding seeks and pauses. Coverage depends on player events. |
| Features | Searches and autocomplete selections, sent Mika prompts, starts of shared viewing, list additions and direct file download requests. A file request can still fail. Only counts are sent. |
| Retention | D1, D7 and D30 are exact-day activity after the first reported day. Each denominator includes cohorts whose target date falls in the last 30 **completed** days. Missing eligibility is shown separately from zero returns. |
| Inactivity | At risk means last active 7–29 days ago. Lapsed means 30–89 days ago. Reactivation requires activity in the last seven days after at least seven full inactive calendar days. These signals cannot prove deletion of an app. Opting out removes that installation from future metrics. |
| Platforms and releases | Over the last 30 days, all counters for an installation are assigned to its latest observed version to avoid duplicate counts across upgrades. |

The population is self-selected. There is no historical reconstruction of activity, conversion attribution or exact person count. Private, unauthenticated device telemetry can be incomplete or manipulated. Avoid using it for billing or decisions about individuals.

## Collection and deletion

- **Home** offers a nonblocking choice. **Preferences → Privacy → App analytics** changes it. One choice applies to all profiles using this local installation. Denying permission creates no analytics key. The device setting does not sync.
- After acceptance, native code generates an independent random capability and stores it outside profile data. The app sends cumulative day totals, app version, platform and installation type. The endpoint rejects unknown keys, labels, media identifiers and browser credentials. The Swift bridge checks the current app session and profile locally. The endpoint receives neither identifier. Network addresses are used at the edge for rate limiting and are excluded from the database. There is no analytics SDK or external AI call for this path.
- Daily snapshots are batched, with up to ten successful sends on the current day, one possible final correction and a seven-day offline window. The collector can lose recent seconds on abrupt termination. Replays use per-counter maxima. Bogotá is UTC−05 year-round.
- Turning sharing off or resetting the device stops collection immediately. A pending deletion is retried when the app is running online. Keep or reopen Neko until the deletion finishes. Uninstalling before a request is delivered can prevent deletion from reaching the service. There is no uninstall beacon.
- The SQLite ledger keeps up to 90 calendar days of daily rows. A one-way identifier persists across active days for deduplication, then expires with inactivity. The first-day date is discarded when it leaves the window. Deletion removes associated counters and retains a deletion marker for eight days to block late retries. The private aggregate refreshes hourly and can refresh earlier. KV holds only the latest summary with a one-day fallback expiry. Saved reports are independent point-in-time aggregates.

## Operate the service

`Deploy/stats.jsonc` defines an isolated Worker on the exact API path `/v1/usage`. It has a SQLite-backed Durable Object, two edge rate limiters, a private Workers KV namespace and an hourly cron. Only POST is accepted. No public reporting or administration route exists. The app, the public website and the main catalog Worker cannot read the namespace. Use a scoped Cloudflare login to generate reports.

For a fork, create your own KV namespace with `wrangler kv namespace create`, set its binding in the stats configuration, replace the hostname in the configuration and in `Sources/Usage.swift`, and select your own GitHub repository in `Tools/Insights/report.mjs`. Deploy the isolated service first. Watch the Workers and Durable Objects dashboards for request limits and SQLite rows read as adoption grows. The aggregate scans a bounded rolling window. Reassess incremental aggregation before high-volume use.

```sh
node --test Deploy/tests/usage.test.mjs Tests/UsageClient.test.cjs Tools/Insights/render.test.mjs
Tests/UsageNative/run.sh
cd Deploy
node_modules/.bin/wrangler dev --local --config stats.jsonc --test-scheduled
# In a second terminal from the project root
Tests/UsageNative/run.sh --local
# Deploy after tests
cd Deploy
node_modules/.bin/wrangler deploy --config stats.jsonc --dry-run
node_modules/.bin/wrangler deploy --config stats.jsonc
```

Simulators and test builds do not send production analytics. Verify a release by checking that GET returns 405, unknown fields return 400, and withdrawing an ephemeral test capability returns 204. A late packet for that capability must return 410. Use local storage for record tests to avoid contaminating production figures.
