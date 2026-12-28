# Testing Mika

The current routing suite runs with `node --test Tests/MikaRouting.test.cjs`. It checks every question in the seven scenario sets at the transport boundary without billing or generating answers. `Tests/Library/run.sh` covers WebKit. For real, metered requests from a Mac use `Tests/MikaLive.command --live`. This exercises the production API with five public test cases and an ephemeral guest.

## Historical Apple Intelligence benchmarks

The older WebKit reports below describe earlier releases. Their Apple planner expectations do not apply to managed chat. The isolated legacy runner explicitly disables online analysis.

## Queries from screenshots

On a Mac with Apple Intelligence available, run the test from the project root with a new results directory.

```sh
python3 -B Tests/MikaScenarios/check.py --cases Tests/MikaScenarios/screenshots.json --directory ../mika-screenshots --runtime ../mika-runtime
```

The six turns cover two plot recollections, an episode count, a ranking for the Romance and Sports test profile, a search and a comparison with the work from the previous turn. The checks cover intent, view, cards and identifying data in windows 1280 and 860 pixels wide. Ratings and top-ranked titles depend on the sources queried. The comparison must retain its reference even when no series with comparable data ranks higher.

The report distinguishes the model that interpreted the question from the engine that retrieved the data. This suite uses Apple Intelligence and receives no external provider credentials.

## Story recognition in Neko 8.4

On a Mac with the local model available, run the following three benchmarks from the Neko root with new directories.

```sh
for corpus in core holdout additional
do
  python3 -B Tests/MikaScenarios/check.py --cases "Tests/MikaScenarios/stories/$corpus.json" --directory "../run-$corpus" --runtime ../runtime-84
done
```

The eight initial cases include both screenshot inputs. The [48 holdout cases](stories/holdout.md) and [16 additional queries](stories/additional.md) have separate criteria. The questions and initial conditions stayed fixed during corrections. All three benchmarks became regression tests after the first run. Results after changes measure these regressions and cannot provide an independent estimate for the general public.

Each question goes through the form. The app receives only the text, a turn ID and conversation and screenshot flags. The verifier checks expectations outside the app. It records edition, intent, format, year, cover or interface errors even if the model answered. A clarification counts as a failure when the expected result was identification of a specific work.

## Extended Neko 8.3 suite

To reproduce the 626 distinct cases and 171 regression turns, run this command from the source directory on a Mac with Apple Intelligence available in Spanish.

```sh
python3 -B Tests/MikaScenarios/campaign.py ../mika-83 --workers 4 --regression
```

Seven files in `sets/` contain the 626 cases covering 77 topics and 47 follow-ups. Text comparison normalizes whitespace, punctuation, accents and case. The same intent may appear with different works and conditions. The runner clears the test profile's chat through the interface between independent questions. Requests marked `follow` retain the previous conversation.

| Suite | Questions | Main checks |
| --- | ---: | --- |
| `measurements` | 171 | Edition, year, count, studio, duration, pace, filters and missing data |
| `discover` | 157 | Genres, exclusions, themes, sports, profile, resume, duration adjustments and follow-ups |
| `clues` | 124 | Title and year, excluding sequels and asking for more information |
| `reviews` | 54 | Scale, source, combined rating, differences, review samples and references |
| `titles` | 46 | Aliases, punctuation, international titles and literal matches |
| `help` | 44 | Paths to settings, status, access and absence of unsolicited changes |
| `dialogue` | 30 | Characters, definitions, formats and open-ended analysis without filler cards |

Each case supplies the WebKit process with text, a technical identifier, continuity instructions and screenshot flags. The Python verifier keeps the expected criteria. Logs and the build fingerprint go to the chosen destination, which must be a new directory outside the project. The optional `--runtime` parameter reuses a local build of the test environment. The runner signs again after a profile ID change and checks that every run used the same resources.

Each new question opens the view at widths of 1280 and 860 pixels. The checks cover the profile's response, attribution, panel bounds, labeled actions, decoded covers after scrolling, card order and list integrity. The runner saves screenshots of both windows for a sample of 36 cases. The `Tests/Scenes` matrix separately verifies 26 layouts across 12 panel widths, including buttons that open settings.

Apple Intelligence coverage distinguishes queries that received a decision from those the model declined to process. In the latter case, the test allows continuation only with a recorded query, a transparent message, an exact catalog result and no forwarding to another provider. The test simulates no external responses. Provider data, network availability and the system model may change. The runner logs network errors, which can cause a test to fail.

To isolate one suite and repeat its independent checks, use commands like these.

```sh
python3 -B Tests/MikaScenarios/check.py --directory ../datos-83 --cases Tests/MikaScenarios/sets/measurements.json
python3 -B Tests/MikaScenarios/independent.py ../datos-83/report.jsonl
python3 -B Tests/MikaScenarios/scores.py ../mika-83/reviews/report.jsonl
python3 -B Tests/MikaScenarios/editions.py ../mika-83/clues/report.jsonl
```

Open-ended language checks cover routing, relevant terms and the absence of unrelated profile responses. Read the explanations to assess narrative accuracy. Timings include concurrent work by processes and services.

## Regression runs

Run this command from the project root on an Apple Silicon Mac with Apple developer tools, Python 3.9 or later and a catalog connection. The `quick`, `visual`, `all`, `router`, `identify` and `recall` runs require Apple Intelligence in Spanish. The output path must be new and outside the source directory.

```sh
python3 Tests/MikaScenarios/check.py --directory ../mika-verificacion --suite all
```

The launcher copies the project to a temporary directory, replaces only the app entry point and assigns a temporary bundle identifier. It uses the production `./build.command` script and checks for the service bundled with the app. The test receives no API keys. Searches use the catalogs and some public metadata providers.

In the general run, the first profile has test preferences and progress tied to titles in the starter catalog. The runner creates the second profile through the interface. The app supplies selections, local AI responses, index data, network queries and rendering. The isolated window stays offscreen. No video opens.

- **quick** covers ten queries, including a follow-up by position, a comparison and a tone request. It saves no screenshots.
- **visual** adds movies, numeric references, an alias, similarity search, trends and a request with no matches.
- **all** covers 45 queries and checks privacy, cancellation, resume, profiles, exclusions, history, tastes, minimum and maximum time, managing My List through instructions and buttons, idempotent repetition, negation and use without AI.
- **scores** starts with an Action, Fantasy and Adventure profile with test progress in Frieren and ends with a new profile without preferences. It replays “Busca Sousou no Frieren” and “que series hay mejor calificadas que esa?”. It also tests second-season references, comparisons after reopening chat, series rated higher than Naruto, separate movie and series rankings, an ambiguous reference, an empty conversation and turning off “Valoraciones en internet” in Preferences.
- **facts** checks episode counts and comparisons, years, duration and follow-ups.
- **router** tests 18 messages with the Sports and Romance profile. It checks that Apple Intelligence runs before each request is resolved, including greetings, repeats and exact calculations.
- **identify** checks 22 turns covering identification by clues, follow-up questions and controls for search, similarity and profile.
- **recall** uses a separate conversation to test remembering a detail, combining fictional clues, asking about a character or specifying a year.

The `visual` and `all` runs save desktop and compact screenshots of My List, search, similar titles and trends. Where results are available, they check that the view type matches each query. Each run summary groups these views separately in `views` and `compactViews`.

### Model decision and final response

```sh
python3 Tests/MikaScenarios/check.py --directory ../mika-rutas --suite router
```

All suites check two stages of each turn.

1. When local AI is enabled for the profile and Apple Intelligence is available, the first step must produce a new decision. The run requires `routing.status=ok`, a session-unique inference ID, intent, model, reasoning level, duration and actual provider. The test environment contains no external keys. The record must show `used=apple`. A failed inference fails the test even if the catalog answered. If AI is off or unavailable, the expected status is `disabled` or `unavailable` with no model.
2. The `engine` field identifies what completed the response. An episode query may go through Apple Intelligence first and then be resolved by the catalog. The test compares text, cards and WebKit controls with the saved turn data. The summary separates first-step timings in `routing.latency_ms` from full response times in `engine`.

The `router` run disables learning and sends a greeting with AI still enabled. It restores learning and asks twice in succession about Naruto's episodes. Answers must retain the count and have different inference IDs. The test also checks daily pace, Frieren's studio, fantasy movies, a search with a follow-up, ratings, the list, history, genres, a recommendation and a question with no source for budget data.

The OVA versus TV question combines local classification with a reviewed glossary definition. Interpreting friendship in Frieren requires an Apple Intelligence response. Automated checks review length and relevant concepts. Interpretation quality and the truth of each claim require human review. The last turn disables only AI and verifies that the catalog can still report Naruto's 220 episodes without invoking the model. Private message and cancellation checks remain in `all`, outside the response count.

The six runs `all`, `scores`, `facts`, `router`, `identify` and `recall` total 171 turns. With the model available, the expectation is 167 new decisions and four queries with AI disabled. The process timeout allows 15 extra seconds per turn for the initial decision.

### When you only remember the plot

```sh
python3 -B Tests/MikaScenarios/check.py --directory ../mika-clues --suite identify
```

The first query replays “hay una serie de dos hermanos que son alquimistas, como se llama?”. Both the 2003 and 2009 adaptations of Fullmetal Alchemist must appear. The test asks for the second one's episode count and checks it against the order Mika chose. Later it specifies 2003 and requires only that adaptation.

The run includes movies, recollections without naming the work, typos, a question in English and a query too vague to identify a series. For the last of these, Mika must ask for another clue and wait to receive it before displaying results. The final checks confirm that a title search, a request for similar works and profile analysis retain their own views.

WebKit shows the cards and scrolls the list to check cover loading. Index entries must offer search and catalog entries must allow opening the title. The test saves 22 desktop screenshots and seven compact ones.

An independent check opens SQLite in read-only mode after closing the app. For 17 queries with sufficient clues, it uses MyAnimeList edition identifiers to retrieve the title, alternate names and year. It checks which edition leads each result and verifies the follow-up episode count. Expected answers remain in the Python verifier. The `identification` section of the summary reports correct matches, edition identifiers, cards displayed and decoded covers. Image availability depends on external sources.

### Identification confidence and limits

```sh
python3 -B Tests/MikaScenarios/check.py --directory ../mika-recuerdos --suite recall
```

This second conversation starts with a vague memory about some boys. The assistant must ask for a clue. After a mention of volleyball and two characters, the first card must be Haikyuu!!. Further questions concern objects, characters and years, along with two fictional descriptions. With insufficient clues, the test requires a clarification question and checks that the app avoids unsupported title suggestions.

The test compares two questions beginning with “¿Cómo se llama…?”. Asking about the series with the most episodes must trigger episode rankings and retrieve the count for Sazae-san. Asking about Naruto's protagonist must return a character answer. In the last two turns the test switches AI off through the interface, searches for the alchemist brothers and repeats the query requesting only the 2003 edition.

The run covers 12 turns, seven identifications with expected editions and five controls. It requires ten independent decisions and two turns with AI off. It produces twelve desktop and five compact screenshots. In the summary, `identification` records correct matches by edition and lists failures, including abstentions and context loss.

### Ratings

Use a separate directory to check scores against the online sources available at test time.

```sh
python3 Tests/MikaScenarios/check.py --directory ../mika-notas --suite scores
```

The 44 turns in `scores` include 35 rating queries and nine setup steps. All go through NekoService. Ratings come from real data. In addition to the initial decision for each turn, “¿Encaja conmigo según las reseñas?” asks Apple Intelligence to interpret the reviews when local AI is available.

- Enter “cual es la serie mejor calificada de los generos que me gusta?” in an empty chat. Check that the three chosen genres appear and each title matches at least one. Require examples of partial matches, verify descending public averages and look for the first title's name and score in the text.
- Ask “¿Y en películas?” and “¿Y según MyAnimeList?”. Both should retain the genres. The second query must retain the movie format and use only MyAnimeList for scores. After the movie list, ask again for the profile's highest-rated series. Repeat later after a conversation about a specific title. In both cases, expect a return to series without retaining a specific provider or comparing against an edition.
- Use “Nota de la primera” to check the same average and sources for the winner. A later question about what remains to watch must exclude the series with progress in temporary history.
- Finally, create a profile, skip onboarding and repeat the initial question. Mika must explain that preferences are missing without showing results from the earlier profile. Replying “Fantasía” restricts rankings to that genre without saving it as a favorite. The `profileGenres` summary records rankings, shared genre counts per card, top results and the empty-profile check. Each new query saves screenshots at 1280 and 860 pixels.
- For Frieren, compare the combined score with each channel's figures, determine which sources editions share, separate strictly higher scores from ties and click **Ver empates** if ties exist. After clicking **Cómo se calcula**, require exactly the same ratings, channels and title. Verify that the explanation mentions the mean and every included source. Check that asking which season fits the profile preserves both seasons' public ratings.
- Click **¿Encaja conmigo?** when viewing Frieren reviews. Check that Mika uses the same edition, rating and sources. It must mention at least one specific test-profile preference. If the local model is available, require the response to show text generated by Apple Intelligence. Otherwise, require a catalog interpretation. For each available MyAnimeList review sample, verify median, spread and theme mentions against listing data.
- Open every source breakdown in WebKit and check labels, available votes, inclusion in the mean, scale and rounding to hundredths. Require at least two included sources for the original query, season comparison and Frieren review query. Check the cover, button accessibility and absence of overflow. Close and reopen Mika and verify that scores and breakdowns persist.
- Request Frieren's individual MyAnimeList rating and follow up with “¿Y según AniList?”. Compare Naruto and Frieren by name and repeat the comparison using only MyAnimeList. Request IMDb for Naruto. If IMDb cannot identify the title, require Mika to mention the limitation and record the missing source. That query then appears in `reception.unavailable` and does not count as a retrieved figure.
- Ask for the profile's highest-rated fantasy series and check the genre, reasons for affinity and each public mean.
- Verify that “la primera” after the movie rankings points to the same movie. For a romance selection, the ambiguous request must prompt clarification. After clicking **La primera**, check the reference title. Then clear chat, verify that Mika invents no title and turn off external ratings in Preferences.

The `reception` section of `summary.json` counts appearances of sources, cards and panels. A single title can appear in several turns. The `illustrated` field records an image with a valid source and visible card space. The `decoded_at_check` count includes covers fully loaded when the breakdowns opened. If images are still loading, the test scrolls to them and checks decoding of all covers in `decoded_after_scroll`.

The `report.jsonl` file details each query with its visible response, titles, plan saved in the test profile, route, engine and presence of the server as a child process. The test compares persisted results against what WebKit displays. The timer runs from submission until the complete response is observed in the view, including polling overhead. It excludes final image downloads and the additional wait before the screenshot. The `summary.json` file aggregates results and timings. The `build.json` file contains SHA-256 hashes of the original sources, server executable and test entry point. Images match the actual window sizes of 1280 × 805 and 860 × 550.

The `quick`, `visual`, `all`, `router`, `identify` and `recall` runs require valid local inference, server use, answers consistent with the checks and no detected errors. Human review is still needed to evaluate relevance, such as whether a comedy fits the requested mood. Catalog coverage and model availability can change across runs.

### Series and movie facts

```sh
python3 Tests/MikaScenarios/check.py --directory ../mika-datos --suite facts
```

This run uses a test profile with Action, Fantasy and Adventure preferences. It covers 30 turns and starts with “cual es la serie que mas capitulos tiene?”. It requires a title and count, checks second place after reopening chat and expands the query to all origins. It distinguishes multi-story broadcasts from single episodes. It then compares Naruto and Frieren, confirms a proposed count and calculates days at a given pace. After confirming Naruto's 220 episodes, “¿Qué series tienen más episodios que esa?” must resolve the reference and show only series with more than 220 episodes. Asking how long a Frieren episode lasts followed by “¿Y para Naruto?” must yield 24 and 23 minutes respectively. The run also checks seasons, years, genres, movies and total viewing time. A question about budgets must state the limitation without filling the screen with recommendations.

Desktop and compact screenshots cover all seven data views.

- Rankings highlight the first card. Comparisons show Naruto and Frieren head to head and add Death Note in a three-title table. Tests verify order, proportional bars, the difference between comparable counts and the absence of a numerical difference between episodes and broadcasts.
- The pace control starts at 2 Naruto episodes a day. The test clicks to increase the pace to 3 and returns to 2. The duration must change from 110 to 74 days and back to 110. It also checks episode ranges for the first week, response text and continuity of the same exchange. The figures go to `facts.pace`.
- Naruto's total duration must include the calculation of 220 episodes at 23 minutes each. The premiere-year query shows the calendar. Asking for Frieren's studio should return a card with Madhouse and the year 2023, checked against the index record.

In addition to the initial decision, the indirect question about which series would take more hours requires local interpretation if the model is available. Figures come from the index. The test verifies the NekoService process on each turn. Index references must offer **Buscar en Neko** without library actions or playback links. Catalog cards keep their controls. When comparing a Sazae-san reference with the local Naruto listing, “Guarda la primera en mi lista” must leave the library unchanged. The test clicks **Buscar en Neko** on the Sazae-san card and verifies a search for that title.

The summary's `facts` field records coverage and counts reference and catalog cards. The `indexChecks` section compares the date, count of records matching the filter and first displayed values against independent queries of the build's SQLite database. The `metadataMatches` count covers cards whose title, year, running time, episodes, broadcast structure and status match the same index record. The result describes the local index at its snapshot date and makes no claim about a world record or playable episode count. The test checks image loading while scrolling and reviews horizontal clipping, buttons and visible units in WebKit.

## Comparing two versions

To compare complete runs of all seven suites, use `python3 -B Tests/MikaScenarios/compare.py ../first ../second`. The verifier pairs cases by test profile, normalized text and sequence of previous questions. It checks query ID integrity and distinguishes changes in model decisions, final tool, titles and order, figures, scores, wording and view type. The version comparison is descriptive. Live sources and the model can vary. Review flagged IDs alongside the checks for each response.
