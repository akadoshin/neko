# Mika in Neko 10.27.0

Home selects titles from the compatible catalog using the signals each profile allows. When a provider ranking is missing, Home can show a selection labeled with scores from the local index. In search, changing the year or format invalidates data from another edition. For title searches, a secondary alias should never outrank a match in the primary index.

Each eligible chat message goes to Neko’s managed service. OpenAI or Anthropic interprets the turn and supplies the conversational answer. Apple Intelligence can screen an ambiguous request on the device. It also assists with Home, onboarding and search. The device still selects the right tools, applies profile settings and verifies catalog facts.

Mika uses the selected app language for new replies. The original question is retained in the conversation. Local searches resolve English and Spanish filters to the same catalog values. The local title index covers exact names and aliases, even when the network is unavailable. Titles, third-party summaries and past messages keep their original wording.

## Mika by your side

On an empty chat, drag the star under the skyline to preview the end of a session in local time. Keyboard users can move in five-minute steps and press Enter to review the plan. The left edge keeps scheduling flexible. The preview never sends a message or starts playback. The selected duration takes priority over a recurring preference for this plan only. The full editor also accepts exact durations.

The navigation bar, title view and inline suggestions share a conversation. Minimize to keep a draft, reading position and pending request. Select the avatar to return. The notification only announces that a reply is ready. Ending a temporary chat clears its turns. Switching profiles, locking an account or revoking chat permissions invalidates pending work.

In **My profile → Mika and my privacy**, choose **Quiet** for help on request, **Balanced** for progress and plan prompts, or **Companion** for additional suggestions on title pages and while exploring. This preference belongs to the current profile on this device. Dismiss an inline suggestion to silence proactive prompts for the session. Opening a page or viewing a prompt never sends a chat request.

On Home, set the minutes available beside the suggestion and review the plan. If the selected episode would overrun a short solo session, choose a reminder instead. Only time spent playing counts. You can cancel or add five minutes. Reaching the limit offers a choice to pause or continue. The reminder ends with the episode or when you join a room.

The composer captures the selected public title or filtered results when you start typing. Remove the context before sending if your question is unrelated. Selected-title summaries use public metadata. Matching a title against personal tastes keeps profile data on the device. A shared-list plan uses the selected partner and shared choices. Invitations and list changes still require review.

## Viewing plans and tasks

Open Mika and choose **Plan tonight**. In an existing chat, use **Plan**. A title's expanded Mika analysis has a shortcut for that edition. A plan started from filtered Explore results can use the current results as a source. The Home hint returns to one draft at a time. **Plans and tasks** controls this feature for the current profile.

1. **Interpret a request.** Eligible online chat still requires a managed response. Public dialogue can negotiate a versioned goal proposal with the service. An older service can return an ordinary dialogue response. Private requests use a redacted hint. Local unit parsing and optional Apple Intelligence resolve private constraints. The model cannot supply a media address, choose a recipient or authorize a write.
2. **Compare candidates.** Apply exclusions, reservations, format and source locally. Rank a bounded shortlist using the existing taste engine. Before enabling Start, resolve the edition and actual episode pages. Measured progress takes precedence over catalog estimates. A missing duration, expired deadline or ambiguous checkpoint blocks the start. A time change leaves global autoplay alone.
3. **Review and play.** One preview shows the starting position, planned episodes and approximate finish. The player rechecks the remaining budget with measured durations. The next episode must be part of the active plan. The room host retains control. A joint plan uses shared choices, explicit public proposals and consented shared checkpoints. Choose a starting episode if there is no common checkpoint.
4. **Ask about a scene.** Select Mika in the player toolbar or press **⌘J** on Mac to pause and review the scene. Questions can use the verified synopsis of the previous completed episode. Unverifiable answers are withheld. The player never sends local subtitle files. A recap after a break is offered on Home only when there is a contiguous viewing record and online analysis is enabled.
5. **Delegate a task.** Collections open in the list editor. Shared additions and invitations require a recipient review. Travel drafts check the current network, duplicate jobs and download eligibility. Confirm the files in Downloads. An unresolved native confirmation stops the batch. The destination device must review a handoff before playback.
6. **Manage memory.** Use Adjust and save → My tasks to review, pause, edit or remove instructions. Weekly sessions, release or completion notices, private reservations and explicit taste preferences use catalog refreshes. Wi-Fi tasks stay on their originating device. Handoffs expire after two hours. No recurring paid model requests are scheduled by reminders.

The renderer uses Neko components and local metadata. Session drafts are short-lived, excluded from saved conversations and scoped to a profile. Shared actions use the existing social and room confirmation paths. The server must support the episode contract for scene questions. See [the managed service](Deploy/Mika.md) for deployment details.

## Online analysis and privacy

No registration or personal API key is required. New profiles enable **Chat and online analysis** by default. Select **Catalog only** in the chat notice or change **My profile → Mika and my privacy → Chat and online analysis** at any time. Existing opt-outs remain in force until you explicitly enable chat. The catalog remains available. To disable local AI features as well, turn off **Use AI in Mika**.

The chat shows the actual provider. Open its label for the model version and source details. Old conversations keep their original labels. When the service is unreachable, paused, out of quota or unable to validate a reply, the app offers recovery and preserves the typed draft. A failed turn stays out of history. Neko never falls back to Apple Intelligence for a chat reply.

### Before a message is sent

Neko checks for credentials, contact information, attempts to change Mika’s instructions, repeated noise and clearly unrelated requests. On supported devices a local Apple model can classify an ambiguous question. It receives only the current text. Clear anime clues, Neko help, short titles and recognized follow-ups usually skip that step.

If Neko stops a request, **Edit question** keeps the text ready to change. Blocked turns do not use your online allowance or enter chat history. If the local model is unavailable or too slow, the app and server still check the message. Filters can miss personal details or misunderstand a question. Leave secrets and identifying details out of chat.

For questions such as “What did I watch yesterday?”, Neko sends just a fixed action with no titles or dates. The result comes from the active profile’s saved progress. It reflects the last recorded activity per episode, so rewatching an episode can change which day it appears under.

### Data that leaves the device

Neko's server and selected provider can read the current public question and up to four relevant public listings over TLS. Credentials, earlier chats, saved lists and playback history stay out of model input. For private actions such as looking up your list, the provider receives only the kind of action. Neko reads your data and builds the result on the device. Sync uses separate encryption. Keep personal information out of questions.

The server automatically selects an OpenAI or Anthropic model based on the task, its complexity and provider availability. It validates the response structure and fields before returning the result. An access or availability issue may trigger a second attempt with the other provider. See the retention policies for [OpenAI](https://developers.openai.com/api/docs/guides/your-data) and [Anthropic](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data).

### Quotas and reuse

| Access | Daily online analyses |
| --- | --- |
| Guest | Up to 8 per installation |
| Linked account | Up to 40 across all profiles and devices |

With online analysis enabled, check your remaining allowance in **My profile → Mika and my privacy**. Select **Refresh Mika quota** to see the latest usage. The allowance resets at midnight in Colombia. The service also enforces rate limits and a shared spending budget. If you run out of analyses or lose connectivity, you can still use the catalog and available local features.

Identical simultaneous requests can share a single operation within a profile. Each new chat turn after completion requires fresh inference. Title analyses and episode summaries may be reused in the same profile for up to thirty minutes. Household members share the account allowance. Each profile has its own recommendations and conversation. See [Operating Mika](Deploy/Mika.md).

## Spoiler-free recaps

In **Saga guide**, the recap option appears once you finish at least the first episode of a series. The app finds the last continuous sequence of completed episodes and checks it again against the active profile when you request a recap. It can query Tenrai for a specific episode only when several sources in the index identify the edition unambiguously. The metadata lookup uses the MyAnimeList ID and episode number. It checks the canonical URL, number, air date and availability of a synopsis.

The model receives only the public synopsis for that episode. It has no access to your history, the series synopsis or later episodes. Each answer must include a supporting phrase present in the source. The app discards explicit references to future events and uses the supporting phrase for validation without displaying it. Interpretations may contain errors. When data is insufficient or network access is off, the app shows just the resume point.

## Getting started

You can return to an earlier setup step to review your genres and favorites. Icons and colors adapt to the profile. Suggested questions in each new conversation depend on the information available. Reply cards retain cover art and contextual controls.

In Preferences, General contains settings suggestions and interface motion controls. Catalog controls online ratings. Privacy manages history by content type.

## Ranking order

Home and What's new share a ranking view. It preserves the source order. `NekoHome.describe` adds the available metadata for each edition. Profile progress determines the playback action, and My list keeps its current state. Browsing thumbnails neither trains preferences nor triggers model calls.

## Home collections

The featured title and collection share one optional Apple Intelligence request. The Mac receives up to 16 eligible candidates and four public references. It selects the featured title, suggests a theme and ranks other candidates. `HomeModel` validates the result. It accepts exactly three distinct IDs that share the theme and differ from the featured title. If the headline fails the editorial checks, the app uses the theme name.

The client reserves the three titles before assembling the featured section and personalized rows. It checks the IDs against the candidate batch, verifies shared tags and excludes repeated franchises from the selection. Recent episodes and rankings have independent lists. If the model is unavailable or its proposal is invalid, **Based on your taste** combines tags from the first 48 eligible titles. Profiles without preference signals receive no picks attributed to Mika.

The hover card uses metadata already in the index and images from the original card. After the pointer stays over a card for 300 ms, the preview appears in WebKit's top layer. Scrolling, switching profiles or moving away dismisses it. Collection images load on demand. The rooftop background was created once for Neko and ships with the app.

## Search

Global search and Explore share the `autocomplete.js` interface and the title resolution logic in `typeahead.js`. The title index and local filter interpreter classify the query. A precise name uses text matching. For a phrase containing clues, the app calls the native `suggest` operation if the profile has AI enabled. Chat opens only on request.

For plot searches, `Knowledge.swift` combines similarity scores from the Spanish and multilingual indexes with synopsis terms and catalog themes. The app requires a name, year and format match before linking suggestions to cards you can open. It also rechecks filters. Scores determine ranking and carry no probability estimate. The order can vary with local index coverage and the metadata available for each edition.

Inference starts after 185 ms without changes. The app keeps one operation in flight and one pending, replacing the pending operation as you type. An in-memory cache holds up to twelve queries with results, keyed by normalized text and format. The app checks responses against the current field, view and request. Changing profiles also clears the suggestion cache.

Run `node --test Tests/Typeahead.test.cjs Tests/Autocomplete.test.cjs`, `Tests/SuggestVectors.command` and `Tests/Knowledge.command`. [Tests/Autocomplete](Tests/Autocomplete/README.md) describes the WebKit walkthrough.

## Explore

The `explorePlan` channel validates the origin, session and profile. It shares priority and cancellation controls with Home. `ExploreModel.swift` uses Foundation Models with a schema restricted to the fields the query supports. It receives the phrase alongside the available genres and themes. The Mac evaluates affinity separately. Typing or switching views invalidates earlier responses.

`explore.js` reconciles proposals with explicit conditions, keeps compatible filters and adjusts strict bounds. It tracks draft, applied and saved selections separately. When no model is available, it tells you that local rules are in use. Literal title searches can extend to online catalogs. Mika's conversation history excludes Explore queries.

The index has its own snapshot date. Its scores may differ from the current ratings on a title card. Approximate spelling matches produce suggestions only. The app never relaxes a condition automatically. When a search returns no results, the same engine computes alternative counts while preserving exclusions.

## Home

The app matches local records and live sources by path, format and year. The index contains 3,772 editions. It also uses cards from the initial selection that have distinct paths. The stratified pool for choosing favorites contains 574 titles. The app tracks missing updates from a provider separately from the availability of its adapter. It accepts late featured-title responses within the request deadline if the session is still active.

Home ranks the full eligible set before applying the chat response limit. The presentation layer groups title families using aliases from the original edition. Mixed selections reserve space for genres with fewer titles first. Where data allows, rows for a single genre include groups by format, runtime, year, score and affinity. The model works with a bounded selection. Carousels load cards near the viewport.

Requesting another selection defers previously shown families until the alternatives run out. Rotation lasts for the session and resets when you change profiles or adjust preferences. Tests include `node --test Tests/HomeCoverage.test.cjs Tests/Feed.test.cjs` and the [WebKit coverage walkthrough](Tests/Home/README.md).

Home uses `home.js` and `HomeModel.swift`. It shares edition identity and `taste.js` analysis with chat. It matches catalog and directory cards with available metadata. Explicit preferences, interests shared across works and rating evidence influence the order. Home avoids suggesting a sequel while a season in the same family remains unfinished. Family identification depends on catalog names and tags.

The initial selection remains usable while the app computes the next one. The `homePlan` bridge validates the session and profile. Apple Intelligence receives up to 16 candidates and four general references, including genres, themes, formats and titles. The model selects IDs under a dynamic schema. The client controls links and explanations. Profiles stay off external providers' servers. Revoking permission, changing profiles, using chat or starting video cancels the task. If you already interacted with the featured title, the app saves a late response in memory for your next visit.

The local selection stays in place when AI is off, the Mac is in Low Power Mode or the model fails to respond. Profiles without enough evidence get the general catalog and a shortcut to set their preferences.

## How a message becomes a reply

1. **Capture and privacy.** `studio.js` captures the message and saves the active profile's state. `taste.js` filters private text and extracts explicit conditions. Each conversation belongs to a profile. Changing profiles invalidates pending operations.
2. **Inference.** The client constructs one bounded `dialogue` request. The native bridge checks permission and content before sending. The service chooses a model under the shared spending cap. A cross-provider retry can recover certain service failures and malformed results. The service and native client independently check the response, and the UI reads the actual provider and version from the validated receipt.
3. **Tool selection.** `Director.swift` chooses a route based on the request, structured indicators and available references. My list actions require an explicit instruction. Settings buttons only open the relevant panel.
4. **Resolution.** Separate modules handle measurable questions, discovery, interpretation and actions. Each gathers its own evidence and preserves edition IDs. Incompatible years and formats are excluded. Reception data and progress have distinct controls.
5. **Presentation.** `NekoService` returns a view type. `scenes.js` and `guide.js` select built-in components, and `studio.js` binds actions to the active profile. The app constructs interactive controls, links and images. The model cannot supply executable HTML. The dialogue receipt records which provider participated. A separate `answerSource` field records whether the displayed prose came from the provider, a Neko tool, or both. A comparison can present several options without declaring a winner.

## Identifying a title from memory

1. **Remember the search on the device.** A follow-up can add a scene, an approximate name or an edition, even after a previous answer. The current search keeps the initial premise and at most three recent clues. Rejecting a suggestion removes that edition from subsequent matches. Changing topics or profiles breaks the chain. Switching from catalog-only mode to online access also starts a fresh search. The previous answer is never a source.
2. **Find public evidence before asking the model.** The app ranks public titles, aliases and distinctive synopsis terms by document frequency. A spelling fragment can refine a plot match. If a public title search has no lexical candidates, the Spanish and multilingual indexes can supply candidates with independent plot or topic support. Matching studios and shared titles can connect related adaptations. The app labels borrowed evidence separately and checks explicit years and formats.
3. **Consult a provider.** For an eligible online turn Mika sends the current public question and up to four public records. The records may describe alternate titles, synopsis terms and related adaptations. A continuation carries a short localized marker. Earlier chat text, selections from private lists and the model's past guesses stay out of the request. A search can proceed with zero candidates.
4. **Verify the answer.** In managed chat, the provider nominates the work or asks a question. Its proposed names must belong to a single eligible edition and its text must name that work. An independent proposal outside the shortlist also needs support from the catalog and plot index. On success, Neko displays the provider's wording with a verified card. A clarification keeps its wording without a card. A conflict or missing evidence produces an explicitly local notice without a substitute. A verified title does not establish the accuracy of every sentence or guarantee playback.

For local inference components and datasets, see [sentence vectors](Tools/PlotVectors.md), [multilingual vectors](Tools/Multilingual.md), [vocabularies](Tools/StoryTerms.md) and [supplemental editions](Tools/StorySupplement.md). Licenses are in `Resources/NekoIndex.LICENSE` and `Resources/NekoMulti.LICENSE`. The supplement improves recognition and adds information for named titles. It leaves the original SQLite rankings unchanged and grants no additional playback rights.

A refusal ends the operation without a second provider. Catalog mode still supports explicit tools, including title search, filters and saved lists.

## Criteria by question type

| Goal | Evidence and checks | When data is missing |
| --- | --- | --- |
| Identify | The provider proposes a work. `identify.js` checks the evidence, aliases, edition and rejected matches. | Preserve a clarification or show a verification notice. |
| Measure | `facts.js` separates the unit, range, year, scope and references. The SQLite index supplies the values. | State the limit and avoid made-up numbers. |
| Recommend | `taste.js` applies exclusions and required filters before ranking. Matches from the catalog and index compete with familiar works. | Explain conflicting constraints or the lack of results. |
| Compare ratings | `scoreboard.js` retains the target. `reception.js` matches editions and sources. `Consensus.swift` uses hundredths and avoids double-counting signals. | Identify the missing source. A score for an entire series never transfers automatically to one season. |
| Find a setting | `guide.js` chooses among Profiles, Preferences and My profile. The app reads the current state when showing the path. | Offer only known destinations. Users make changes in the panel. |
| Analyze | Synopses, genres, aliases and the title give context to the interpretation. The glossary covers formats and basic concepts. | Clarify ambiguous references. Open-ended analysis may contain errors and differences of interpretation. |

## Follow-ups and preferences

When you ask about a position after expanding a card, the app resolves the reference against the previous selection. To explain a plot, the engine looks for a synopsis on the card, in previously loaded copies and in recent catalog data. If none is available, it searches using only the selected card's title and waits up to 1.8 seconds. Before showing a sentence, the engine checks edition identity, format, year and possible private information. An ambiguous reference or missing synopsis should never turn into an affinity recommendation. Changing profiles invalidates the request.

Explanations distinguish genres chosen in the profile from interests suggested by activity. A question asking for a character's name permits names absent from the message. Only thematic analysis limits the answer to situations in the premise.

## Design choices and alternatives considered

- **Interpretation and calculation.** For quantitative questions, the model interprets the request and the index provides the figure. The verifier independently reads SQLite and recomputes the results, including the candidate set before sorting. Comparing text alone can miss a correct number attached to the wrong edition.
- **Search and personalization.** A literal search preserves the intent to find a specific edition. Recommendations allow affinity and variety. The clue index can find a work even when the model suggests a sequel. A refusal remains a refusal and never triggers a request to another provider.
- **Availability.** Index cards and catalog cards offer different actions. The app can identify a work before it verifies a playable edition. The player checks the video.
- **Caching.** Requests with the same key share an operation in flight. The temporary ranking cache respects existing limits and the no-store directive. After a network failure, the app reuses only a saved list in the same format and marks it as an earlier result. Ratings require a title match before linking. The rest of the profile stays on the Mac.
- **Testing.** Tests submit questions through the actual form. Only linked scenarios keep the conversation thread. Test oracles live outside production resources and run after the answer arrives. Testing at two sizes exposes issues caused by real data. An additional matrix exercises long text, extreme widths, different item counts and interactive controls.

## Verification limits

Run `node Tests/MikaPresence.cjs` and `node Tests/MikaConversation.cjs` with Playwright WebKit to check layout, modes, focus and background completion offline. `Tests/MikaLive.command --live-ui` opts into six metered requests using a temporary guest, the native knowledge index, real providers and WebKit. It checks both what crosses the model boundary and what appears in the chat. The local catalog used for navigation is a fixture. Set `NEKO_LIVE_MIKA=1` in the UI test runner to exercise one additional live conversation in `PhoneNavigationTests.testMikaComposer` on a fresh simulator.

Run `node --test Tests/MikaAgent.test.cjs Tests/MikaWatch.test.cjs Tests/MikaTasks.test.cjs` for local constraints, time budgets and task isolation. `Tests/MikaAgentUI.cjs` and `Tests/MikaTaskUI.cjs` use Playwright WebKit with offline catalog fixtures. They check navigation and layouts, independently of model quality. On a supported Mac, retain the output of `Tests/MikaApple.command` for `node Tests/MikaAppleComparison.cjs <log>`. The first test reports raw device-model misses. The second compares the same inputs with and without those model outputs.

The index is a snapshot. Online ratings, available titles and model responses may change. The new test suite uses a profile with sports and romance preferences, a horror exclusion, three saved titles and two in progress. Regression tests also cover other profiles and AI turned off. Test history, detailed logs and screenshots never serve as training inputs.

Run `node --test Tests/MikaRouting.test.cjs` for the transport boundary across the seven scenario sets. It deliberately interrupts transport and checks the request for each question. To check actual provider responses, run `Tests/MikaLive.command --live` on a development Mac. It uses one temporary guest, makes five metered requests through the production API and validates the responses with the shipping Swift and JavaScript code. These examples cannot establish accuracy for every question or guarantee availability.
