# Neko's optional editorial index

**For maintainers only.** This batch tool runs independently of [Mika in the app](../Mika.md). External calls from the tool are billed to the operator's account and fall outside the [service budget](../Deploy/Mika.md). Neko users never need to run it.

This tool processes general-audience anime listings. It generates a short sentence about each work's appeal and selects up to four themes from Neko's vocabulary. It helps evaluate whether a second reading of synopses adds value to the Mac's analysis. The app works without the file.

Run the process in a terminal with Node.js 22 or later. It requires no package installation or server. The examples start from the project directory containing `Tools` and `Resources`. Keep those directories together because the vocabulary comes from `Resources/taste.js`.

## 1. Test without charges

```sh
node Tools/editorial.mjs --input Tools/example.json --output ./Editorial.json --limit 2
node --test Tools/editorial.test.mjs
```

The first command estimates the workload without reading keys, connecting to the network or writing to disk. The second uses fictional data, simulated responses from both providers and temporary files. The sample's invented titles should have no real catalog matches.

## 2. Prepare the input

Create `entries.json` from the [example](example.json). Use public descriptions or your own descriptions that you have permission to process. The file must be UTF-8, up to 1 MB and contain 1 to 300 records. Each object has exactly these fields.

| Field | Value |
| --- | --- |
| `title` | Catalog title, 1 to 180 characters |
| `year` | Integer year from 1900 through next year |
| `type` | `serie` or `película`. Also accepts TV and Movie |
| `summary` | Plain-text synopsis of 30 to 1,800 characters on one line |
| `genres` | List of 1 to 14 genres, up to 50 characters each |

The program rejects extra fields, possible personal data, links and certain credential patterns. It drops listings with explicit adult-content markers. These heuristic filters still require human review. Keep history, conversations, account data, adult material and user comments out of the input. The program reads only the specified listings and index. It extracts no information from Atlas, Neko or macOS preferences.

## 3. Evaluate a provider

Choose a model that supports structured outputs and set its ID in the `NEKO_MODEL` environment variable. First try a dry run with the same arguments you would use in production.

```sh
node Tools/editorial.mjs --input entries.json --output ./Editorial.json \
  --provider openai --model "$NEKO_MODEL" --limit 1
```

Select the provider explicitly. For OpenAI, use `--provider openai` and supply `OPENAI_API_KEY` through the process environment. For Anthropic, use `--provider anthropic` and `ANTHROPIC_API_KEY`. Configure credentials only on the processing machine through your secrets manager. Keep them out of code, the app, chat, command lines and JSON.

**The following example sends network traffic and may incur charges.** Choose a provider and add `--send` only after reviewing the input. Start with one listing.

```sh
node Tools/editorial.mjs --input entries.json --output ./Editorial.json \
  --provider anthropic --model "$NEKO_MODEL" --limit 1 --send
```

Each listing generates at most one individual request per run. The mandatory limit of 1 to 20 caps the number of calls without setting a monetary ceiling. The batch processes entries serially and stops at the first network error, refusal or invalid output. It makes no automatic retries. Failed or incomplete calls may be billable. Each request limits generation to 1,024 tokens. Cost depends on the provider, model, input text, instructions, schema and output. Check [OpenAI pricing](https://developers.openai.com/api/docs/pricing) or [Anthropic pricing](https://platform.claude.com/docs/en/about-claude/pricing) and set account usage controls before expanding the batch.

- **OpenAI** uses [Responses with structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs), `text.format`, a strict schema and `store: false`. This setting does not guarantee zero retention. See the [API data controls](https://developers.openai.com/api/docs/guides/your-data).
- **Anthropic** uses [Messages](https://platform.claude.com/docs/en/api/messages/create), [version 2026-10-21](https://platform.claude.com/docs/en/api/migration-2026-10-21) and [output_config.format](https://platform.claude.com/docs/en/build-with-claude/structured-outputs). Check the [account retention terms](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention).

In both cases, each request sends instructions, vocabulary and one public listing. Tools and web search stay disabled. Models can make mistakes even with valid JSON. Neko 7.4 verified live calls with a public Frieren listing using `gpt-5.4-nano` and `claude-haiku-5-5` separately. Both returned HTTP 200. The `respuestas` report shows the actual model, tokens, elapsed time and a shortened reference when available from the provider. The index retains the requested model to recognize repeat queries.

To verify live calls, run the command with `--send`, one authorized listing and a fresh output path for each provider. Repeat the exact same command. With the listing unchanged, the report should show `cached` equal to 1 and `calls` equal to 0. The [managed service test](../Deploy/Mika.md#self-hosting-and-verification) runs separately using the same type of structured output.

## 4. Review and integrate the index

The index has `version` set to 1 and an `items` list. Each result includes `title`, `year`, `type`, `themes`, `line`, `provider`, `model` and `fingerprint`. The sentence contains 15 to 180 characters. If evidence is missing, the model may return an empty theme list and an empty sentence. Neko skips those entries and the process remembers the abstention. The output discards the original synopsis, full responses and credentials.

The index identifies works by title, year and format. Each combination appears once. The SHA-256 fingerprint accounts for the normalized listing, instructions, schema, analysis version, provider and model. Repeating a command processes only new or changed entries. The index supports up to 300 records and 1 MB. Assign each model a different output file to compare models without overwriting previous analyses.

The process replaces the file atomically after each valid entry. If it stops, earlier results remain available. A `.lock` file prevents simultaneous writers. If a forced exit leaves a lock, check that no other process is running before removing it.

Before publishing, the tool checks the synopsis and genres for evidence of two themes that produced false positives, “Vida escolar” and “Viajes en el tiempo”. It drops unsupported tags and skips the entire reading if the sentence also makes either unsupported claim. With `--send`, the same filter applies to matching local cache entries without calling the API again. The report counts removed tags in `temasDescartados`. The filter uses text patterns and may miss a theme expressed differently.

Review editorial quality before using the index. Check the accuracy of the synopsis interpretation, spoilers, unsupported tags and matches across seasons. Compare recommendations for the same profiles with and without the index, independently of its production cost. Saved titles and viewing sessions resumed several days later can help measure its usefulness. An early exit due to network failure should not count as rejection.

To try the reviewed index on this Mac, place it at `~/Library/Application Support/Neko/Editorial.json` and reopen Neko. Keep a backup before replacing an existing index. When AI assistance is enabled, the app matches by title, year and format. To remove the test, move the file away and restart the app. You can generate the index on another machine and transfer it after review. The desktop app needs no provider keys.
