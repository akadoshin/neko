# Multilingual retrieval using synopses and tags

[Multilingual.swift](../Sources/Multilingual.swift) finds works by measuring the similarity between a question in Spanish and vectors for English synopses and tags. This signal helps identify candidates. Thematic similarity alone can confuse works and editions. Callers must check the clues and allow for missing data.

## Reproducing the build

The original build used Python 3.14, NumPy 2.4.2, tokenizers 0.22.2 and safetensors 0.8.0 on macOS arm64. Start at the project root with `Resources/NekoIndex.sqlite` and `Resources/story-tags.js` from the same release. Prepare these local inputs.

* [Minish Lab's potion-multilingual-128M](https://huggingface.co/minishlab/potion-multilingual-128M/tree/73908c3438cf03b6a01bcb9611d62b23d0726f08) supplies `model.safetensors` and `tokenizer.json`.
* [Hermit Dave's FrequencyWords, Spanish from OpenSubtitles 2018](https://github.com/hermitdave/FrequencyWords/blob/master/content/2018/es/es_50k.txt) supplies `es_50k.txt`.
* [Sajid's Anime Dataset 2023, version 5](https://www.kaggle.com/datasets/dbdmobile/myanimelist-dataset/versions/5) supplies `anime-dataset-2023.csv`. The [copy by himedesu04](https://huggingface.co/datasets/himedesu04/Animes/blob/203237067069bc1bf1b6399947f3d6d0c3d08efc/anime-dataset-2023.csv) is identical.

```sh
set -eu
src=/path/to/inputs
tmp=$(mktemp -d)
python3 -B Tools/Multilingual.py "$src/model.safetensors" "$src/tokenizer.json" \
  "$src/es_50k.txt" "$src/anime-dataset-2023.csv" "$tmp/NekoMulti.bin"
cmp "$tmp/NekoMulti.bin" Resources/NekoMulti.bin
```

The generator checks all four SHA-256 hashes before encoding any text. The final argument specifies a temporary output path. Without it, the generator writes to `Resources/NekoMulti.bin`. The reviewed July 4, 2026 output contains 9,957,665 bytes and has SHA-256 `ab0f6c63502df007eb32998d9b12580c520aeb9f7aeff423542e1d9d5cd7b05b`. Rebuilding in the stated environment produced a byte-for-byte match. Rounding may vary across numerical implementations.

Include [NekoMulti.LICENSE](../Resources/NekoMulti.LICENSE) and [NekoIndex.LICENSE](../Resources/NekoIndex.LICENSE) with any distribution of the resource. Each component retains its license. The weights use MIT, the subword selection uses CC BY-SA 4.0 and the derived works table uses ODbL 1.0 with DbCL 1.0.

## Contents and operation

* **Query vocabulary.** The generator segments a general Spanish word list with the original tokenizer, adds basic symbols and characters and keeps up to 34,500 pieces. This revision has 29,015. The generator uses no evaluation questions, profiles, history or examples tied to individual works.
* **Works.** [StoryTerms](StoryTerms.md) restricts selection to editions verified by MAL ID, format and year, with two or more sources and an accepted audience rating. Shared filters exclude adult listings and explicit content. After further cleanup, a description must contain at least 65 characters. This leaves 7,620 works. A work may be missing because of outdated sources, insufficient data or filter restrictions.
* **Vectors.** Using the full model vocabulary, the generator sums piece representations and normalizes the synopsis and tags separately. It stores the synopsis plus 0.35 times the tags. Each row uses its own quantization scale, the maximum absolute value divided by 127. The app needs only the Spanish selection and the precomputed matrix. The binary omits synopsis text.
* **Queries.** Swift applies NFKC normalization, converts to lowercase, separates ASCII punctuation and marks spaces with U+2581. Unigram segmentation uses dynamic programming to choose the sequence with the greatest log likelihood. It skips unsupported characters. The vector sum is normalized and Accelerate computes dot products with the matrix divided by 1.35. The score approximates a weighted mean of cosine similarities. Rare words can segment differently from the full model.
* **Lifecycle.** The owner serializes queries. The first call opens the file and expands the works matrix to Float32. Calling `release()` frees the index and allows it to reload. A missing file, catalog date mismatch or failed structural check returns zero candidates.

## NEKOMUL1 format

Numeric fields use little-endian byte order with no padding between fields.

| Section | Fields in order |
| --- | --- |
| Header | 8 ASCII bytes NEKOMUL1, YYYYMMDD date, dimension 256, piece count and work count as UInt32 |
| Per piece | UTF-8 length as UInt8, log likelihood and scale as Float32, UTF-8 bytes and 256 Int8 values |
| Per work | Neko identifier as UInt32 in ascending order, scale as Float32 and 256 Int8 values |

## Testing the reader in isolation

Across 34 independent descriptions with known targets, the mixed representation ranked the correct title first in 6 cases, in the top 5 in 14 and in the top 20 in 17. With the same reader, the same works and only the synopsis, the counts were 3, 8 and 14. These figures measure candidate retrieval before combining the rest of Mika's signals. The sample is too small to estimate the assistant's overall accuracy.
