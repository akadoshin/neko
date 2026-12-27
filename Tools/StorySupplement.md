# Supplementary listings for Mika search

`Resources/story-supplement.js` contains only public metadata for editions without reliable listings in the main database. The generator reads SQLite in immutable mode. It leaves record numbers and profiles untouched and calculates no recommendations. The resource cannot establish whether a title is playable in a particular region or through a given provider.

## Sources and attribution

The derived data combines [manami-project's anime-offline-database, release 2026-27 of July 4, 2026](https://github.com/manami-project/anime-offline-database/releases/tag/2026-27) and [Sajid's Anime Dataset 2023 (dbdmobile), Kaggle version 5](https://www.kaggle.com/datasets/dbdmobile/myanimelist-dataset/versions/5), which collects MyAnimeList data. The [copy in himedesu04/Animes](https://huggingface.co/datasets/himedesu04/Animes/blob/main/anime-dataset-2023.csv) contains the same CSV file. The derived database is available under the Open Database License 1.0 (ODbL) and its contents under the Database Contents License 1.0 (DbCL). See [NekoIndex.LICENSE](../Resources/NekoIndex.LICENSE) for the full texts.

## Reproducing the build

With the files from both releases extracted and the NekoIndex and StoryTags resources in place, run the following from the project root.

```sh
set -eu
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
python3 -B Tools/StorySupplement.py /path/to/aod.json /path/to/anime-dataset-2023.csv "$temp/story-supplement.js"
node --check "$temp/story-supplement.js"
cmp "$temp/story-supplement.js" Resources/story-supplement.js
```

The script checks the input SHA-256 hashes from [StoryTags](StoryTags.py) and [StoryTerms](StoryTerms.py), along with the SQLite edition and license. Review the vocabulary and identity criteria when changing sources. Omitting the destination rebuilds the distributed resource. Its SHA-256 is `da2dc6f5e5a410d514b702ea378b8cce4eff698da9f35cca7fe98fa9b62e85ec`.

## Identity and selection

* A listing requires a match on MAL ID, start year, type and at least one normalized name, a minimum of two source domains, a known episode count and a status of aired or currently airing. Conflicting episode counts disqualify an edition.
* Existing MAL and AniList identifiers are excluded. So is the same normalized title in the same year and format from StoryTags or a listing with at least two sources. An isolated reference without identifiers can coexist in SQLite. To resolve it, prioritize the edition with confirmed identity and retain its year, medium and source providers.
* The CSV must confirm a genre and a rating of G, PG, PG-13, R for violence or language, or R+ for mild nudity. The generator excludes Rx and unknown ratings, explicit titles, genres and descriptions, and markers for adult-only audiences.
* Theme and scene tags listed in `INCIDENTAL` do not by themselves determine the classification of an entire work. They never enter the resource. For R ratings due to violence or language, the generator also removes references to social issues such as sexual harassment and specific fetish tags. Independent synopsis, rating, title and genre filters remain in effect.
* Each edition must supply a recognized genre, 1 to 24 safe tags and 4 to 96 distinct words. Document frequency determines which words to retain in long documents. The words appear alphabetically, without phrases or positions. Never display them as a synopsis.

## Contract and coverage

`globalThis.NekoStorySupplement()` returns a list of entries sorted by `id`. The identifier is 1,000,000 plus `idMal` in a namespace separate from SQLite keys. The `anilist` field holds the AniList identifier. The fields `title`, `aliases`, `year`, `type`, `genres`, `studios`, `minutes`, `episodes`, `status`, `origin`, `season`, `sources`, `picture` and `kind` describe the edition. The `sources` field counts metadata domains, excluding video servers. The `picture` field holds a URL validated against a pattern. The `tags` field lists themes and `words` holds a space-separated word set. The `members` field is the source's historical member count and contains no personal data.

The reviewed release contains 481 entries, including 369 TV titles, 78 movies and 34 ONAs. It covers 8,950 distinct words and 1,401 tags in 828,380 bytes. Ratings include 15 G, 2 PG, 292 PG-13, 106 R and 66 R+. Missing optional values include 3 AniList IDs, 4 studios, one duration, 16 origins and one premiere season. The resource represents missing data with zero, an empty list, `unknown` or `undefined`, depending on the field.
