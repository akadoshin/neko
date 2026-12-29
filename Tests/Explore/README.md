# Explore tests in WebKit

On macOS with the Xcode tools installed and a network connection, run the test from the Neko directory with a new output directory.

```sh
python3 -B Tests/Explore/check.py ../explore-results --runtime ../explore-build --require-apple
```

With `--require-apple`, the bridge must receive a valid Apple Intelligence interpretation at both window sizes. Omit the flag if the model is unavailable on this Mac. The report distinguishes model status at launch from the outcome of each query. The test never calls a paid AI provider.

The test runs the native app with a test entry point, an offscreen window and the live catalog. Each run gets a new bundle identifier and deletes both synthetic profiles on exit. Leo has preferences, favorites, viewing history and titles on his list. Luna has different tastes and assistance disabled. The runner omits environment credentials and stops if it detects configured external providers.

The runner captures views at 1280 × 805 and 860 × 550. It combines Action and Fantasy, switches between matching all and any, uses Exclude for Romance and removes Comedy by tapping it again. It audits the years and episode counts of filtered rows, navigates the grid, returns from My List and checks that saved filter combinations stay separate across profiles. It also searches for Frieren, recovers from an empty search and asks Mika “Series de fantasía sin romance” with a year range already applied.

Another test combines the series format, the Magic theme, the partial studio name “Madho” and a minimum score of 7. It checks descending order, matches each visible score against the data rounded to two decimal places, verifies that the first score is visible on card focus and excludes shows already started.

The `--runtime` option reuses the Swift build if the sources, test executable and compiler match. Each run copies and signs the resources again. To compare the original 8.5 views, use a copy of that version.

```sh
python3 -B Tests/Explore/check.py ../explore-baseline --source ../Neko-8.5 --baseline --runtime ../explore-build
```

See `summary.json` for failures and `report.jsonl` for measurements and visible state. At each step, `elapsed_ms` covers the interaction and the wait until WebKit detects the change. It excludes the subsequent pause for animations and the screenshot. Live catalog result counts may change.

## Filter engine

Use Node.js to run the query suite against every record in the local index without opening the app.

```sh
node --test Tests/Explore.test.cjs
```

The suite compares the full set of editions returned by the engine against expected results for genres, exclusions, date ranges, episode counts, formats, seasons, scores and themes. It also covers unknown values, alternate names, saved filters and per-profile preferences. These combinations test filtering. The WebKit run separately tests real Apple Intelligence inference.
