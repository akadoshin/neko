# Neko · Accounts and shared services

## Pick up on iPhone where you left off on Mac

1. On the device that already has your library, open **Preferences → General → Account and sync** or **My journal → Sync**.
2. Create an account for the active profile. When setup finishes, choose **Show private key** and save the key in a password manager. Anyone with the key can access, modify or delete the account.
3. On the other device, select the destination profile. Use a new profile to keep two libraries separate. Choose **I already have a key**, enter your key and select **Link and merge**. Use a separate account for each profile.
4. After an episode ends, exit the player. Keep the app in the foreground until the sync finishes. You can use **Sync now** on both devices to check the time of the last change before switching screens.

Each profile has an independent account. The key is unrelated to your name or email address. You can view it on any device still linked to the account. If you lose both the key and access to all linked devices, the service cannot recover it. Keep a separate private export before reinstalling the app, changing its code signature or merging libraries you care about.

**Disconnect** unlinks the device and keeps your local data. To **delete the account**, select **Delete account** in the same section and confirm. This removes the active server copy. Other devices keep their local copies and detect the deletion when they reconnect. Deleting a profile in the profile picker only affects that device. If you lose a device, you can revoke access by deleting the account from a trusted device and creating a new account with a different key.

### What syncs across devices

| Data | Behavior |
| --- | --- |
| My List, favorites, dismissals, genres and exclusions | The app merges these items and syncs subsequent removals. |
| Format, episode advancement and Crunchyroll priority | Linking applies the account settings to the device. |
| Episode progress, scenes and intros | These sync only when history is enabled. The most recent playback timestamp wins, even if you went back. |
| Learning from playback | The local learning preference applies. Watch time and the point where you stopped watching help personalize results when enabled. |
| Saved filters | Structured filters merge. Typed queries and studio filters stay on the device. |
| Name, avatar, permissions, device settings, downloaded videos, chats, credentials and adult titles | The shared copy excludes these items. |

The app works without an account and when the service is unavailable. It keeps pending changes in the local library. If you close the app immediately, changes may remain unsent. The copy can hold up to 1,100,000 bytes before encryption. When you exceed a limit, the app warns you and preserves your complete library.

## Architecture

| Component | Responsibility |
| --- | --- |
| [API](https://neko-api.akadoshingames.co/v1/health) | A Cloudflare Worker runs independently of the website, with fixed routes and rate limits. |
| Public catalog | Everyone uses the same compressible index. Edge caches store data by version. The device verifies the digest and revalidates with an ETag. |
| Trends and calendar | GitHub Actions generates two public feeds. Two independent objects retain the latest updates. Edge caches refresh at least every five minutes. |
| Private account | One SQLite-backed Durable Object per account stores only the version and latest encrypted copy. Private responses disable HTTP caching. |
| Mac and iPhone | Keychain protects the key. The device handles library operations, search, personalization and merging changes. |
| Mika | [Mika’s backend](Deploy/Mika.md) selects the model and manages keys, usage and limits. Responses are isolated by account or guest profile. The server and model can read online queries, which are separate from the encrypted sync copy. |

### Recommendations and search

Catalog preparation links each edition to aliases and related titles. It uses the project's multilingual Model2Vec vectors and combines similarity, tags, edition metadata and quality. When vectors are unavailable, it uses catalog signals. It deduplicates title families and keeps up to eight alternatives per edition. The [current catalog manifest](https://neko-api.akadoshingames.co/v1/catalog) lists coverage, date, size and SHA-256. The relationship count measures directed links. It does not count distinct titles. See [credits and licenses](https://neko-api.akadoshingames.co/v1/catalog/licenses).

With AI and online data enabled, the device can download the full graph. Autocomplete searches alternative names and suggests related works. Home gives a limited boost to titles that already qualify under the profile's preferences. The existing rules for tastes, dismissals and history still apply. Neko keeps individual keystrokes on the device and excludes private history from global model training. Separate settings govern external provider searches and remote AI requests.

The index is rebuilt when the source resources change and the API is deployed. The [Refresh schedule and trends](https://github.com/akadoshin/neko/actions/workflows/bulletins.yml) workflow updates the feeds separately. It runs on a twice-hourly schedule, though runs may start late. It requests only two fixed public views from AniList, extracts a bounded set of fields and discards responses ineligible for storage. After two hours without a valid feed, the client can query the source directly if its permissions allow. This refresh leaves the vectors and directory coverage unchanged.

### Sync and privacy

The client generates a random 256-bit key with CryptoKit. HKDF derives an authentication secret and a separate AES-GCM key. The authenticated data includes the revision. The recovery key stays off the server. The storage identifier comes from a digest of the authentication secret. Linked devices have equal authority. The API uses HTTPS and disallows browser-based sign-in.

The server sees request frequency, the revision and the size of the copy. The hosting provider processes the connecting IP address and may retain technical data or recovery copies under its policies. Worker traces and invocation logs are disabled. Deleting the active copy leaves other devices untouched. The provider may retain backups for a time after deletion.

The app compares the last accepted baseline with the local and remote states. The server checks the revision and saves changes in one atomic operation. A conflict returns HTTP 409. The client fetches the latest state and merges again, with up to three attempts per round. It increases the delay between attempts on unstable networks. The app batches closely spaced changes and checks for updates roughly every 150 seconds in the foreground. It avoids competing with playback or interrupting edits. Progress timestamps depend on each device's clock.

## Run and operate the service

Use Node.js 22, Python 3 with NumPy and the project dependencies. Start the first terminal at the repository root.

```sh
cd Deploy
npm ci
npm run api:build
npm run api:dev
```

In another terminal, run the checks from the repository root against the development server on port 8753.

```sh
npm --prefix Deploy run api:test
node --test Tests/*.test.cjs Tools/editorial.test.mjs
bash Tests/Account/run.sh
zsh Tests/Atlas.command
```

The last two tests require macOS and the Xcode tools. Server integration tests create temporary accounts and delete them afterward. In development, the feeds query their public source when no publisher is configured. Never use a real account key for tests.

### Self-hosting

- Update the domain, Worker name and rate limit namespaces in `Deploy/api.jsonc`. Change the API endpoints in `Sources/Account.swift`, `Sources/Atlas.swift`, `Sources/Editorial.swift`, `Deploy/refresh.mjs` and the relevant tests. Preserve object migrations when updating an existing service.
- Update the allowed repository in `.github/workflows/bulletins.yml` and enable Actions. Generate a random 32-byte publisher credential encoded as unpadded base64url. Store it as the `NEKO_BULLETIN` secret in both the repository and the Worker. Keep it out of source code, the app, process arguments and distributed files.
- In `Deploy`, review the output of `npm run api:check` and deploy to your Cloudflare account with `npm run api:deploy`. Use the interactive prompt in `npx wrangler secret put NEKO_BULLETIN -c api.jsonc` to set the Worker secret. Run the feed workflow manually and check both views. The publisher credential grants access only to those two feeds.
- Monitor [Durable Objects quotas](https://developers.cloudflare.com/durable-objects/platform/pricing/), [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) and scheduled workflow failures. [Per-location rate limits](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) help absorb spikes. They do not enforce a global quota. The service has had no large-scale capacity test and offers no availability guarantee.

### Design references

- [Durable Objects transactional storage](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/)
- [Cloudflare Workers Cache API](https://developers.cloudflare.com/workers/runtime-apis/cache/)
- [Apple CryptoKit](https://developer.apple.com/documentation/cryptokit/aes/gcm) and [Keychain protection](https://developer.apple.com/documentation/security/ksecattraccessiblewhenunlockedthisdeviceonly)
- [AniList data terms of use](https://docs.anilist.co/guide/terms-of-use)
