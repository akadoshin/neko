# English plot term index

This index uses words from English synopses to search for works. It derives from [Sajid's Anime Dataset 2023 (dbdmobile), Kaggle version 5](https://www.kaggle.com/datasets/dbdmobile/myanimelist-dataset/versions/5), which collects MyAnimeList information. Verification confirmed that `anime-dataset-2023.csv` from the Kaggle package and the [copy in himedesu04/Animes](https://huggingface.co/datasets/himedesu04/Animes/blob/main/anime-dataset-2023.csv) share the same SHA-256 hash.

Neko identifiers and the tags in `story-tags.js` derive from [manami-project's anime-offline-database, release 2026-27](https://github.com/manami-project/anime-offline-database/releases/tag/2026-27). These derived databases are available under the Open Database License 1.0 (ODbL) and their contents under the Database Contents License 1.0 (DbCL). See [NekoIndex.LICENSE](../Resources/NekoIndex.LICENSE) for attribution and the full license texts.

## Reproducing the build

At the source root, with the matching release of `Resources/NekoIndex.sqlite` and `Resources/story-tags.js` installed, use Python 3 and a local CSV copy to run the following.

```sh
set -eu
source_csv=/path/to/anime-dataset-2023.csv
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
python3 -B Tools/StoryTerms.py "$source_csv" "$temp/story-terms.js"
node --check "$temp/story-terms.js"
cmp "$temp/story-terms.js" Resources/story-terms.js
```

The generator checks the CSV's SHA-256 hash, `60fbcd6772f0bdad1bad1824486a6a87d0df1e69a6323f8d9eca6c8bc7218115`. If the release changes, inspect fields, coverage and vocabulary before updating the hash. Omitting the last argument rebuilds the app resource directly. The reference version of that resource has hash `57a26207d88f2012fbfdf704106f86937ec7ea9c3770a42287a201302fe65263`.

## Matching and content criteria

1. The work must exist in the [StoryTags](StoryTags.py) data. It also requires a verified facts row with at least two links and the same MAL identifier, start year and exact format. TV, ONA and movie count as distinct types. The generator drops ambiguous matches, missing dates and premiere season discrepancies. A similar title alone cannot establish a match.
2. The work must have aired or be airing. The base `RATINGS` set includes G, PG, PG-13 and R for violence or language. For terms and counts only, `LEXICAL_RATINGS` adds `R+ - Mild Nudity` if the listing has no adult flag and the synopsis passes all term filters. The multilingual selection keeps the base set. The generator excludes Rx, unknown ratings, adult listings and explicit markers in metadata or descriptions. It applies the shared StoryTags filters and removes additional sensitive terms. This index does not govern player access.
3. The generator removes attributions, links, tags, bibliographic references and filler text. It folds accents, splits out Latin-script words of two to thirty letters and filters out function words and overly frequent terms. Character names can support retrieval, as can places, objects and actions.
4. Each entry retains 4 to 96 distinct terms. For long documents, words with lower document frequency in the base collection take priority, with alphabetical order breaking ties. Output sets are sorted alphabetically. They omit repetitions, punctuation, positions, phrases, full text, images and links. Neko's reader handles lemmatization and query scoring.

## Contract and coverage

`globalThis.NekoStoryTerms()` returns pairs of a numeric Neko identifier and a string of space-separated lowercase words. Identifiers are sorted and unique. The 24,905 CSV rows produced 8,326 documents, 34,488 distinct terms and 295,763 relationships. The median is 30 terms per document. The resource occupies 2,265,999 bytes.

| Format | Documents |
| --- | ---: |
| TV | 3,754 |
| Movie | 2,718 |
| ONA | 1,854 |

The union with 2,439 Spanish listings contains 8,959 identifiers. Of these, 1,806 appear in both datasets and 6,520 come only from the English index. A query can match an incidental term. Check names, theme presence and semantic similarity against the requested edition. Missing synopses or series released after the snapshot may require other sources.

## Historical member counts

`Resources/story-prior.js` also derives from Sajid's Anime Dataset 2023 (dbdmobile), under the licenses and attribution above. `globalThis.NekoStoryPrior()` returns 10,823 pairs of a Neko identifier and the positive integer from the public `Members` field. The pairs are sorted by identifier and occupy 134,896 bytes. The resource contains aggregate counts only.

Generation reuses the CSV hash, StoryTags release and match by MAL, format and premiere year. The same rating and content exclusions apply. Synopses are optional for the base collection. The 149 R+ additions require an edition in the term index. Of the 8,326 term documents, 8,316 have this signal and the remaining ten have zero in the source.

Historical counts can break ties between hypotheses with existing support. They measure neither quality, current activity nor individual preferences. Works released after the cutoff or missing a valid count should incur no penalty for that absence.

```sh
set -eu
source_csv=/path/to/anime-dataset-2023.csv
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
python3 -B Tools/StoryPrior.py "$source_csv" "$temp/story-prior.js"
node --check "$temp/story-prior.js"
cmp "$temp/story-prior.js" Resources/story-prior.js
```

The SHA-256 hash of this dataset is `85853a58efcb871a2836d673286bd0661d3bf911bb970c1e675c558a3508bd93`.
