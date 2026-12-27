# Mac installation tour

The tour illustrates macOS using local HTML and CSS. The website and video share chapter IDs, copy and timing in [mac-steps.js](../../Web/assets/mac-steps.js). The illustration abbreviates the version as `Neko-…-Mac.zip`. The live guide shows the full filename, so a version bump alone does not require rendering the film again.

Use Node.js 22+, FFmpeg with libx264, ffprobe and `playwright-core` with Chromium installed. From the repository root, run

```sh
node Tools/MacTour/render.cjs
```

If Playwright is installed elsewhere, set `PLAYWRIGHT_PATH` to the absolute path of its `playwright-core` module. To use installed Chrome, set `CHROMIUM_CHANNEL=chrome`.

The generator opens [index.html](index.html) locally in Spanish and English. It captures `#shot` at 80% of each chapter and advances the full page at 24 fps. After both 1440 × 900 silent H.264 videos pass validation, it replaces the matching `es.mp4`, `en.mp4` and `{lang}-{id}.png` files in [Web/assets/mac](../../Web/assets/mac/). Review both languages and remove obsolete stills if you renamed a chapter.
