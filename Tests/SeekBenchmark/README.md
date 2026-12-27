# Seeking and playback continuity in WebKit

The benchmark requires Bash, Node.js 20 or later, FFmpeg with libx264 and Playwright with a WebKit build that supports H.264 playback and `requestVideoFrameCallback`. It installs no packages. For nonstandard installations, set `NEKO_PLAYWRIGHT` to the absolute path of the local Playwright or playwright-core module and `NEKO_WEBKIT` to the absolute path of the executable.

Run one of these commands from the project root.

```sh
bash Tests/SeekBenchmark/run.sh
bash Tests/SeekBenchmark/run.sh 007eecb
LAPS=5 DELAY=140 SPEED=300000 bash Tests/SeekBenchmark/run.sh 007eecb
```

The first command reads the current files without Git. The others also read Neko 10.3 from local history using `git show`, leaving the working tree untouched. The defaults are three runs per version, 115 ms of latency per request and 360,000 bytes/s shared across all video responses. The first line identifies the temporary directory containing the synthetic MP4s, individual run logs and `results.json` with samples and medians.

The benchmark runs `mountPlayer` with a local iframe and a range-enabled HTTP server on `127.0.0.1`. FFmpeg generates 150 seconds of H.264 at 24 fps using seed 104. With no catalog duration, playback starts at 2.25 s to avoid a keyframe boundary. The test performs six 10-second forward skips 35 ms apart, seeks to the 116-second mark and then skips back briefly. It requires the player to reach the target, continue presenting frames and combine the six skips into one write in the current version. A separate check sets the catalog duration to 24 minutes and requires the player to discard a 4-minute source before playback or saving progress.

- `msFirstForwardFrame` measures the time from the last command to the first frame presented more than 50 ms past the target on the video timeline.
- `msFirstProgress` also requires more than 100 ms of progress and enough data to continue playback. New bytes and requests are counted from the first command in each gesture until progress is confirmed.
- `cachedAtStart` records whether WebKit already had the target in a `buffered` range. The `waiting` events include those triggered by the seek itself. The `msWaitingAfterProgress` metric sums only waits that start in the 1.8 seconds after progress is confirmed.

Timings vary with the device, WebKit version and system load. This benchmark measures local player behavior. It does not check the speed or content of an external provider.
