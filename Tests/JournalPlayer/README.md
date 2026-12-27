# Scene and subtitle tests

On macOS with the Xcode tools, Node.js and FFmpeg with libx264, run all three tests from the Neko root.

```sh
Tests/OfflinePlayback/run.sh
Tests/Playback/run.sh
Tests/OfflineUI/run.sh
```

- **OfflinePlayback** injects `scenes.js`, the player and the viewing journal into an isolated WKWebView. It uses a locally generated H.264 video. It tests saving, opening and deleting scenes, setting the end of the opening sequence, skipping it and clearing the skip, loading SRT and WebVTT files through the file input, applying a timing offset, rejecting invalid files and displaying options for private videos. It also checks the positions of the close button and the entry in Settings, controls for the active track, focus changes, skip limits and preservation of a valid file when a replacement fails. The test creates subtitle files in memory and does not automate the native system file picker.
- **Playback** checks how saving during playback triggers a download request. Video metadata and time are controlled. The URL uses a test domain and the test never downloads it. The candidate reader, player decision and app bridge exercise the threshold, restricted networking, duplicate prevention and exclusion of adaptive or restricted sources.
- **OfflineUI** checks the process from the moment the browser receives the request. It downloads a generated file from a loopback server, compares every byte and verifies the request count. The system must consider the Mac's connection unrestricted for Neko to allow automatic downloading in this test.

The tests run independently. Direct file downloads in production require HTTPS. The HTTP test server exception exists only in builds with `CHECKS`.
