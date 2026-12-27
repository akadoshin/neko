# Mac installation tour

The tour illustrates macOS using local HTML and CSS, the app icon and the disk image artwork. The website and video share chapter IDs, copy and timing in [mac-steps.js](../../Web/assets/mac-steps.js). The film demonstrates the DMG and explains the ZIP alternative. The live guide displays the full filename and the corresponding Finder steps. The illustration abbreviates the version as `Neko-…-Mac.dmg` or `Neko-…-Mac.zip`, so a version bump alone does not require rendering the film again.

Use macOS with the Swift development tools, Node.js 22+, FFmpeg with libx264, ffprobe and `playwright-core` with Chromium installed. From the repository root, run

```sh
node Tools/MacTour/render.cjs
```

If Playwright is installed elsewhere, set `PLAYWRIGHT_PATH` to the absolute path of its `playwright-core` module. To use installed Chrome, set `CHROMIUM_CHANNEL=chrome`.

The generator renders [the disk background](../MacDisk/Background.swift) in a temporary directory and opens [index.html](index.html) locally in Spanish and English. It captures `#shot` at 80% of each chapter and advances the full page at 24 fps. After both 1440 × 900 silent H.264 videos pass validation, it replaces `es.mp4`, `en.mp4`, `{lang}-{id}.png` and the first three `{lang}-zip-{id}.png` stills in [Web/assets/mac](../../Web/assets/mac/). Review both languages and remove obsolete stills if you renamed a chapter.
