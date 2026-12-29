# Mac and iPhone playback integration

Use Apple silicon, Xcode with an iPhone simulator, XcodeGen, FFmpeg with libx264, ffprobe, Node.js 22 or later and Python 3 with NumPy. Ports 8784, 8785 and 9484 on loopback must be free.

From the repository root, install the locked Worker dependencies and build its catalog before running either relay mode. Both modes use the local Worker for accounts and invitations. Rebuilding the catalog during a test can restart the Worker and interrupt a session.

```sh
npm ci --prefix Deploy
npm run api:build --prefix Deploy
```

List devices with `xcrun simctl list devices available`. Set `NEKO_SIMULATOR` to the simulator UDID, then run from the repository root.

```sh
export NEKO_SIMULATOR='YOUR-SIMULATOR-UDID'
Tests/CrossPlayback/run.sh
NEKO_CROSS_DELAY=phone Tests/CrossPlayback/run.sh
```

The runner builds an ad hoc QA app and an offscreen Mac client, launches Wrangler with a temporary local database, and signs up isolated test accounts. It exercises two profiles in one household, then two accounts that become friends through a one-use code. Swift transfers the household enrollment secret or friend code to the simulator's QA sandbox and removes it on read. The clients negotiate encrypted room invitations through the Worker. Each process has a separate keychain service and WKWebView. The test removes the temporary app and shuts down the simulator if it was initially stopped.

The default input is a 150-second generated motion pattern with frame numbers, encoded to H.264 with silent AAC. Set `NEKO_CROSS_VIDEO` to the absolute path of a local movie to exercise a different visual source. Short inputs loop. The runner replaces the audio with silence and normalizes size and frame rate to 480 × 270 at 24 fps.

## What the results measure

After buffer recovery the iPhone advances only its check-in clock using prior viewing samples. The test selects the pause and resume buttons in the check-in and verifies both real media clocks. To exercise automatic expiry with three WebKit players, set `NEKO_WATCH_CHECKIN=1` and `NEKO_WATCH_VIDEO` to a local 120-second H.264 MP4, then run `node Tests/WatchUI.cjs` against a local Worker. The test supplies the prior 15 minutes and waits through the actual one-minute response window.

The server runs locally by default. Set `NEKO_CROSS_RELAY=managed` to route the encrypted playback controls through Neko's public WebSocket relay. The video, test accounts, invitations and profile storage still use the local fixture and Worker. The test sends a pause and a seek in the same JavaScript turn, before either client could receive an acknowledgement.

- The local fixture supplies two episode records and their embed pages. The second MP4 starts six seconds into the same source, loops to the original duration and uses its own URL. The player, room transport, progress tracker and account encryption are the app's own code. Both WebViews decode independent streams. The iPhone submits telemetry to the test driver through its simulator sandbox.
- Two clocks are compared in each playback window. One uses the media element's current position and the other uses the timestamp of the most recently presented frame. Samples are adjusted for the elapsed time between measurements. The report includes p95 drift and seek convergence times. It excludes stale snapshots and requires new frames to be presented on each side.
- The fixture withholds actual HTTP response bytes beyond an MP4 sample near second 34. The fast peer seeks to second 52. Playback must wait for the blocked peer, recover after release and present frames near the requested time. By default the blocked client is the Mac. Set `NEKO_CROSS_DELAY=phone` to reverse the test.
- A rewind checks both saved positions. The shared marker follows the latest viewing point, while each private episode history keeps its furthest watched point. Each client reads the encrypted entry back into an empty cache. Skipped intervals must remain unwatched.
- After the host reaches the ending, the test clicks the usual next episode button on the Mac. The phone must follow without a second invitation. Both decoders must be paused during the new countdown, then present new frames from the second MP4. The runner records their drift in a separate follow-up CSV.

Set `NEKO_TEST_OUTPUT` to an absolute directory to keep diagnostic logs, PNG video frames and timing CSVs in seconds. Use a separate directory per run. Logs may contain local build paths. The simulator test does not measure physical hardware, external network conditions, catalog availability or third-party stream reliability.


For the group room test, set `NEKO_WATCH_ROUNDS=1` and `NEKO_WATCH_VIDEO` to a 120-second H.264 clip. Run `node Tests/WatchUI.cjs` against an isolated local Wrangler server. Three WebKit players exercise floating chat, adding and removing a reaction, selecting a different show through the finale, waiting for a delayed guest, replay and history opt-out. Set `NEKO_CAPTURE` to an existing local directory to inspect the UI. Use separate runs for the sleep check-in and group scenarios.
