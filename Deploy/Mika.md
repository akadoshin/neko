# Operating Mika in Neko

The official app connects to the shared service on first launch. People who install Neko do not need an OpenAI or Anthropic account. [Mika’s guide](../Mika.md) explains permissions and where to check the remaining allowance. The deployment steps here are for people who **run their own backend**.

The optional top-level `language` parameter of a Mika request accepts `en` or `es`. Omitting it uses Spanish and retains compatibility with existing clients. The validated value controls the response language and separates cached results. Public title names, theme identifiers and verbatim quotations remain unchanged. Both languages draw from the same account and service budgets.

## Screening and privacy

1. The [shared policy](../Resources/mika-policy.js) checks the current text before the app looks up references or converts a private request into a fixed intent. An explicit block ends the turn locally. Login tokens, links and contact fields are checked separately from topic rules.
2. Eligible Apple devices can classify an ambiguous request with [SystemLanguageModel.default](https://developer.apple.com/documentation/foundationmodels/systemlanguagemodel). The model receives the current text without history or profile fields. Only a fixed decision is accepted. The model cannot write the answer, modify the message or select a provider. A refusal, unsafe decision or clear topic mismatch stops submission. A private decision allows only a supported private introduction. Cold starts are limited to a 1.1-second inference wait. Low power, high thermal load, an occupied model, unavailability, unknown decisions and timeouts leave the deterministic checks in place.
3. The native bridge validates the request. The Worker independently validates all fields, including synopsis, metadata and evidence, before asking the global ledger for a reservation. The Worker does not trust client model decisions. A rejected payload can affect the edge burst limit and the aggregate `aiInvalid` count. It consumes no analysis allowance. Do not log prompts or add raw decision text to operational events.
4. Public requests reach a managed provider. Private requests transmit a fixed hint with blank text and empty evidence. The server builds a short prompt with a 160-token output ceiling for both the first attempt and failover. The app supplies the private results locally. Completed dialogue is never reused as another answer.

Keep the shared policy in the build context for both the Apple apps and Wrangler. The scope check applies only to inbound questions. Applying it to generated title fragments could discard valid titles and trigger unnecessary retries.

## Conversation

Use `POST /v1/mika` with `mode` set to `dialogue`. Each new turn requires a provider. The optional `provider` value is `mika`. Only the service chooses the model. Keep the existing authorization and profile scope headers.

| Input | Accepted value |
| --- | --- |
| `question` | A public question of 1–420 characters or the empty string for a private introduction |
| `hint` | An intent, `auto` or `discover`. A public question may override an inaccurate hint. |
| `evidence` | Up to four public title records with the same validation as `reason`. Each includes a title and genres array and may include a summary, year or score. |

For a private introduction send only the applicable hint, an empty question and an empty evidence array. This is required for `taste`, `saved` and `continue`. Other supported private hints are `recommend`, `focus`, `compare`, `similar`, `ratings`, `facts`, `help`, `chat` and `search`. Keep profile details and selection on the device. The model returns an introduction with the same intent, no titles and an empty query. Public requests also support `analysis`, `identify`, `clarify` and `trending` as intents.

Successful replies include the usual usage, model and allowance fields plus four fields checked by the service.

| Output | Use |
| --- | --- |
| `line` | Plain text, 1–600 characters in the requested language |
| `intent` | One of the 16 intents above |
| `titles` | Up to three public candidates of at most 100 characters each for identification, recommendations, similarity, search or trends. Resolve them against the catalog before offering actions. |
| `query` | Empty or a Spanish catalog lookup of at most 240 characters for facts, ratings, recommendations or search. Pass it only to read-only lookup tools. |

The app supplies verified numbers, cards and personal results. Dialogue events use the existing `aiReason` aggregate. The service keeps older request modes available for compatible clients and other analyses.

### Optional goal proposals

A client that can preview goals sends `X-Neko-Goal` with value `1` on a public dialogue turn. For a correction, it may append a slash and one previous action such as `1/watch`. This leaves the body compatible with earlier deployments. The app must check `agent === 1` before using the optional `goal` in the response. Private introductions always omit the header. Never send prior messages, user names, recipient IDs, personal preferences, current progress or a serialized plan.

The [closed proposal schema](goals.mjs) defines nine actions. Ordinary conversation and clue identification use the existing answer fields. Planning requests use the same provider call and quota reservation. For a proposal, `titles` and `query` are empty. The client resolves candidates and enforces constraints in the active profile. Prepare a preview locally and recheck permissions before committing a change.

### Questions during playback

The native app verifies a completed episode before forwarding its public synopsis. A scene question uses `mode` set to `episode`, `provider` set to `mika` and an optional public `question`. Never send the current episode, a subtitle file, video, screen capture or progress log. The model must supply a supporting quote from the synopsis. Both the service and app check it against that exact text and reject references to later chapters. This supports source checking but cannot establish every statement in the answer. If verification fails, the client withholds the answer. A deployment that predates scene questions can still handle ordinary recaps.

## Spending limits

The [production budget](api.jsonc) covers calls from all clients, including guests and tests against production. Calendar days and months start at midnight in Bogotá (UTC−5).

| Control | Production value |
| --- | --- |
| Monthly model budget | US$30.00 total |
| Daily model budget | US$1.25, subject to the remaining monthly balance |
| Safety margin | 15% on input and output rates, rounded up |
| Linked account | 40 analyses per day across all profiles and devices, up to 8 with the comparison model |
| Guest | 8 per day per installation, up to 2 with the comparison model |
| Source network | 40 guest analyses and 200 total per day, grouped by IPv4 address or IPv6 /64 prefix |
| Bursts | 6 submissions per identity and 30 requests per network per minute at each edge location |
| Concurrency | Up to 12 simultaneous reservations across the service and one per identity |

All limits apply together. The personal balance shows how many analyses remain for that identity. A large request may exceed the global balance even when the user has analyses left. Reinstalling the app can replace a guest's random identity. People can also create multiple accounts. Network limits and the shared budget check on every reservation account for both cases. People behind the same router share a network limit.

The [ledger](ledger.mjs) reserves the cost of each attempt in a SQLite transaction **before** calling the provider. It estimates input tokens from the byte size of the instructions, data and schema plus a protocol allowance. It then adds the task's maximum output. If the balance cannot cover the reservation, the service tries a cheaper route or declines the request. When the provider reports usage, the ledger replaces the reservation with the cost of the reported tokens, including the margin and ignoring promotional discounts. If usage cannot be measured, the ledger keeps the maximum reservation even after the turn expires. Expiration after 90 seconds frees execution capacity.

A temporary access or availability error may trigger **one** retry with the other provider. For dialogue and public scene questions, a completed response with confirmed usage and malformed output can also trigger this single retry within 5.5 seconds of starting the request. Explicit refusals stop immediately. A retry requires a separate spending reservation and the whole turn counts as one personal analysis. Failures after a reservation also count toward the allowance. Provider cooldowns last one minute for availability errors and ten minutes for access denials. Malformed output leaves the provider available. Requests rejected before a reservation and in-memory cache hits leave the personal allowance unchanged. Per-minute rate limits still apply.

The budget covers calls made through this service at the configured rates. It cannot guarantee a ceiling on the provider's invoice. Taxes, hosting, direct calls from other tools and other projects that use the same accounts are outside its scope. Use dedicated projects and keys for this deployment whenever possible. Review rates and invoices when models change. During the launch month, the ledger set aside an additional US$0.25 for the isolated tests on December 27, 2026. This one-time reservation does not measure their actual cost.

## Identifying an anime

For a public title search the provider chooses identification, clarification or refusal using a structured schema. An identification names one work, explains the fit and quotes a phrase from the current question. The service checks that the quote occurs in the question and that the answer names the proposal. A claim of catalog support requires a supplied title. A provider may also propose an independent title, even when the shortlist is nonempty. A clarification asks for a distinguishing detail without nominating a work. A refusal stops the request. The service never converts uncertainty into a title.

The public response has the same fields as other dialogue turns. Neither client receives the assessment fields. The service checks structure and textual support. The client makes the final catalog match, including edition checks. These checks cannot establish the truth of every generated sentence. See [Mika's identification flow](../Mika.md#identifying-a-title-from-memory).

## Model selection

The server controls the destination, models, instructions, length and schema. It ignores the client's legacy provider field for routing. The service rejects client-supplied URLs, keys, tools, system instructions and model choices. Responses pass structural and content checks before delivery.

| Task | First choice | Input and output in USD per million tokens |
| --- | --- | --- |
| Answer a direct question, match straightforward plot clues or explain a concept | Claude Haiku 5.5 | 0.10 and 0.50 |
| Generate editorial metadata or summarize an episode | GPT‑6 Luna | 0.10 and 0.50 |
| Interpret complex questions, compare narrative features or combine constraints | GPT‑5.4 mini | 0.75 and 4.50 |

The [router](costs.mjs) evaluates the validated question for interpretation, comparisons and constraints. The identification schema is independent of pricing. An approximate spelling, a follow-up marker, a client hint, message length or number of cards alone cannot select the more expensive model. Straightforward lookups use the lower-cost route. Interpretations and multi-part decisions retain the reasoning route when budget permits.

This follows [OpenAI’s cost guidance](https://developers.openai.com/api/docs/guides/cost-optimization) on reducing calls, input and output. Admission assumes full input price. [OpenAI prefix caching](https://developers.openai.com/api/docs/guides/prompt-caching) and [Anthropic prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching) depend on model, length and repeat traffic. Do not pad requests or share personalized answers across users to chase cache hits. [Cloudflare rate limits](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) are an edge abuse control. The shared transactional ledger enforces spending limits.

The service stops selecting mini at 80% of the daily budget, 85% of the monthly budget or the user's limit for complex analyses. Haiku and Luna can substitute for each other when a provider is unavailable. The maximum output ranges from 160 to 480 tokens depending on the task. Check [configured rates](costs.mjs), [OpenAI pricing](https://developers.openai.com/api/docs/pricing), [GPT‑5.4 mini](https://openai.com/index/introducing-gpt-5-4-mini-and-nano/) and [Anthropic pricing](https://platform.claude.com/docs/en/about-claude/pricing). Before switching models, update the client's response contract and test both platforms.

### Verification

Run from the repository root.

```sh
node --test Tests/{MikaPreflight,MikaRouting,MikaIdentification,IdentificationEvidence}.test.cjs Deploy/tests/{costs,dialogue,identification,mika-controls,ledger}.test.mjs
Tests/SecondOpinion.command
NEKO_PREFLIGHT_LIVE=1 Tests/Companion.command
python3 Tests/CloudUI/check.py
```

To check three real turns in the Mac app, run `python3 Tests/CloudUI/check.py --live clues --shots <new-directory>`. Use `--live holdout` for four separate public questions, including an ambiguous request. Both suites consume metered analyses against the published service. Each turn needs a fresh managed receipt from the native bridge. The tests compare the actual proposal, visible wording, provenance and rendered card against independently declared expectations. These prompts and expected aliases are test inputs only. A failed assertion, quota error or missing receipt is not a passing run. Review the screenshots for factual quality.

The local model check needs a compatible Mac with Apple Intelligence enabled. The routing corpus measures dispatch and validation without paid calls. `Tests/MikaLive.command --live` makes five metered requests to the published endpoint. A test of the published endpoint does not exercise undeployed Worker changes.

## Data and isolation

- The API exposes only `GET /v1/mika/usage` and `POST /v1/mika` for Mika. It requires an identity and rejects cookies, browser origins and query parameters. Accounts use their sync authorization, and the server checks that each account is still active. Guests have an installation ID. Both modes use a separate opaque `X-Neko-Scope` for each profile. Linked clients derive the 43-character scope from the account key and member identifier, independently of the library slot. Older linked clients without a scope use the original account cache. These identifiers stay out of provider requests.
- The app checks permissions and processes preferences and history on the device. The Worker and provider can read eligible questions and the public title details needed for the task. Filters reduce accidental disclosure of personal information but cannot detect all sensitive data. The encrypted library copy travels through a separate endpoint. OpenAI receives `store: false`. See [OpenAI’s data policy](https://developers.openai.com/api/docs/guides/your-data/) and [Anthropic’s retention policy](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data).
- Clients share the public catalog. The service isolates [Mika’s responses](mika.mjs) by identity and profile scope. The daily quota, burst limit and single in-flight reservation all use the identity alone. Changing profiles cannot reset them. HTTP caching is disabled. The server combines identical requests in flight. **Completed dialogue turns and scene questions are never cached.** Other tasks can reuse up to 24 results per scope in memory, with five minutes for `reason` and `identify` and thirty minutes for `editorial` and `episode`. Expired results immediately become ineligible for reuse. The next lookup or instance eviction removes them. A restart may clear the cache sooner.
- The usage database stores counters and excludes question and response text. HMAC-derived identity and network references rotate daily and expire the following day. Daily and monthly global statistics expire 32 and 92 days after their respective periods close. The ledger cleans up expired records in batches during reservations. Tracing and invocation logs are disabled.

## Self-hosting and verification

1. Configure your domain using the [deployment guide](../Backend.md). Keep existing migrations. For a new instance, remove `MIKA_TEST_DAY` and set budgets in cents. Invalid spending settings block paid access. The code enforces caps of 3,000 cents per month and 150 cents per day, even if the configuration specifies higher amounts.
2. Store [Workers secrets](https://developers.cloudflare.com/workers/configuration/secrets/) in the Cloudflare dashboard or through the interactive prompt. For `MIKA_PEPPER`, use a private random string of at least 32 bytes, independent of provider keys. Configure at least one provider. Never distribute these values in apps, Git or website files.
3. Set each secret separately from `Deploy`.

```sh
npx wrangler secret put MIKA_PEPPER -c api.jsonc
npx wrangler secret put MIKA_OPENAI -c api.jsonc
npx wrangler secret put MIKA_ANTHROPIC -c api.jsonc
```

4. Start the local server on port 8753 and run `npm run api:test`. The tests exercise the SQLite ledger, validation and HTTP endpoints without making paid requests. `npm run api:live` checks only the balance. The explicit command `npm run api:live -- --live` runs five real analyses using a temporary guest identity. It checks two profiles, a duplicate concurrent request, a title identification, a title analysis, a comparison and an episode. To check goal negotiation and evidence on a development server with real provider credentials, run `npm run api:live -- --live --goals` separately. This submits four public test cases. To verify the official deployment, set `NEKO_TEST_API=https://neko-api.akadoshingames.co`. The script accepts only this host or the development server.
5. To suspend spending, deploy the Worker configuration with `MIKA_ENABLED` set to `0`. This blocks new online analyses and keeps accounts and the catalog available. Replace compromised secrets and revoke them at the provider. Rotating the identity secret renews the identifiers used for daily quotas and caching while preserving global spending counters.

## Review usage

Open [Cloudflare Data Studio](https://developers.cloudflare.com/durable-objects/observability/data-studio/) for the `MikaBudget` object named `neko-global`. This query shows the service's conservative spending estimates. The model, daily and monthly views overlap. Do not add the three together.

```sql
SELECT bucket, requests, failures, input, output,
       micros / 1000000.0 AS usd_with_margin
FROM usage
WHERE bucket LIKE 'month:%' OR bucket LIKE 'day:%' OR bucket LIKE 'model:%'
ORDER BY bucket DESC
```

Global enforcement uses [synchronous SQLite transactions](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/). [Edge rate limits](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) are approximate and specific to each location. A single transactional ledger enforces spending limits.
