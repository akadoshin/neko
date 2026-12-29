# Playback verification

## Embedded video checks

Neko keeps provider frames hidden and muted while it measures the candidate and compares the episode and available runtime metadata. This adds a wait for metadata and, on remote viewers, acknowledgement of the selected resource. There is no extra fixed delay on valid playback. A different resource needs a fresh approval even if it reuses the same video element. Neko can try another source using the previous playback position.

During playback the isolated WebKit script keeps the path to the selected video visible, including intermediate viewer frames. It suppresses sibling elements, overlays on ancestors, dialogs and provider posters. Neko draws its controls and subtitles in the outer document. Style changes on a single node are handled without polling the entire document.

The checks cannot identify artwork or promotional segments encoded into the program itself. Dedicated official channel players run separately. Missing catalog runtimes can also make unusual short episodes hard to distinguish from previews.

Run these offline checks from the repository root on an Apple silicon Mac with Xcode, Node, Python 3 and FFmpeg with libx264.

```sh
Tests/MediaFilters/run.sh
Tests/MediaGate/run.sh
Tests/Playback/run.sh
```

Set `NEKO_GATE_SHOTS` to an absolute output directory to keep WebKit snapshots from the media gate test. A generated video has a green upper-right area and border. The fixture adds magenta overlays in two nested frames and checks the green area and the app control before injection, after injection and after a seek.

# Playback in Neko 10.13

## What changes with the connection

Neko measures how quickly the **continuous** buffered range grows around the playhead. One second of video per wall-clock second at the selected speed keeps up with playback. A reading below one drains the reserve. Measurements cover 4–11 seconds of advancing video. Pauses, changed sources, gaps, seeks and rate changes invalidate partial measurements. A full ending does not count as a slow network. A recent reading can survive a short interruption. Route hints expire within 90 seconds, stay in memory and reset on network changes.

| Condition | Current stream | Next episode |
| --- | --- | --- |
| Fast and stable | Release automatic downloads at 8 seconds of reserve | Eligible up to 60 seconds before the end with at least 24 seconds and half the remaining video buffered |
| Unknown or steady | Release at 12 seconds | Usually within the last 38 seconds, subject to reserve and recent interruptions |
| Under pressure | Suspend automatic downloads below 8 seconds, release at 18 | Defer video until the ending is buffered |
| Room refilling | Protect a paused decoder for up to 18 seconds | Room controls own the transition |

Thresholds are in seconds at the chosen playback speed and capped by the time remaining. Data Saver, a hidden player or disabled autoplay can block speculation entirely. Neko keeps one standby viewer. Video hosts still control their encodings, keyframes and supported ranges. The player cannot turn a fixed MP4 into a lower bitrate rendition. It avoids parallel speculative downloads from different hosts, which can waste bandwidth and mix editions.

The design draws on [Netflix's buffer experiments](https://arxiv.org/abs/1401.2209), [Shaka's separate refill and buffering goals](https://shaka-player-demo.appspot.com/docs/api/tutorial-network-and-buffering-config.html) and [Google Cast queue preloading](https://developers.google.com/cast/docs/reference/web_sender/chrome.cast.media.QueueItem). [Apple's playback coordination model](https://developer.apple.com/documentation/avfoundation/avplayerplaybackcoordinator) informed the handling of pauses. Neko coordinates its own WebKit players.

## Controlled comparison with 10.12.0

The [seek benchmark](Tests/SeekBenchmark/README.md) used WebKit 27.2, a local 1.5 Mb/s H.264 fixture, 75 ms late media insertion and four runs per version per connection. Results are medians in milliseconds. The burst measures from the final tap to the first frame past the target. Frame times use [requestVideoFrameCallback](https://developer.mozilla.org/en-US/docs/Web/API/HTMLVideoElement/requestVideoFrameCallback).

| Shared link and request delay | Mount to moving frame | Six rapid skips | Slider jump | Buffered rewind |
| --- | ---: | ---: | ---: | ---: |
| 24 Mb/s, 25 ms | 877 → 886 | 263 → 215 | 217 → 208 | 102 → 107 |
| 1.92 Mb/s, 195 ms | 5489 → 5483 | 988 → 903 | 795 → 797 | 98 → 106 |

Starting playback after the video appeared took about 8–9 ms instead of 72–73 ms. Decoder startup dominated time to picture. One constrained slider jump took 5.06 s. Waiting for a reserve by pausing every solo seek increased latency in a separate experiment and was excluded. In a variable-bandwidth run at 115 ms per request, priority switched on as the buffer drained and released on recovery, with zero waits after initial playback.

## Three viewers

One paired run per configuration used three local WebKit sessions with a 75-second H.264 movie. The good link added 6 ms one way per client. The mixed run added 12, 42 and 135 ms and limited the last viewer to about 819 kb/s per range. The warm seek figure is the median of jumps to 2, 4 and 6 seconds. Start measures a play command with loaded viewers until all three clocks advance. JSON sizes cover the entire scenario and exclude video and transport headers.

| Configuration | Start | Warm seek | Room response bytes | Final clock spread |
| --- | ---: | ---: | ---: | ---: |
| Good | 1334 → 313 ms | 1657 → 830 ms | 106801 → 37540 | 60 → 102 ms |
| Mixed | 1543 → 533 ms | 1782 → 1020 ms | 247349 → 56061 | 74 → 141 ms |

After intentionally blocking the slow viewer at 50 seconds, stable playback took 10.76 → 13.47 s from release. The earlier client entered 13 additional loading holds and its room clock advanced 5.61 s before a playable reserve was visible. The updated room held the scene, with no additional holds in that run. Final clock spread varied and was higher in both samples. These are controlled observations. They do not predict provider or physical-device performance.

A repeat on the release code measured 420 and 855 ms to start, with warm seeks at 698 and 1156 ms. The mixed room transferred 57620 JSON bytes. The cold seek took 13.42 s with zero rebuffer holds or clock advance before refill.

Run a local Worker on port 8753, generate the fixture as described in [WatchUI.cjs](Tests/WatchUI.cjs), then run each scenario from the repository root.

```sh
NEKO_WATCH_VIDEO=/tmp/test.mp4 NEKO_WATCH_PROFILE=good node Tests/WatchUI.cjs
NEKO_WATCH_VIDEO=/tmp/test.mp4 NEKO_WATCH_PROFILE=mixed node Tests/WatchUI.cjs
NEKO_DUO_JITTER=1 NEKO_DUO_TEST_RELAY=ws://127.0.0.1:8753/v1/duo Tests/DuoPlayback/run.sh
```

## Watch Together playback

The macOS and iPhone Simulator checks ran a local HTTP copy of each Neko tutorial film. Each scenario ran with two profiles on a shared account and again with separate accounts. The following values are p95 differences of presented frame timestamps across the two runs. Only encrypted controls used the managed relay. Media and test accounts stayed local.

| Blocked viewer and relay | Initial | After buffer recovery | After rewind |
| --- | ---: | ---: | ---: |
| iPhone, local | 69–90 ms | 83–86 ms | 168–170 ms |
| Mac, managed | 61–87 ms | 159–201 ms | 136–156 ms |

All four runs recovered the saved position on both profiles after clearing the client caches. None marked the skipped 30–45 second interval as watched.

The two-player room takes its clock from the host. A control from either viewer changes that clock. A pause requested by a person survives buffer recovery. If a decoder runs out of data, the other viewer waits near the blocked media position. Wait packets from before a distant seek cannot move the room back to the old scene.

The player defers the initial position change until WebKit has a sample. A long seek can still report enough data even while the picture is frozen. The player tracks seeking independently and reports a wait after 240 ms. Repeating a sync message close to the current target does not restart the range read. During continuous playback, a difference of 200 ms to 1.15 s can trigger a temporary adjustment of up to 5% within the supported rate range. The adjustment stops below 75 ms or expires if the next clock update never arrives. It never changes the selected playback speed. Larger drift and explicit seeks use a position change.

Group rooms use a server clock. Updated video clients acknowledge the current seek revision when their decoder is ready at the destination. A newer jump supersedes a blocked request. Companion screens without a decoder and older clients do not owe an acknowledgement.

Each consenting profile records the intervals watched. Seeking over an interval does not count it as viewed. Rewinding together moves the shared bookmark while preserving the furthest usable resume point in each private history. Only the ordinary episode entry is included in account synchronization.

## Reproduce the checks

See the [cross-device harness](Tests/CrossPlayback/README.md) for setup. Use the two tutorial movies for repeatable MP4 tests, with the slower device swapped between runs.

```sh
NEKO_CROSS_VIDEO="$PWD/Web/assets/mac/en.mp4" NEKO_CROSS_DELAY=mac Tests/CrossPlayback/run.sh
NEKO_CROSS_VIDEO="$PWD/Web/assets/mac/es.mp4" NEKO_CROSS_DELAY=phone Tests/CrossPlayback/run.sh
Tests/DuoPlayback/run.sh
Tests/Playback/run.sh
```

Measure frame timestamps separately from `currentTime`. Both can differ on a pending iOS seek. The tests compare actual rendered frames during playback and time the recovery after a delayed HTTP response. They also pull the encrypted profile histories from a local Worker with empty client caches.

# Playback and performance in Neko 10.5

Press **I** in the player to see resolution, startup time, buffered playback time and stalls. The progress bar can show several buffered ranges. A gap means the player needs to fetch more data. The buffer value shows how long you can keep watching at the current speed.

## Recovering from an interrupted player

If WebKit terminates the content process after startup, the native host rebuilds the app with a fresh bridge session. A second loss within two minutes stops at the retry screen. A user action is required to open the episode again. A valid position in a public solo episode can survive in memory for the active profile when history is enabled. The recovery message carries the episode identity, profile ID, position and duration. It omits media URLs, room keys and titles. Recovery never joins a room or sends content back to a display.

The player checks whether events still belong to the active frame tree. A replaced viewer cannot extend the startup deadline by repeatedly creating frames. The media guard batches changes to a given element, checks the current and pending sources, and still checks the live DOM for late overlays. A delay in receiving bytes can occur during normal playback. Neko checks playable time and actual motion before changing streams.

Run `Tests/Desk/run.sh` for process loss and retry, `Tests/Library/run.sh` for profile isolation and explicit resume, and `Tests/MediaGate/run.sh` for real video and overlay checks. The [two-device tests](Tests/CrossPlayback/README.md) interrupt the HTTP stream for one device during a seek.

## Seeking ahead

Neko groups rapid seeks into an unbuffered range. The controls show the requested position immediately. If playback stalls, Neko stops preloading and gives the current episode priority over automatic downloads. **Smooth playback** favors continuity. **Quality** gives higher-resolution routes more time.

When playback stalls, Neko checks previous startup times, stalls, failures and seeks for alternatives in the same language. If it has never tried those routes, it switches early only when the requested position is still waiting for data. The times below are thresholds for evaluating a switch. Opening the backup stream takes additional time.

| Priority | Explicit seek without data | Startup without a picture |
| --- | ---: | ---: |
| Smooth playback | 6.5 s | 14 s |
| Auto | 8 s | 16 s |
| Quality | 11 s | 20 s |

The last route keeps its normal timeout. Neko skips early switches to unmeasured alternatives while paused, casting to another screen or using Watch Together. Performance history stores aggregate measurements and excludes playback positions and file URLs.

## Incompatible files

Neko compares known catalog runtimes with video metadata and rejects recognizable samples. Shorts, split releases and fractional episodes follow separate rules. When saving a file, Neko compares its duration with the video currently open. Two videos of the same length can still contain different content.

## Running the benchmark

The [reproducible benchmark](Tests/SeekBenchmark/README.md) generates synthetic videos and uses a local HTTP server with configurable latency and bandwidth. If your project download lacks earlier version history, run `bash Tests/SeekBenchmark/run.sh` without specifying an older reference.

# Neko 6.1 archive · Playback and performance

The measurements below describe version 6.1. These historical figures cannot predict current performance.

## Neko 6.1 verification

**Kanojo no Tomodachi · 12 of 12 episodes at 1080p.** The test ran on this Mac in Auto mode with muted audio and no previous server history. The tester opened the series from Search and selected Play on its details page, then selected the other eleven episodes by number. All episodes played with Neko's controls without opening the server picker.

The median time from the click until playback passed 1.5 seconds of content was **5.55 s**. Times ranged from 4.54 to 6.07 s. This includes opening, startup and the first stretch of playback. The test sampled position every 215 ms. These results verify startup and resolution at the time of testing. The test did not measure uninterrupted playback over entire episodes.

| Episode | Server | Received height | Time to pass 1.5 s |
| --- | --- | ---: | ---: |
| 1 | Desu | 1080p | 5.47 s |
| 2 | Desu | 1080p | 5.86 s |
| 3 | Desu | 1080p | 4.76 s |
| 4 | Desu | 1080p | 5.63 s |
| 5 | Desu | 1080p | 5.63 s |
| 6 | Desu | 1080p | 4.78 s |
| 7 | Desu | 1080p | 5.85 s |
| 8 | Desu | 1080p | 5.65 s |
| 9 | Desu | 1080p | 4.99 s |
| 10 | Desu | 1080p | 4.54 s |
| 11 | Desu | 1080p | 4.54 s |
| 12 | Desu | 1080p | 6.07 s |

In an earlier comparison of episode 12, Tengu delivered 720p and Desu reached 1080p. After the test series, a simulated Desu video error triggered recovery of the same episode on Tengu at 720p. The player retained control of the video. A separate local test interrupted simulated videos at 51 and 86 seconds and verified the position after switching.

## Earlier comparison of 5.1 and 6.0

In Neko 5.1, clicking an episode card caused the client to read the HTML first to determine the title and navigation. It then opened the same page in WebKit to start playback. In 6.0 the player reads those details from the document already opening. It also blocks redundant thumbnails on JKAnime's internal page and detects frame loads through events, with a periodic check as a fallback.

Series details and episode lists share processed results. Hovering over or focusing Play on a featured JKAnime title can prepare the first page of episodes. Neko requests the video when the user chooses to watch it.

## Earlier Black Clover benchmark

Each trial opened the same Black Clover card from Latest episodes, season 2, episode 13. Each started in a separate process with audio off, an ephemeral WKWebView and empty test preferences. The test ran until five seconds of content played or 73 seconds elapsed. It used Desu on JKAnime.

All nine trials reached 1920 × 1080. In version 6.0, the median time until the player began opening was 4 ms. The episode page was ready in 1.05 s, compared with 1.66 s and 2.55 s in the two 5.1 batches.

| Version | Setup (ms) | Page (s) | Video (s) | Stalls | Time stalled (s) | Total (s) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 5.1 initial | 579 | 1.655 | 6.791 | 2 | 1.642 | 15.571 |
| 6.0 | 4 | 1.050 | 13.915 | 0 | 0.000 | 19.199 |
| 5.1 repeat | 710 | 2.549 | 7.439 | 2 | 11.865 | 24.733 |

The wait for playback to advance was longer in the 6.0 batch. The median was 13.92 s compared with 6.79 s and 7.44 s. Most of the difference occurred between attaching the video and receiving its metadata. The median for that interval was 12.03 s in 6.0 and 4.23 s and 4.10 s in the 5.1 batches. The test demonstrates that the app opens the page sooner. It cannot guarantee an earlier start to playback.

During five seconds of content, stalls occurred in one of three 6.0 trials and five of six 5.1 trials. The observation window was too short to extrapolate to an entire episode. The player screenshot came from a separate interface check outside these nine trials.

Setup measures the time between clicking the card and starting player configuration. The page becomes available when the video container appears. The first advance requires a position change during active playback. This last delay matters most to someone waiting to watch the episode. Medians are calculated independently for each column.

The sample is small and covers one network and one episode. Batches ran at different times. Differences include variations in the server, network and potential intermediate caches. Each process starts without server history, so these times cannot predict how selection improves after several episodes. The table counts every waiting event after the first advance. The everyday diagnostics panel filters out waits shorter than 350 ms.

## How Neko selects a server

**Auto** ranks only candidate servers that can use Neko's controls. It treats catalogs and languages separately. With no samples, JKAnime's original audio track initially favors Desu based on these tests. Failures or better measurements override this preference. Other ties follow the source order. Options that hand control to the provider appear in a dropdown under Manual.

Ranking combines received height, time to first advance, stalls and failures. Neko gives more weight to resolution measured for the same series during the session. The association between series and height disappears when the app closes. Server statistics exclude series names and video URLs.

**Quality** gives more weight to actual picture height. **Smooth playback** penalizes each second of startup and the share of time spent waiting more heavily. Both keep a recently failed server out of first place when a better alternative exists. Samples lose half their weight every two days and expire after seven. Neko retains up to six per route across at most 80 routes. The scoring code lives in `Resources/routing.js`.

The panel separates startup from later stalls, following the distinction in [Apple’s playback metrics](https://developer.apple.com/videos/play/wwdc2024/10113/) and the web [playing](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/playing_event) and [waiting](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/waiting_event) events. Neko uses [videoHeight](https://developer.mozilla.org/en-US/docs/Web/API/HTMLVideoElement/videoHeight) to display the received height. Resolution alone cannot measure compression, picture detail or audio quality.

Neko calculates buffer length using the [continuous range containing the current video position](https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Audio_and_video_delivery/buffering_seeking_time_ranges). This excludes ranges beyond a gap after seeking. Pauses and manual seeks are excluded from the stall count.

## Recovery and limits

A trial that simulated a penalty for Desu activated Magi. The player detected a 1080p image but playback never advanced. The first recovery strategy then switched to an external player. The revised strategy preserves integrated controls and prevents an unknown option from interrupting playback prematurely.

After 14 seconds without startup or 12 seconds of continuous interruption, an early switch requires an alternative with average startup below 12 seconds, a waiting ratio below 8%, a weighted failure rate below 30% and no failure in the latest sample from the preceding ten minutes. After 24 seconds without startup, a direct error or a 42-second wait, Neko can try another integrated option without prior measurements. Recovery preserves position and discards routes already tried. Manual suspends automatic switches. Returning to Auto starts a new cycle.

## Caching and probing decisions

A website may respond quickly even when video data arrives slowly. Neko therefore uses playback measurements from the device itself. Starting the episode on every server to measure performance would compete with current playback and send additional requests to third parties.

The local cache holds 48 processed metadata entries for 150 seconds. Identical read requests share work. Failed requests can retry immediately. The international catalog retains up to eight queries in memory for five minutes and limits requests per minute.

The implementation uses no intermediate video server. First playback would still require fetching data from the origin. A proxy would have to handle range requests, temporary links, expiration, sessions and [HTTP cache directives](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Caching). On a single Mac, the evidence for reuse is insufficient to justify the cost. The player handles buffering normally and keeps no episode archive.

## Catalogs and compatibility

**Search by other names** looks up equivalent titles in [AniList](https://github.com/AniList/docs) and searches JKAnime. It compares names, aliases, years, seasons, parts and formats when available. An international match requires a JKAnime details page and an episode list. The player verifies video availability at playback time.

Users can explicitly request official site links from the screens icon on the details page. A link to another platform receives no video score and leaves the Play button in place.
