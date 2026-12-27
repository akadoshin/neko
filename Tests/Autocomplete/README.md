# Search and autocomplete

On a Mac with the Xcode tools installed, open the Neko directory and run the test with a new results directory.

```sh
python3 -B Tests/Autocomplete/check.py ../search-results --runtime ../search-build
```

The test uses the runner in `Tests/Explore/Runner.swift` and the compiler in `Tests/Explore/check.py`. It builds a copy of the production app with a test entry point, a unique bundle identifier, an offscreen WebKit window and disposable profiles. It uses no paid AI services. Catalog queries need a network connection. The runner can reuse the native parts of the build when the Swift sources and build conditions match.

The test operates both search fields at 1280 × 805 and 860 × 550. It records the accessibility role and states, active option, visible bounds, query and route. It also counts calls to `Catalog.feed` and `Catalog.list` that contain text. Both methods still run real queries. The counter never stores their contents. The privacy check uses a reserved email domain and a catalog URL.

The suite covers titles, aliases, seasons, Japanese input composition, transposed letters and plot searches. It checks the suggestion against signals from the app's semantic indexes, repeats the search under another profile with AI turned off and verifies that a rapid query change prevents a stale result from taking over.

See `summary.json` for an overview and `report.jsonl` for details of each step. Timings include native processing, the WebKit round trip and the wait for the specified condition. They exclude the extra pause before the screenshot. Online results depend on network speed. The earlier version navigated to the results page after a pause, so its results page timing and the current local suggestion timing refer to different events.

To record a baseline without autocomplete, add `--source /path/to/Neko-8.6 --baseline`. The baseline measures the response to the same prefix and checks the transition to results.
