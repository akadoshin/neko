# Watch Together playback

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
