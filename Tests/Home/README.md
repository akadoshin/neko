# Verifying the personalized Home screen

On a Mac with the Xcode tools installed and network access, run the following command from the Neko directory to save measurements and screenshots in a new directory outside the source tree.

```sh
python3 -B Tests/Home/check.py ../home-results --runtime ../home-build
```

If Apple Intelligence is available, add `--require-apple` to require it for every profile with valid signals and assistance enabled.

To compare the same selection against a copy of 8.4, add `--source /path/to/source/8.4 --baseline`. Use `--profiles fantasia romance cine` to narrow the run. The optional `--runtime` argument keeps Swift executables for matching source and compiler versions. The runner always copies and signs the app resources again.

The test uses WebKit, the native bridge and the live catalog. It creates a temporary bundle with a new identifier and eight synthetic profiles, then switches between them through the panel. It uses the same ephemeral WebKit storage as the app and removes the temporary preferences domain on exit. The launch environment excludes credentials and the test stops if it detects connected external AI providers. The profiles turn off rotation to keep screenshots stable and disable online ratings to isolate changes in taste.

The test compares explicit preferences, interests inferred from favorites and viewing progress, paused learning, disabled local assistance and an empty profile. It records dimensions, the first mounted cards in each row, the engine name reported by the view and screenshots at 1280 × 805 and 860 × 550. For three profiles it also switches genres, restores the selection, rates the featured title, undoes that rating in My Tastes, exercises the featured controls and navigates cards by keyboard. The test checks the interface without starting playback.

The observations go to `report.jsonl` and the results summary to `summary.json`. The `first_ms` timer starts at launch or a profile switch and ends when the featured title appears. The `settled_ms` timer includes a minimum wait of 650 ms after the first view and, if a request is pending, the time until it clears. Neither figure measures inference latency in isolation. Apple Intelligence availability depends on the device and its power conditions. Check `engine` to see which views included a model decision.

The test distinguishes the central artwork from the monochrome side strip. It looks for either a widescreen scene or an uncropped portrait cover using the fallback class and `object-fit: contain`. The `art` field counts each case. Missing central images and other presentation modes count as errors. The counts reflect what appeared at screenshot time. The availability of widescreen artwork can depend on the catalog and the network.

## Genre coverage

Run an additional test to measure the breadth of each selection. The first three profiles cover all 14 genres. The fourth picks eight, dismisses a series and avoids Horror. These four profiles turn off the generative model to separate catalog coverage from the choice of featured title. The main test checks actual Apple Intelligence participation.

```sh
python3 -B Tests/Home/check.py ../coverage --runtime ../home-build --coverage
python3 -B Tests/Home/check.py ../baseline --runtime ../home-build --coverage --source /path/to/8.7 --baseline
```

During the run, `coverage.js` observes the input to `NekoHome.prepare` and the original output of `NekoHome.compose`. It returns the output unchanged and restores the object on exit. It checks the featured title, order and size of each row against the WebKit view, including positions where cards have yet to mount. This avoids downloading every image. The total includes the rotating featured titles, the three collection entries when present and personalized rows. It excludes general sections, viewing progress and regional promotions. Each work counts once per view even if it belongs to several genres. Series counts include ONAs in line with the app's classification.

The test requires every selected genre to appear, each themed selection to match its label, exclusions to remain active and works to appear without duplication. For these profiles with sufficient catalog coverage, a regression check requires at least two rows, 20 titles and 10 series per view. These thresholds apply only to the test. The `--baseline` option measures a previous version without requiring the features added in 8.8.

For each profile, the test navigates a row using End and Home, opens the genre list in Explore and rechecks the selection and vertical position at both widths. At 860 pixels it requests another selection to confirm that the titles change and the genre stays the same. The `drawMs` value includes synchronous work triggered by clicking a tab. The `settleMs` value adds the observation wait and does not measure how long all covers take to load. Live catalogs may vary across runs.

Run `Tests/HomeModel.command` to check the model separately. Run `Tests/Home/Bridge.command` to verify session isolation, cancellation and priority for playback and chat in WebKit.

The `missingFeeds` field lists sources that failed in each live query. The additional `noFeeds` control separately calculates a plan with the feeds missing and the same profile selection. It checks that a failed Home feed leaves the local selection intact. This control plan is never rendered or included in screenshot totals. It does not test video downloads or offline use of the app.

## Featured titles, collections and What's New

```sh
python3 -B Tests/Home/check.py ../selection --runtime ../home-build --editorial --require-apple
```

This extra run uses the fantasy and mystery profiles. The first has assistance enabled and the second has it disabled. Use `--profiles` to select other profiles with active preferences. Without `--require-apple`, the app may build a local collection if the model returns no valid proposal. The test checks the collection's engine label independently of the featured title's label.

At each width, the test uses the keyboard to move forward and back through featured titles, checks that movement pauses rotation, verifies spacing and access to the center of each control and opens a details page from the collection. It navigates a row with the arrow keys to check that the quick preview follows focus, then goes to What's New. There it opens and closes a featured title and tests arrows on selectors with multiple options. Results include the names of available sections and distinguish the local index from live feeds. The test saves separate images for each step, plays no video and uses the same temporary bundle as the Home test.

The editorial run also checks the top rankings on Home and What's New. It measures vertical grid displacement when changing titles. It verifies that only one rank appears in the tab order, that arrow keys move through the rows and that moving the pointer across a row leaves the selection unchanged. WebKit generates the events. The test opens and closes a details page twice, first immediately and then after allowing the image to load. It checks that focus returns to the original rank and that closing removes transition layers.
