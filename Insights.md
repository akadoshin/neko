# Neko Insights

## Open the private dashboard

Use **Tools/Insights.command** on a Mac signed in to the operator's Cloudflare account. The launcher reads both private snapshots, fetches public release counts from GitHub and opens a self-contained HTML report in your default browser. The Spanish interface has a time selector, a keyboard-friendly activity chart, playback metrics and a printable report. Run the launcher again to refresh. The exported HTML is a static copy. Keep it private, especially with small cohorts.

From a checkout with Node 22 or newer:

```sh
npm ci --prefix Deploy
(cd Deploy && node_modules/.bin/wrangler whoami)
node Tools/Insights/report.mjs
```

The command writes `dist/private/Neko.html` with owner-only permissions. Pass another HTML file path to choose its destination. Cloudflare access to the two configured KV namespaces is required for the complete report. The app snapshot expires after three hours, the operations snapshot after 35 minutes. Both must belong to the current Bogotá day. If one source is unavailable, the other remains visible with an explicit warning. If both are unavailable, the previous file stays intact. If GitHub is unavailable, download counts show as unavailable. The report contains no credentials and makes no network requests once open. It is never included in the landing page or app packages.

## App and distribution metrics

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

## Read the operations report

The dashboard separates three populations. Participating app installations send optional playback and activity counters. Online services keep anonymous totals for the requests they handle, regardless of the app analytics setting. The existing service ledgers supply budget and directory totals. These datasets have no common identifier. A visit to a public endpoint can be a bot, an operator check or a retry. Never use HTTP requests or account totals as a count of active viewers.

### Mika

- The budget comes from the same atomic ledger that decides whether to allow calls. The current month, previous month, today, the last 30 daily buckets and this month's model totals use Bogotá time. Figures are in USD. The chart starts with provider attempts. Switch to consumption or failures to see days with unusually high usage.
- Each provider attempt reserves money. A retry on another provider can increase this count twice for one question. Unverified usage retains its reservation. The estimate includes the existing safety margin, pending reservations and any test allowance that was reserved outside model buckets. Tokens are counted only when the provider reports usable numbers. Compare against provider billing before drawing financial conclusions.
- Validated requests, outcomes and cache reuse start when operational monitoring starts. Coalesced answers count as reused. Authentication and rate rejections before validation appear in API traffic. A successful response measures technical delivery. No quality judgement is inferred. Calls made on-device stay outside the server ledger.
- For quota issues, compare today's and this month's capacity, the per-account allowance, HTTP 429 responses and provider pauses. Monitoring never issues a paid model request. A configured provider can still reject the next real call.

### Health and performance

- Every ten minutes Cloudflare checks API health, the deployed catalog manifest, the two feed actors, the website, update metadata and the write-only statistics service. An early check can follow traffic. The report uses the latest result in each ten-minute interval of the last 24 hours. Missing intervals do not increase the denominator. This is a sample of responses, not a continuous uptime guarantee.
- The two public feeds retain their original timestamps. A valid response can carry an old bulletin. When either feed is delayed, inspect the [refresh workflow](https://github.com/akadoshin/neko/actions/workflows/bulletins.yml), dispatch it if needed and verify that the next check shows fresh data. The 405 result for statistics confirms that a read is refused. The application snapshot has a separate age check.
- The launcher also checks four public Neko endpoints from the operator's Mac. It issues fixed HTTPS HEAD requests to catalog, metadata and video-host homepages, including adult catalog domains. Each destination can see the operator's network address. No cookies, media identifiers, member credentials or referral URLs are attached. Redirects are disabled. Set `NEKO_INSIGHTS_SOURCES=0` to skip those external requests. Access limits and regional routing can change these results. Test actual playback with app metrics.
- HTTP duration measures time to the API response, including waiting for dependencies. It excludes the client's round trip, body transfer and WebSocket lifetime. Slow requests exceed two seconds or ten seconds for Mika. Cache percentages use explicit hits and misses. A limit (429), other client errors and server failures are separate. Scheduled probes stay out of normal service counters. Manual calls to the public routes can affect them.

### Community

- The directory projects only counts of social accounts, profiles, connections across accounts, pending friendship requests and pending direct invitations. Profiles in a single household are linked automatically and excluded from cross-account friendship totals. These totals can include inactive profiles and exclude accounts that never opened social features.
- Activity windows count transitions on the day they occurred. A group invitation counts once per recipient. The first accepted guest marks the room as paired. A reconnect does not create an extra invitation or paired room. Remote rooms, couch sessions, household announcements, direct invitations and relay connections measure different actions.
- An acceptance today can answer a request sent earlier. The dashboard avoids dividing unrelated cohorts. Expiration is recorded when the service processes a deadline. Early cancellation, blocking, account removal and deletion can remove outstanding invitations. These events are not interpreted as explicit rejection.
- Shared lists count additions and transitions to mutual interest. Device transfers count initiation, the second participant, approval, delivery of the sealed data and expiration. Delivery does not confirm that importing a profile succeeded.

## Operations deployment and checks

`Deploy/api.jsonc` defines a separate SQLite-backed Operations actor and private OPS_REPORTS namespace. The app telemetry namespace is never shared. The STATS_HEALTH service binding can test the stats Worker through its normal write-only interface. No public route fetches operational reports. Do not include exported dashboards in releases, logs, or public assets.

The API normalizes paths to a fixed service name. After a response, background work sends only numbers, a bounded event vocabulary and status categories to the actor. Daily rows expire after 30 calendar days. Probe rows cover the most recent 144 intervals. The latest KV copy expires after one day. The underlying social and billing services keep their original storage policies. Background delivery is best effort. A failed observation cannot reject the operation it measures.

Deploy the statistics Worker first. For a fork, provision a second private KV namespace for operations, update the service binding, fixed targets, workflow URL and repository settings, and inspect both Worker configurations. Confirm the account supports the additional durable object, cron and KV usage. Reassess request volume, write usage and aggregate query cost as the service grows.

For local integration, start both Workers together. The local tests use disposable accounts and no provider credentials. Scheduled checks contact the public health, website and update URLs but persist only locally.

```sh
cd Deploy
node_modules/.bin/wrangler dev --local -c api.jsonc -c stats.jsonc --test-scheduled --port 8840 --inspector-port 9440
# From a second terminal in Deploy
NEKO_TEST_API=http://127.0.0.1:8840 npm run api:test
curl -fsS http://127.0.0.1:8840/__scheduled
node_modules/.bin/wrangler kv key get operations-v1 --binding OPS_REPORTS --config api.jsonc --local --text
node --test ../Tools/Insights/*.test.mjs
```

## Operate the app telemetry service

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
