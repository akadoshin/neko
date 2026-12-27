# Local index for Home, Explore and search

`Resources/explore-index.js` exposes `NekoExploreIndex.asOf` and `NekoExploreIndex.rows()`.
Each call produces independent rows. The app shares the index across views. Building rows requires no network requests and stores no profile data.

## Reproducing the build

From the Neko root, use Python 3.10 or later with the same database and CSV as `StoryTags.py` and `StoryTerms.py`. Identifiers, dates and checksums must match those resources and `NekoIndex.sqlite`.

```sh
python3 -B Tools/ExploreIndex.py /path/listings /path/aod.json /path/anime-dataset-2023.csv 2026-12-27
```

The default mode reads local listings. Add `--fetch` and use a new directory to retrieve a fresh public snapshot. Update the command date as well. For each type, the generator queries the directory sorted by popularity, pausing one second between requests and fetching up to 250 pages. It keeps only identity and status fields and reuses existing files. If a download fails, the operation stops before replacing the resource. Use `--output /path/test.js` to check a rebuild while keeping the original intact.

## Sources and design decisions

- The [JKAnime directory](https://jkanime.net/directorio) supplies title, path, type and status. The listing URL and advertised cover path must match the identifier. Future releases and adult content flags are excluded. Building the index requires no image or video downloads. A published path does not guarantee player availability.
- [Anime Offline Database, release 2026-27](https://github.com/manami-project/anime-offline-database/releases/tag/2026-27), dated July 4, 2026, provides data via `NekoIndex.sqlite` and the reviewed supplement. At least two sources and an AniList or MyAnimeList identifier must support each entry. The join uses the exact format and normalized names. It checks the main title first, then its aliases. It drops ambiguous matches, incompatible years and duplicates by path, edition or identifier. OVAs and specials get their facts directly from the same database release because they are absent from the `facts` table.
- [Anime Dataset 2023 v5](https://www.kaggle.com/datasets/dbdmobile/myanimelist-dataset/versions/5) provides genres, studio name spellings, audience ratings and aliases checked against identifier, year, type and name. An entry listed as unreleased and unrated in 2023 can still qualify if verified in the later snapshot. The general index and `StorySupplement` filters still apply.
- `reception.score` is the edition's public median rating out of ten from Anime Offline Database. The index retains source precision. A value of `votes: 0` means the vote count is missing. Entries without a median omit `reception`. The internal `quality` weight stays out of the resource.
- `total: 0` indicates a missing, disputed or ongoing episode count. The `releaseSeason` field identifies the premiere season. Motifs are normalized Spanish descriptors derived from tags and have uneven coverage. They describe attributes without establishing the central plot or providing a synopsis.
- The derived databases ship under ODbL 1.0 and DbCL 1.0. See [NekoIndex.LICENSE](../Resources/NekoIndex.LICENSE) for credits and full license texts.

## Resolving editions

[ExploreEvidence.json](ExploreEvidence.json) contains 178 metadata extracts from public JKAnime listings checked on December 27, 2026. Each record keeps the URL provided by the listing itself along with identity, broadcast, duration and genre data. It excludes synopses and images. Review of additional listings stopped at the site's rate limit after 187 of 199 candidates. For an update, check uncertain listings against the directory and pass `--evidence /path/evidence.json` with the same format and the date of the check.

The second pass preserves previously verified editions. The work's name, format, status and path must match the directory. To distinguish works with identical names, it also requires the exact broadcast year and rejects ambiguous candidates. It can normalize the spelling of a season while preserving its number. Suffixes that belong to movie names remain intact.

For titles announced in July, the broadcast date must have passed, the listing must confirm episodes and genres and the edition identifiers must pass the same source checks. These listings use neither a preliminary rating nor a final episode count. The semantic plot index has its own cutoff. Adding a catalog entry does not automatically produce a new synopsis vector.

## December snapshot coverage

The build combined 177 local pages with 5,224 entries. The index retains the previous 3,623 paths and adds 149 verified editions for a total of 3,772. It includes 2,634 series, 408 movies, 385 ONAs, 193 OVAs and 152 specials. There are 3,679 medians and 3,620 nonzero episode counts. The index covers 14 genres, 17 themes, 52 motifs and 482 studios. Two ONAs without confirmed genres remain searchable by name. Live search supplements the installed catalog.

Run `python3 -B Tests/ExploreEvidence.py` and `node --test Tests/Typeahead.test.cjs Tests/Explore.test.cjs` to verify the data. The first test checks metadata and paths. The second resolves editions and evaluates filter combinations.
