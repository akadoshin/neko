# Mika presentation tests

On macOS with the Xcode tools installed, run this command from the Neko root.

```sh
python3 -B Tests/Scenes/matrix.py
```

The script combines the app's styles, renderer and controls in a temporary HTML file. It compiles `Matrix.swift` and loads the HTML in an offscreen WebKit window. The page uses titles from the local catalog, test figures and a content security policy that blocks network access. It disables animations to measure the final layout.

For each of 12 panel widths from 270 to 685 px, the test checks 26 view types with 244 responses, 586 cards and 2,506 button checks, including actions when switching between list and cover views.

| Group | Responses per width | Coverage |
| --- | ---: | --- |
| Neko guide | 6 | Visible steps and the destination of the open action, without changing settings. |
| Plots | 8 | One or two editions with a short or long title, catalog actions or a lookup of the index reference, year and cover. |
| Ratings | 52 | Seven intents with the source breakdown open and closed, figures, votes, attribution and a review sample. |
| Catalog data | 106 | Rankings, head-to-head comparisons, comparisons of three and four titles, daily pace, total duration, date and title details. Includes movies, segmented broadcasts and titles without spaces. |
| Discovery | 32 | Search, list, trends and similar recommendations with one to four titles. Checks search order and trending positions, including unknown ranks. |
| Other responses | 40 | Resume, time available, tastes, recommendations, details and attribute comparisons. |

Each report line contains the panel width and a JSON object. The `count` field shows the failure count and `failures` includes the first eight cases. The process exits with an error if any measurement, control, view or count changes. Coordinates allow up to 1 px of rounding. Controls must have an accessible label and measure at least 24 × 24 px.

Index entries must look up the correct edition and keep a visible placeholder when the cover fails. The matrix checks the geometry of library controls. It never changes a profile or queries models. Playback and image downloads are outside its scope.
