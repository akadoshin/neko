# Neko Insights

## Open the private dashboard

Open [Neko Insights](https://neko-insights.akadoshingames.co/) on a phone, tablet or computer and select **Continuar con GitHub**. Authorize the private GitHub App on first use. Only the configured GitHub account can view reports, download CSV files or run commands. Neko profiles do not grant access. The optional [Mac shortcut](Tools/Panel.command) opens the same URL. [Tools/Insights.command](Tools/Insights.command) still produces a separate [offline report](#save-an-offline-report) using administrator credentials.

Sessions last four hours on each browser. Use **Cerrar sesión** on a shared device. Closing the tab leaves the session active. Signing out of Insights does not sign out of GitHub. Sign out of GitHub separately on shared devices. If access fails, check the active GitHub account and start a fresh login from the original site. Never forward a callback URL.

**Trust boundary.** The Worker exchanges the authorization code with GitHub and checks the numeric ID returned by the authenticated user endpoint on every login. Neither an email address nor a matching username authorizes access. A deployment without the required configuration denies access. Administrators with direct control of Cloudflare deployments, secret bindings or the underlying data must also be trusted. Restrict access to both the GitHub and Cloudflare accounts.

### How current are the numbers?

**En vivo** requests a new reading every 20 seconds while the tab is visible. Polling waits during dialogs and actions. Select **En vivo** to pause or resume. **Sin conexión** leaves the previous reading on screen. Check each section's timestamp before acting.

| Reading | What changes on refresh |
| --- | --- |
| API, Mika and Social | The panel reads the service ledgers directly. Events arrive in the background and may be incomplete. [Connected rooms](#community) are sampled at the time of the read. |
| Live sessions | Devices with separate consent report changes and refresh about every 40 seconds. The service drops a session after 90 seconds of silence. Playback requires advancing media. A room can be connected without reporting playback. |
| App | Only batches already delivered by participating devices count. The server reuses an aggregate for up to 15 seconds. Refreshing cannot make a device report sooner. |
| Services | The table shows the latest probe, including content age **at that probe**. Automatic checks run every ten minutes. External sources retain the last manual result. |
| Downloads | GitHub release totals normally refresh after 15 minutes. If a read fails, the previous count can remain on screen. Check **Último recuento** or request a new count with **Actualizar** or **Consultar GitHub**. |

### Run an action

| Control | Effect | Minimum interval |
| --- | --- | --- |
| **Actualizar** or **Consultar GitHub** | Read both services and refresh release counts. Feed publication and health checks run separately. | 20 s |
| **Comprobar servicios** | Run a new set of [health checks](#health-and-performance) and update the report. | 30 s |
| **Buscar datos nuevos**, **Renovar calendario y tendencias** or a feed row's refresh button | Repair the flagged feeds, both feeds or one selected feed, then verify the result. See [delayed feeds](#recover-delayed-feeds). | 20 s across all selections, plus provider cooldowns |
| **Probar fuentes externas** | Check the fixed list of external domains from the server, including adult catalog domains. No video plays. | 60 s |
| **Revisar invitaciones** | Count pending invitations and friendship requests. Restore the existing expiry alarm if needed. Valid invitations, relationships and playing sessions keep their original lifetimes. | 30 s |
| **Ajustar límites**, **Pausar IA** or **Reanudar IA** | Review and confirm [global changes to Mika](#mika). | 2 s |

The console runs one action at a time. Before repeating an interrupted action, check the latest values and **Historial**. It shows up to 60 action outcomes from the last 30 days. It omits automatic repairs, background count updates, reads and requests rejected before execution.

**Exportar CSV** downloads numeric aggregates for all included windows on a new read, regardless of the visible filters. Protect exported and printed copies, especially with small cohorts. The panel provides no access to individual histories, prompts or chat, and cannot remove users or terminate rooms.

### Incident reporting

An incident opens when a monitored check fails or returns outdated content. The next successful probe closes it, even in the same ten-minute interval. The dashboard shows up to 60 open or recently resolved incidents. Closed incidents expire after 24 hours. Detection and recovery times refer to probes. External source checks stay separate.

**Avisos** enables optional notifications for the current tab with the browser's permission. Notifications contain general labels. They do not include amounts, usernames or usage totals. The tab needs to stay open and running with live updates enabled. While hidden, the tab attempts to refresh about once per minute if alerts are on. Browsers can suspend background tabs. No messages are delivered when the browser is closed or the session expires.

The dashboard distinguishes a delayed monitor from an underlying service failure. The daily API error alert needs at least 20 requests, five server errors and a failure rate of at least 5%. Budget alerts distinguish 90% usage from exhaustion. A forecast requires at least five full days this month, uses the lower median of up to seven complete days capped at the current daily ceiling and omits marginal overruns. The forecast cannot authorize spending.

### Browser requests and operator trust

GitHub and AniList can restrict requests from the Worker network. The signed-in browser can query the public GitHub releases API for download totals, including automatically when totals are missing or old. Automatic browser attempts wait five minutes between retries. An explicit feed repair first requests the selected public AniList views from the browser. The Worker tries missing views independently, subject to its cooldown. These [fixed browser requests](Tools/Insights/public-sources.mjs) omit credentials and referrers, send no private counters and discard responses marked `no-store`. The destination sees the browser's network address and may refuse the request.

An authorized browser can submit release counts and projected feed data. The server checks fields and sizes, filters past showtimes and preserves newer publications. Browser bulletins must be at most two minutes old and no more than 15 seconds ahead of the server clock. These checks cannot establish the origin of data supplied by an operator. Secure the browser as a publishing tool. Keep provider keys, GitHub tokens and the publisher secret out of it.

### Save an offline report

**Tools/Insights.command** reads both private KV snapshots through Wrangler, fetches public GitHub release counts, runs [connectivity checks](#health-and-performance) from the Mac and opens a self-contained HTML file. Run it again to refresh. To generate the report without opening the browser or contacting external catalog and video domains, run the following after installing the dependencies above.

```sh
NEKO_INSIGHTS_SOURCES=0 node Tools/Insights/report.mjs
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

From version 10.19.0, live reporting needs its own opt-in in addition to daily analytics. The live signal contains only a temporary random session code, a sequence number, protocol identifiers and one state (active, playing or away). It uses a separate namespace and has no installation or account key. The backend expires per-session records after 90 seconds, including short replay guards. Two independent peaks per ten-minute interval remain for up to 24 hours. Unobserved intervals are gaps. Overload or an unavailable live ledger yields unavailable counts. The 4,096-entry bound includes replay guards.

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

**Ajustar límites** changes the effective online limits for all of Neko. The [deployment configuration](Deploy/api.jsonc) allows up to US$30 monthly, US$1.25 daily, 40 daily queries per linked account and 8 per guest. A household shares its account allowance. Other [service limits](Deploy/Mika.md) still apply. **Restablecer máximos** fills in these ceilings. Choose **Revisar cambios** and **Aplicar cambios** to save. If another session changed the policy, reload and review again. Saving limits never resets spend or credits back prior use.

**Pausar IA** stops new online queries for 15 minutes, one hour or four hours. **Reanudar IA** ends a pause early. A zero budget disables all online queries until changed. A zero allowance disables only its group. Both pauses and zero limits also block cached online replies. Already running provider calls may finish, and local processing continues.

### Health and performance

- Every ten minutes Cloudflare checks API health, the deployed catalog manifest, the two feed actors, the website, iPhone update metadata and the write-only statistics service. Traffic can trigger an earlier check after two minutes. The 405 result for statistics confirms that the public endpoint refuses reads. The application snapshot has a separate age check.
- **Pruebas correctas · 24 h** counts the latest result in each ten-minute interval with a sample. Missing intervals stay outside the denominator. An HTTP 200 with delayed content shows **Datos antiguos** and counts as a failed check. The CSV separates valid responses (`passed`) from successful checks with current content (`healthy`). A single successful check means one observed response. It cannot establish continuous uptime.
- The live console tests external sources only on request from the server. The offline launcher tests four public Neko endpoints from the Mac and, by default, sends HTTPS HEAD requests to the same fixed catalog, metadata and video-host domains, including adult catalog domains. Each target sees the requesting network address. Tests send no cookies, media identifiers, member credentials or referral URLs and follow no redirects. Set `NEKO_INSIGHTS_SOURCES=0` for the offline launcher to skip external sources. Access limits, challenges and regional routing can change the results. Use app playback metrics to investigate actual streams.
- HTTP duration measures time to the API response, including waiting for dependencies. It excludes the client's round trip, body transfer and WebSocket lifetime. Slow requests exceed two seconds or ten seconds for Mika. Cache percentages use explicit hits and misses. A limit (429), other client errors and server failures are separate. Scheduled probes stay out of normal service counters. Manual calls to the public routes can affect them.

### Recover delayed feeds

1. Check the latest publication age in **Servicios**. A delay of two hours or more means the last successful update is old even if the API answered quickly. The primary [GitHub workflow](https://github.com/akadoshin/neko/actions/workflows/bulletins.yml) runs at minutes 13 and 43 each hour. A scheduled run may start late.
2. Every ten minutes the API independently checks both publications. For a missing, unusable or delayed feed, it requests the fixed AniList view, validates it and publishes only eligible data. **Buscar datos nuevos** targets just the affected feeds. A usable publication less than a minute old stays in place. Concurrent Worker fetches share a request and a newer publication takes precedence.
3. If a repair fails, read the reason and retry time. The service keeps the last valid data and original timestamp. Direct Worker queries wait at least one minute per feed, ten minutes for a storage restriction and one hour for an access denial. Numeric provider retry delays can extend the wait up to one hour. The next eligible cron run can retry automatically. A successful [browser-assisted](#browser-requests-and-operator-trust) or workflow publication clears the wait.
4. If the provider blocks requests from the Worker or the delay persists, check the workflow logs, use **Run workflow** on the default branch and then **Comprobar servicios**. The panel verifies the feed objects directly. Public edge copies may lag by up to 60 seconds for fresh data or ten seconds for delayed data. Elapsed showtimes drop out. When no valid items remain or data reaches 24 hours, the public route returns HTTP 503 with a retry interval.

### Community

- **Ver juntos · última lectura** counts managed group and couch rooms with at least two profiles reporting within the previous eight seconds. It includes connected companions, even on a single screen. These counts exclude the separate two-person relay. They measure contact with the server, so a paused room can count and a room between polls can be missed. Saved checkpoints alone cannot prove presence after hibernation. If more than 128 unexpired rooms would need scanning or the read fails, a dash indicates unavailable data.
- Room invitations count outstanding offers to unjoined, unmuted participants while invitations are open, for up to ten minutes. Direct invitations have a separate count.
- The directory projects only counts of social accounts, profiles, connections across accounts, pending friendship requests and pending direct invitations. Profiles in a single household are linked automatically and excluded from cross-account friendship totals. These totals can include inactive profiles and exclude accounts that never opened social features.
- Activity windows count transitions on the day they occurred. A group invitation counts once per recipient. The first accepted guest marks the room as paired. A reconnect does not create an extra invitation or paired room. Remote rooms, couch sessions, household announcements, direct invitations and relay connections measure different actions.
- An acceptance today can answer a request sent earlier. The dashboard avoids dividing unrelated cohorts. Expiration is recorded when the service processes a deadline. Early cancellation, blocking, account removal and deletion can remove outstanding invitations. These events are not interpreted as explicit rejection.
- Shared lists count additions and transitions to mutual interest. Device transfers count initiation, the second participant, approval, delivery of the sealed data and expiration. Delivery does not confirm that importing a profile succeeded.

## Operations deployment and checks

The [statistics Worker](Deploy/stats.jsonc) stores private telemetry summaries in `REPORTS`. The [API Worker](Deploy/api.jsonc) has a separate SQLite-backed Operations actor and private `OPS_REPORTS` namespace. Its `STATS_HEALTH` binding checks the write-only interface. The [console Worker](Deploy/console.jsonc) reads aggregates via the named service bindings `InsightsStats` and `InsightsAPI`. Only the latter exposes operational controls. The console has its own SQLite-backed session and action store and no external login grant store. Keep exported dashboards out of releases, logs and public assets.

The public sign-in page uses the [GitHub App authorization flow](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app). A ten-minute, host-only, HTTP-only, Secure, SameSite=Lax cookie binds a PKCE verifier to one browser. A single-use state proof is consumed before the server exchanges the code. Only the Worker handles the GitHub access token. It requests token revocation after checking identity and stores no provider tokens. The operator session uses an independent random, host-only, HTTP-only, Secure, SameSite=Strict cookie. The server stores a hash for the authorized owner. Legacy ticket endpoints and sessions are disabled. A change of owner invalidates existing sessions. Writes require a matching origin, JSON, the console header and a recognized command shape. The edge allows 12 authentication requests and 100 cookie-bearing requests per minute per IP per location. These limits supplement the [action intervals](#run-an-action). Keep request logging disabled on OAuth callbacks.

The API normalizes paths to a fixed service name. After a response, background work sends only numbers, a bounded event vocabulary and status categories to the actor. Daily rows expire after 30 calendar days. Probe rows cover the most recent 144 intervals. The latest KV copy expires after one day. The underlying social and billing services keep their original storage policies. Background delivery is best effort. A failed observation cannot reject the operation it measures.

### Configure a fork

1. Create distinct private KV namespaces for `REPORTS` and `OPS_REPORTS`. Replace their IDs, Worker names, domains, bindings and rate limit namespaces in the three configurations. Set the console's `SITE` to your exact HTTPS origin without a trailing slash. Keep preview URLs and workers.dev disabled.
2. Register your own [private GitHub App](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app) with your `SITE` as its homepage. Use only `https://YOUR-HOST/auth/github/callback` as the callback, disable webhooks, and request no additional repository, organization or account permissions. No repository installation is needed. Store the client ID, client secret and your numeric authenticated account ID as [Cloudflare Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/). From `Deploy`, use the interactive prompts below. For a new Worker, create the deployment first. It remains unavailable until all three secrets exist. Never put these values in version control, public assets, terminal arguments or CI logs.

   ```sh
   gh api user --jq '[.login, .id]'
   node_modules/.bin/wrangler secret put GH_OWNER_ID --config console.jsonc
   node_modules/.bin/wrangler secret put GH_CLIENT_ID --config console.jsonc
   node_modules/.bin/wrangler secret put GH_CLIENT_SECRET --config console.jsonc
   ```

3. Update the fixed targets in [ops-probes.mjs](Deploy/ops-probes.mjs), the GitHub release repository in [data.mjs](Tools/Insights/data.mjs) and the workflow link in [ops-view.mjs](Tools/Insights/ops-view.mjs). Review the [source list](Tools/Insights/operations.mjs). Complete [backend setup](Backend.md#self-hosting), including the feed publisher, and the [telemetry configuration](#operate-the-app-telemetry-service).
4. Keep migrations in order. Deploy statistics first, then API, then console so that named entrypoints exist before binding them. Monitor KV writes, Durable Object reads, cron use and the additional cost of repeated live queries.

### Check the deployment

For local integration, start API and statistics together after installing dependencies and the [catalog build prerequisites](Backend.md#run-and-operate-the-service). The tests use disposable accounts and no provider credentials. Scheduled checks can contact the public health, website, update and AniList endpoints but persist only locally.

```sh
cd Deploy
npm run api:build
node_modules/.bin/wrangler dev --local -c api.jsonc -c stats.jsonc --test-scheduled --port 8840 --inspector-port 9440
# From a second terminal in Deploy
NEKO_TEST_API=http://127.0.0.1:8840 npm run api:test
curl -fsS http://127.0.0.1:8840/__scheduled
node_modules/.bin/wrangler kv key get operations-v1 --binding OPS_REPORTS --config api.jsonc --local --text
node --test ../Tools/Insights/*.test.mjs
node_modules/.bin/wrangler deploy --config console.jsonc --dry-run
```

The console build generates `dist/operator/resources.json` from the dashboard code. After testing and deploying both dependencies, run `node_modules/.bin/wrangler deploy --config console.jsonc` from `Deploy`. In a signed-out browser, verify that the root only shows sign-in and `/partial` and `/export.csv` return HTTP 401. Sign in at the console origin with the configured account, check both data sources, verify **Historial** and sign out. Verify that a fresh request for the export again returns 401. Exercise policy changes on a separate test deployment.

## Operate the app telemetry service

`Deploy/stats.jsonc` defines an isolated Worker on the exact API path `/v1/usage`. It has separate SQLite-backed Durable Objects for daily activity and temporary presence, two edge rate limiters, a private Workers KV namespace and an hourly cron. Only POST is accepted. No public reporting or administration route exists. The app, the public website and the main catalog Worker cannot read the namespace. Use a scoped Cloudflare login to generate reports.

For a fork, create your own KV namespace with `wrangler kv namespace create`, set its binding in the stats configuration and replace the hostname in the configuration and in `Sources/Usage.swift`. Deploy the isolated service first. Watch the Workers and Durable Objects dashboards for request limits and SQLite rows read as adoption grows. The aggregate scans a bounded rolling window. Reassess incremental aggregation before high-volume use.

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
