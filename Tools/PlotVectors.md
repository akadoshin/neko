# Semantic plot retrieval in Spanish

Mika searches by meaning across synopses from JKAnime's public directories. The index release matches the one used for [lexical clues](Clues.md). The derived data uses Neko's canonical identifiers and the 2,439 synopses that passed the format, edition and provenance filters in `plot_words.py`. See [NekoIndex.LICENSE](../Resources/NekoIndex.LICENSE) for metadata credits.

## Preparation

Run these commands from the Neko source root on macOS with the Xcode tools installed. Use the same listings from `animes1` through `animes119` and `peliculas1` through `peliculas16` as for `plot-words.js`. Keep the temporary corpus outside the app.

```sh
set -eu
umask 077
pages=/path/to/listings
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
python3 -B Tools/plot_words.py "$pages" --corpus "$temp/corpus.json"
xcrun swiftc -O -swift-version 5 -target arm64-apple-macos14.0 -parse-as-library Tools/PlotVectors.swift -o "$temp/vectorize"
"$temp/vectorize" "$temp/corpus.json" "$temp/NekoPlots.bin"
shasum -a 256 "$temp/NekoPlots.bin"
cmp Resources/NekoPlots.bin "$temp/NekoPlots.bin"
```

The `--corpus` option checks the entire lexical projection before exporting the source synopses. It stops if the edition changes or the target already exists. Normal mode still generates `Resources/plot-words.js`. When refreshing the catalog, rebuild the lexical data first, verify matches and replace the binary and index in the same build.

## Data and computation

- `Tools/PlotVectors.swift` uses the Spanish sentence model from Natural Language. It quantizes each vector using its maximum absolute value to produce 640 signed eight-bit integers. The file contains 1,570,740 bytes. Its 24-byte header includes the ASCII signature `NEKOPLT1` and four little-endian UInt32 values for the database date in YYYYMMDD format, model revision, dimension count and row count. Each row holds a UInt32 identifier and its components. The file excludes full text, and its preparation uses no profile messages or preferences.
- `Sources/PlotVectors.swift` loads the matrix on the first query. It validates the size, local model revision, dimension and identifier order. If supplied, it compares `indexDate` with the SQLite date. Other search routes remain available if the file is missing, the revision is incompatible or the structure is inconsistent. Calling `release()` frees the matrix and allows it to reload. The actor handling index queries uses this instance.
- The semantic search text omits standard request phrases at the beginning and end. This keeps the question wording from outweighing brief clues. The conversation text stays intact.
- Unit-length rows allow cosine calculation. To reduce the influence of frequent directions, the engine estimates the mean and scatter of the corpus rows at load time. Given centered matrix X and Cholesky factor L of XᵀX + 0.01 I, it projects both the rows and the centered query with L⁻¹ and normalizes them again. The score averages the original cosine and the projected cosine. Regularization limits the influence of directions with near-zero variance. If projection fails, the original cosine remains available. The transformation uses the public corpus and leaves Apple's model weights unchanged.
- The result is a list of identifier and similarity pairs. Similarity supports candidate retrieval and does not represent a probability of success. Check the decision against titles, tags, format, year and synopsis clues. A vector alone cannot establish playback availability.

## Comparing retrieval methods

In a local test of 180 queries, 152 had an expected title matching a work in the corpus. The test inspected the rank of the first valid title before any further checks. The table measures semantic retrieval only. All variants used the same development sample, which cannot estimate accuracy for new users.

| Variant | First place | Top 24 |
| --- | ---: | ---: |
| Full-message cosine | 6 | 35 |
| Description cosine | 19 | 68 |
| Description with both cosines | 50 | 96 |

The short phrase from the screenshot, with or without the final question, ranked the 1998 edition of *Serial Experiments Lain* first. The top three similarities were 0.4240, 0.3795 and 0.3778. A description of a notebook that kills anyone whose name is written in it scored 0.4831 for a different story. A fixed similarity threshold is therefore insufficient.

With the optimized executable, the first diagnostic query took 56 ms and subsequent queries had a median of 4 ms on the test machine. These timings include local computation across all 2,439 rows. Dialogue, planning and network activity are measured separately.
