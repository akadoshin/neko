# Mika in Neko 10.13.7

Home selects titles from the compatible catalog using the signals each profile allows. When a provider ranking is missing, Home can show a selection labeled with scores from the local index. In search, changing the year or format invalidates data from another edition. For title searches, a secondary alias should never outrank a match in the primary index.

The service planner and the client limit external analysis to eligible queries under the profile's permissions. Private questions about lists, preferences or where to resume stay protected even when Apple Intelligence fails. Details from personal files are excluded from public references.

Mika uses the selected app language for new replies. The original question is retained in the conversation. Local searches resolve English and Spanish filters to the same catalog values. The local title index covers exact names and aliases, even when the network is unavailable. Titles, third-party summaries and past messages keep their original wording.

## Online analysis and privacy

Mika is ready from the first session. You can use it without registering or providing an API key. **Online analysis** is on by default for new profiles. To keep AI processing on the device, open **My profile → Mika and my privacy**, leave **Use AI in Mika** on and turn off **Online analysis**. Turn off **Use AI in Mika** as well if you prefer catalog mode. Catalog and video sources have their own access settings.

When the local model cannot suggest a candidate from your clues, Mika can ask the server for a title. The app checks the result against its index and your plot clues before showing a card. An explicit model refusal stops the request. Each reply has a label identifying the catalog, local AI or online analysis as its source.

### Data that leaves the device

The connection uses TLS. Neko's server can read the eligible question from the current turn and, depending on the task, the required public information about a title or episode. The selected provider can also read this content. The sync copy uses separate encryption. The app keeps personal credentials, previous chats, preferences, lists and playback history out of model requests. It personalizes recommendations on the device. Avoid including personal information in your question, even with privacy filters enabled.

The server automatically selects an OpenAI or Anthropic model based on the task, its complexity and provider availability. It validates the response structure and fields before returning the result. An access or availability issue may trigger a second attempt with the other provider. See the retention policies for [OpenAI](https://developers.openai.com/api/docs/guides/your-data) and [Anthropic](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data).

### Quotas and reuse

| Access | Daily online analyses |
| --- | --- |
| Guest | Up to 8 per installation |
| Linked account | Up to 40 across all profiles and devices |

With online analysis enabled, check your remaining allowance in **My profile → Mika and my privacy**. Select **Refresh Mika quota** to see the latest usage. The allowance resets at midnight in Colombia. The service also enforces rate limits and a shared spending budget. If you run out of analyses or lose connectivity, you can still use the catalog and available local features.

The server combines identical requests in flight and reuses validated responses only within the same profile. Household members share a daily allowance. Each profile keeps its own recommendations, conversation and response cache. To set up an empty profile without switching away from your own, choose [Account profiles → Create profile](Backend.md). Cache entries last up to five minutes for identification and question analysis, and up to thirty minutes for title analyses and episode summaries. A cache hit saves a model call. The shared catalog index runs separately. See [Operating Mika](Deploy/Mika.md).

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
2. **Planning.** `curator.js` separates preparation (`prepare`), resolution (`ask`) and presentation (`present`). `mika.js` constructs the request that `Companion.swift` processes on the Mac. The app records the model's decision separately from the engine that produces the answer. External analysis requires an available provider, consent and permitted public evidence.
3. **Tool selection.** `Director.swift` chooses a route based on the request, structured indicators and available references. My list actions require an explicit instruction. Settings buttons only open the relevant panel.
4. **Resolution.** Separate modules handle measurable questions, discovery, interpretation and actions. Each gathers its own evidence and preserves edition IDs. Incompatible years and formats are excluded. Reception data and progress have distinct controls.
5. **Presentation.** `NekoService` returns a view type. `scenes.js` and `guide.js` select the web interface's built-in components, and `studio.js` binds actions to the active profile. The app constructs interactive controls, links and images. The model cannot supply executable HTML.

## Identifying a title from memory

The system makes four separate decisions.

1. **Intent.** When a message could describe a scene or ask for recommendations, `StoryModel.goal` uses constrained Apple Intelligence output. It receives no preferences, saved titles or history. For a follow-up to an earlier memory, the app adds only the clue from that thread. An explicit format selection takes precedence over filters inferred for recommendations.
2. **Retrieval.** The app looks for candidates using titles and aliases, terms and themes, Spanish sentence vectors and multilingual vectors. When the proposed title and semantic search disagree, the model can translate the memory and generate alternative terms. It searches English words and tags through a document-frequency inverted index with length normalization. Plot data loads on demand. Both vector indexes are released with the semantic cache.
3. **Verification.** `story-match.js` combines ranks from each channel. Scoring parameters and memory limits are engineering choices. Historical member counts can affect existing candidates but cannot introduce a title on their own. Up to eight options preserve alternatives from different channels. If a comparison is needed, the model can return only a position or abstain. Checks cover editions, conflicting signals, format and sequels. Weak matches may trigger a clarifying question. The weights have no probabilistic interpretation.
4. **Answer.** The app revalidates the card against facts in Neko's index or the supplemental editions dataset, including year, type and cross-references. Playback searches accept only verified names. When the proposal and indexes agree, documented terms can support a question that helps you recognize the title. Checking terms reduces invented details but cannot verify every sentence. Explanations of concepts and settings draw on the glossary and readable configuration. The model cannot change settings through these answers.

For local inference components and datasets, see [sentence vectors](Tools/PlotVectors.md), [multilingual vectors](Tools/Multilingual.md), [vocabularies](Tools/StoryTerms.md) and [supplemental editions](Tools/StorySupplement.md). Licenses are in `Resources/NekoIndex.LICENSE` and `Resources/NekoMulti.LICENSE`. The supplement improves recognition and adds information for named titles. It leaves the original SQLite rankings unchanged and grants no additional playback rights.

When the model declines a request, the interface records the refusal and preserves the local data lookup. The app never forwards the declined text to another provider. Turning off AI skips generation and story vector search. Catalog mode retains operational messages and the options available in that state.

## Criteria by question type

| Goal | Evidence and checks | When data is missing |
| --- | --- | --- |
| Identify | `identify.js` weighs plot terms and themes, rejects contradictions and checks proposals against the reference index. | Ask for another clue or show different editions when justified. |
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

The index is a snapshot. Online ratings, available titles and model responses may change. The new test suite uses a profile with sports and romance preferences, a horror exclusion, three saved titles and two in progress. Regression tests also cover other profiles and AI turned off. Test history, detailed logs and screenshots never serve as training inputs.

Automated tests check structure, data and a set of semantic criteria. Assessing opinions, nuance and the absence of spoilers requires human review. These walkthroughs run without cloud credentials. They cannot certify availability of other providers or video playback.
