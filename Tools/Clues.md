# Identifying a work from clues

Search compares a viewer's recollections with themes from anime-offline-database. A tag can describe a secondary trait, and a short clue like “hermanos” occurs in very different stories. Neko therefore cross-checks matches against plot words, year, format and the assistant's hypotheses.

## Source and coverage

Tags come from the July 4, 2026 edition of anime-offline-database by manami-project. The derived data ships under ODbL 1.0 and DbCL 1.0 as described in [NekoIndex.LICENSE](../Resources/NekoIndex.LICENSE). This edition contains 114 concept groups with 35,617 links to 10,553 works identified in the Neko index. The file occupies 719,156 bytes. Coverage depends on each edition's tags. Other catalog searches can still find works without matching tags.

## Reproducing the build

From the Neko directory, use the same compressed archive from release 2026-27 as in `Tools/prepare-index.command`. The generator opens the Neko database in read-only mode and verifies the date, license, record count and each ID's title, year and format before writing.

```sh
set -eu
SOURCE=/path/to/anime-offline-database-minified.json.zst
test "$(shasum -a 256 "$SOURCE" | cut -d' ' -f1)" = 5672cef0fd729a7f7810fc9cf7d54007612aee83fbcf44dd370359c82db6373a
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
zstd -dq "$SOURCE" -o "$tmp/aod.json"
python3 -B Tools/clues.py "$tmp/aod.json" "$tmp/clues-data.js"
cmp "$tmp/clues-data.js" Resources/clues-data.js
node --test Tests/Clues.test.cjs
```

To update the data after a vocabulary change, write the output to `Resources/clues-data.js` and rerun the tests. Changing the release also requires rebuilding the index and every resource that depends on its identifiers.

## How matching works

The resource exposes a function that builds the data on the first valid query. It folds accents and recognizes Spanish and English forms. Each concept counts at most once. Multiword phrases take precedence over their parts. Long words allow one typo when the correction points to a single group. A nearby negation excludes the term from word counts, tags and spelling correction. The remaining clues stay intact. The phrase “¿te suena?” is stripped before matching forms of “soñar”.

Each group maintains a list of references to works. The two low bits encode how many equivalent tags support the link, capped at four. The remaining bits point to the row in the works table. Each work keeps its original ID. Scoring favors rare clues and combinations of clues. Source coverage, listing quality and partial title matches also affect ranking.

`NekoClues.search(text, format, year)` returns up to ten candidates. `NekoClues.match(text, id)` checks a specific hypothesis even outside that limit. Results include readable tags and a strong support signal requiring at least two concepts. This signal measures tag agreement. Several works can still match the same description. Results from this module never trigger network requests or create playable listings.

## Words from Spanish synopses

`python3 -B Tools/plot_words.py /path/to/pages` regenerates `Resources/plot-words.js`. It uses public JKAnime listings with the same naming convention as `Tools/starters.py`. This version used 119 pages of series and 16 pages of movies sorted by popularity. The generator validates directory paths, discards listings without a unique index match for their format and links each result to a local identifier and edition. It retains alphabetically sorted word sets. Pages, cookies and full synopses are excluded from distribution.

On the first descriptive query, `identify.js` normalizes terms, groups variants and builds an inverted index in memory. Terms found in fewer works carry more weight. Search cross-checks these matches with tags and titles suggested by Apple Intelligence. Only the local reference catalog can resolve those titles. When clues are weak or contradictory, Mika may ask for another clue. Episode count and year come from the resulting edition. The strength and score variables are ranking signals with no probabilistic interpretation.

## Selecting and verifying a work

1. The synopsis index splits the request into distinct terms and checks them against the words for each work. Appearance phrases such as “pelo azul” count as one clue. A generic description with one or two clues triggers a clarification question.
2. `NekoClues.select` computes tags once. It returns the ten highest matches plus tag matches for the eight best synopsis results. Candidates merge by identifier. The local index checks up to eight titles, including up to three model suggestions.
3. `verified` checks metadata for the editions returned by the index. `corroborates` checks whether the clues also support the title and requires broader coverage without a model suggestion. A title in a model response alone cannot create a card.
4. `choose` compares the ranked stories. When several seasons share the main premise, it tries to show the first corroborated installment. An explicit year narrows the editions. Two adaptations appear together only when they share format, family, alias and studio but have different years. These conservative criteria can miss other adaptations.
5. `card` turns the selected edition into a catalog card or search reference. If the clues are insufficient, the clarification adapts to the year, appearance details, amount of information or format.

The tests in `Tests/Clues.test.cjs` and `Tests/Identify.test.cjs` isolate retrieval, negation, privacy and context. The `Tests/MikaScenarios/sets/clues.json` set checks 124 turns through the app. It includes 112 identifications checked against the year and title of the first card, plus 12 clarification requests with no cards. The questions target works in the local indexes. These results cannot estimate accuracy for works outside the catalog or arbitrary free-form descriptions.
