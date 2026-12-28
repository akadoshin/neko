# Seeking and playback continuity in WebKit

The benchmark requires Bash, Node.js 20 or later, FFmpeg with libx264 and Playwright with a WebKit build that supports H.264 playback and `requestVideoFrameCallback`. It installs no packages. For nonstandard installations, set `NEKO_PLAYWRIGHT` to the absolute path of the local Playwright or playwright-core module and `NEKO_WEBKIT` to the absolute path of the executable.

Run one of these commands from the project root.

```sh
bash Tests/SeekBenchmark/run.sh
bash Tests/SeekBenchmark/run.sh 007eecb
LAPS=5 DELAY=140 SPEED=300000 bash Tests/SeekBenchmark/run.sh 007eecb
ATTACH_MS=75 LAPS=4 DELAY=25 SPEED=3000000 bash Tests/SeekBenchmark/run.sh 1676aa9
TEST_SWING=1 ATTACH_MS=75 LAPS=4 DELAY=195 SPEED=240000 bash Tests/SeekBenchmark/run.sh 1676aa9
```

The first command reads the current files without Git. A commit argument also reads that baseline using `git show`, leaving the working tree untouched. The defaults are three runs per version, 115 ms of latency per request and 360,000 bytes/s shared across all video responses. The first line identifies the temporary directory containing the synthetic MP4s, individual run logs and `results.json` with samples and medians.

The benchmark runs `mountPlayer` with a local iframe and a range-enabled HTTP server on `127.0.0.1`. FFmpeg generates 150 seconds of H.264 at 24 fps using seed 104. The skip test starts at 2.25 s to avoid a keyframe boundary. It performs six 10-second forward skips 35 ms apart, seeks to the 116-second mark and then skips back briefly. It requires the player to reach the target, keep presenting frames and send at most one unbuffered write at the end of the burst. Taps within an existing range can take effect immediately. A separate check sets the catalog duration to 24 minutes and requires the player to discard a 4-minute source before playback or saving progress.

`ATTACH_MS` delays creation of the video inside the iframe. `TEST_SWING=1` adds a separate current-build test. The server changes its shared bandwidth from 3.84 to 0.48 to 9.6 Mb/s as the player responds. The test records the real delivery estimates, verifies that the player prioritizes the current stream under pressure, releases the priority after recovery and checks decoded frames.

- `msToPlay` measures insertion to the play event. The event can precede visible video.
- `msToFrame` measures player mount to the first frame with a positive media timestamp.
- `msFirstForwardFrame` measures the time from the last command to the first frame presented more than 50 ms past the target on the video timeline.
- `msFirstProgress` also requires more than 100 ms of progress and enough data to continue playback. New bytes and requests are counted from the first command in each gesture until progress is confirmed.
- `cachedAtStart` records whether WebKit already had the target in a `buffered` range. The `waiting` events include those triggered by the seek itself. The `msWaitingAfterProgress` metric sums only waits that start in the 1.8 seconds after progress is confirmed.

Timings vary with the device, WebKit version and system load. This benchmark measures local player behavior. It does not check the speed or content of an external provider.
