# Neko 6.6 visual identity

## Movies

Movie pages have two columns. Film perforations run beside the original poster, which supplies the color for the blurred backdrop. A Georgia title and a ticket icon bearing Neko's sparkle distinguish movies. Orange accents, halftones, controls and focus states follow the rest of the app. For standalone films, recommendations occupy the episode row.

The poster enters over 560 ms. Reduce Motion in either the app or the system disables the effect. The main poster loads at high priority. Recommendations use the progressively loaded grid.

## Design principles for future versions

- Keep the series in the foreground. A diagonal, a halftone pattern and one orange accent suggest manga. Leave clear space around titles, subtitles and controls.
- Use actual catalog artwork. If an illustration is missing, use the series name and Neko's cat. Avoid AI-generated covers.
- Keep Neko's custom icons, button wording and action order consistent across both sources. VoiceOver should read every label.
- Save expressive transitions for discovering a series, starting playback and finishing an episode. Other gestures should respond briefly so people can keep browsing immediately. Respect **Reduce Motion**.
- Restore the row, episode and focus on return. Check keyboard and trackpad navigation in a small window and full screen. Test long titles, slow connections and canceled actions.

## Stills and motion

Covers and stills come from the catalogs. For each feature, the app looks for two images of the same series. One shows the scene in color. The other fills a diagonal strip with a grayscale halftone. If a second shot is unavailable, the app uses the available poster. Neko requests images as people browse and keeps them out of the executable.

In private image mode, adult cards show their title and the Neko symbol against a typographic background. The eye button in **Preferences** toggles images for the session.

**Surprise me** assembles up to three stills from the selected series. The panels appear in sequence while the controls remain available. The cat and its sparkle accompany episode loading. At the end, numbering and six countdown segments indicate what starts next and when.

## Editable assets

- `Resources/lockup.svg` and `Resources/mark.svg` contain the wordmark and cat symbol.
- `Resources/icons.js` draws controls on a 24-unit grid. Strokes inherit each view's color and transitions.
- `Resources/ink.css` defines diagonals, halftones, type and motion. `Resources/source.css` styles private cards and the source filter.
- `Resources/player.css` and `Resources/player.js` define the transition into playback and the end screen.
- `Resources/stream.css` contains the resolution indicator, four meters, priority controls and platform list. Each service page keeps its own identity. The top bar in `Sources/ProviderView.swift` shows the domain and a way back to Neko.
- Concept A, Wink, lives in `Icon/`. To regenerate the macOS and iPhone icons, run `npm install --no-save @resvg/resvg-js@2.6.2` and `node generate.cjs` in that folder.

Buttons retain accessible labels. Users can pause feature rotation, and the app respects the macOS **Reduce Motion** setting.
