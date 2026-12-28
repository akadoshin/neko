# Neko · Accounts and shared services

## One account for the household

1. On the device with your library, open **Profiles → Account & shared profiles** or **Preferences → General → Account and sync**. Choose **Create account** and give your profile a name. If you already have a single-profile account, choose **Enable shared profiles**. Your existing library becomes the first profile.
2. Choose **Show private key** and save it in a password manager. Open **Account profiles → Create profile**, enter the other person’s name and select an avatar. This creates an empty profile on the account and this device. Your active profile stays selected.
3. On the second device, open a local profile, choose **I already have a key**, enter the key and select **See profiles**. Choose the matching name and confirm **Link and merge**. If the name is missing, choose **Add my own profile** to keep the two libraries separate. Each account supports up to eight profiles.
4. If a second local profile already exists on your device, open it and choose **Join the account of …**. To bring over existing account profiles, choose **Account profiles → Bring missing profiles here**. This also retries a local import if a profile was created online but could not be added to the device.
5. Exit the player after watching. Keep Neko in the foreground until your changes sync. You can choose **Sync now** before switching devices.

**Share the key only with people you trust.** Profiles keep recommendations, lists and progress separate. Anyone with the key can access, modify or delete every profile on the account. For separate access rights, keep separate accounts. You can view the key on a linked device. If you lose both the key and access to all linked devices, the service cannot recover it. Keep a private export before reinstalling, changing the app's code signature or merging important libraries.

**Disconnect** unlinks the current profile and keeps local data. Deleting a local profile only affects that device. **Delete account** asks for confirmation and erases all server libraries, the profile directory and any pending invitation. Other devices retain their local copies and detect the deletion when they reconnect. If you lose a device, you can revoke access by deleting the account from a trusted device and creating a new account with a different key.

## Watch Together

A household shares one recovery key. Its profiles are separate identities within that trust boundary. A household member who knows the key can access every profile. Use a one-time friend link or code for another account. Opening a link fills the request form. Sending a request and approving it are separate actions. Neko never uploads an address book.

The authenticated `POST /v1/social` endpoint uses a per-profile scope and a random household handle. The server can read social data, including display names, avatars, relationships, shared titles, list changes, votes, suggested times and joint positions. Only a match reveals the other person's vote to you. Pinning and muting are personal. Each relationship has a separate list with up to 100 entries. An atomic revision check rejects stale reordering. Unlinking revokes access, cancels pending invitations and retires the list. Either person may already have saved a personal copy. Blocking also prevents new requests. Deleting the entire account removes its server-side relationships.

**Private pair.** Direct invitations last ten minutes. The native client wraps the room invitation using the two profile keys and authenticated encryption. Public keys come from Neko. The [two-person relay](Relay/README.md) forwards encrypted controls, chat and reactions. The social service separately stores a joint position for direct invitations. Use Invite household to let another household profile join, or Temporary room for a one-off session.

**One screen and groups.** A local guest can confirm on the host device. Their pending progress is applied when that profile opens. A remote companion can control a screen without opening a second video. Group and companion sessions use HTTPS. The server can read their controls, chat and reactions. Chat stays in memory and can disappear on a restart. The server stores a temporary room snapshot without chat. These rooms expire after ten minutes without activity. The host and guests need the app open for live control. Each remote video player obtains its own stream.

**History.** Each guest can decline progress in one-screen and group sessions. Playback intervals exclude gaps caused by seeking or buffering. A host may propose a past viewing, but the recipient must confirm or edit the interval. A bounded local ledger supports undo and protects later solo plays. Shared progress enters ordinary profile sync only when that profile saves it. Personal lists and viewing history are never copied into the friend directory. The shared picker ranks shared candidates locally.

## What syncs across devices

| Data | Behavior |
| --- | --- |
| My List, favorites, dismissals, genres and exclusions | The app merges these items and syncs subsequent removals. |
| Format, episode advancement and Crunchyroll priority | Linking applies the account settings to the device. |
| Episode progress, scenes and intros | These sync only when history is enabled. The most recent playback timestamp wins, even if you went back. |
| Learning from playback | The local learning preference applies. Watch time and the point where you stopped watching help personalize results when enabled. |
| Saved filters | Structured filters merge. Typed queries and studio filters stay on the device. |
| Profile name, avatar and color | The encrypted account directory stores these separately. Choose **Use my local name and avatar** to publish changes to your household. |
| Permissions, device settings, downloaded videos, chats, credentials and adult titles | These stay outside the shared library. |

The app works without an account and when the service is unavailable. It keeps pending changes in the local library. If you close the app immediately, changes may remain unsent. The copy can hold up to 1,100,000 bytes before encryption. When you exceed a limit, the app warns you and preserves your complete library.

## Architecture

| Component | Responsibility |
| --- | --- |
| [API](https://neko-api.akadoshingames.co/v1/health) | A Cloudflare Worker runs independently of the website, with fixed routes and rate limits. |
| Public catalog | Everyone uses the same compressible index. Edge caches store data by version. The device verifies the digest and revalidates with an ETag. |
| Trends and calendar | GitHub Actions generates two public feeds. Two independent objects retain the latest updates. Edge caches refresh at least every five minutes. |
| Private account | One SQLite-backed Durable Object per account stores independently versioned libraries, a profile directory and a temporary invitation. The device encrypts each payload. Private responses disable HTTP caching. |
| Watch Together | The account object delivers invitations. A different object for each two-person room coordinates encrypted messages. |
| Mac and iPhone | Keychain protects the key. The device handles library operations, search, personalization and merging changes. |
| Mika | [Mika’s backend](Deploy/Mika.md) selects the model and manages keys, usage and limits. Response caches are scoped to each profile. The account shares a daily allowance. The server and model can read online queries, which are separate from the encrypted sync copy. |

### Recommendations and search

Catalog preparation links each edition to aliases and related titles. It uses the project's multilingual Model2Vec vectors and combines similarity, tags, edition metadata and quality. When vectors are unavailable, it uses catalog signals. It deduplicates title families and keeps up to eight alternatives per edition. The [current catalog manifest](https://neko-api.akadoshingames.co/v1/catalog) lists coverage, date, size and SHA-256. The relationship count measures directed links. It does not count distinct titles. See [credits and licenses](https://neko-api.akadoshingames.co/v1/catalog/licenses).

With AI and online data enabled, the device can download the full graph. Autocomplete searches alternative names and suggests related works. Home gives a limited boost to titles that already qualify under the profile's preferences. The existing rules for tastes, dismissals and history still apply. Neko keeps individual keystrokes on the device and excludes private history from global model training. Separate settings govern external provider searches and remote AI requests.

The index is rebuilt when the source resources change and the API is deployed. The [Refresh schedule and trends](https://github.com/akadoshin/neko/actions/workflows/bulletins.yml) workflow updates the feeds separately. It runs on a twice-hourly schedule, though runs may start late. It requests only two fixed public views from AniList, extracts a bounded set of fields and discards responses ineligible for storage. After two hours without a valid feed, the client can query the source directly if its permissions allow. This refresh leaves the vectors and directory coverage unchanged.

### Sync and privacy

The client generates a random 256-bit key with CryptoKit. HKDF derives distinct keys for authorization, the directory, profile libraries and household invitations. The authenticated data includes the revision. The recovery key stays off the server. The storage identifier comes from a digest of the authentication secret. Linked devices have equal authority. The API uses HTTPS and disallows browser-based sign-in.

For encrypted account backups, the server sees request frequency, opaque identifiers, revisions and payload sizes. The hosting provider processes the connecting IP address and may retain technical data or recovery copies under its policies. Worker traces and invocation logs are disabled. Deleting the active copy leaves other devices untouched. The provider may retain backups for a time after deletion.

The app compares the last accepted baseline with the local and remote states. The server checks the revision and saves changes in one atomic operation. A conflict returns HTTP 409. The client fetches the latest state and merges again, with up to three attempts per round. It increases the delay between attempts on unstable networks. The app batches closely spaced changes and checks for updates roughly every 150 seconds in the foreground. It avoids competing with playback or interrupting edits. Progress timestamps depend on each device's clock.

### Account API

The native app sends a derived bearer credential to `/v1/account` over HTTPS. `POST` creates an empty root at revision zero. Older clients keep using that original library. Newer clients also use `X-Neko-Profile: directory` for the roster and a separately derived 43-character base64url identifier for each additional library. The server echoes this header on successful scoped reads and writes, including HTTP 304. The app checks the echo before writing to prevent a legacy server from treating a profile request as a root update.

Each slot accepts a conditional `GET` and a revision-checked `PUT`. A new slot on an existing account starts with a null box at revision zero. The service allows up to eight extra slots per account, in addition to the root and directory. The app limits the directory to eight members including the original profile. The Worker limits each encoded library to 1,500,000 bytes and the encoded directory to 32,768 bytes.

Only the root accepts `POST` and `DELETE`. Once a directory or extra slot exists, deletion also requires `X-Neko-Household: all`. A legacy client that tries to delete a shared account receives HTTP 409. The explicit acknowledgement protects against accidental deletion. It grants no extra privileges.

### Invitations and room transport

- The authenticated `/v1/duo/invite` endpoint accepts one encrypted invitation per account. A WebSocket sends the current record on connection and updates when it changes. The app checks the intended audience, dismissals and expiration locally. HTTPS `GET` provides a fallback if upgrades fail. A record contains an opaque invitation ID, the encrypted box and a Unix expiration time in seconds. An empty mailbox returns `{"id":null}`.
- `PUT` accepts a 32-character lowercase hexadecimal ID and a base64 box of up to 8,192 bytes. An identical retry preserves the original ten-minute deadline. A different active invitation or conflicting payload returns HTTP 409. `DELETE` requires the matching ID so an old client cannot withdraw a newer invitation. Reads filter expired data even if the [cleanup alarm](https://developers.cloudflare.com/durable-objects/api/alarms/) runs late.
- The account allows eight simultaneous read-only invitation streams. Deleting the account closes these streams. Already paired rooms operate independently. For each room, the managed WebSocket at `/v1/duo` accepts two clients with the same random `X-Neko-Room` header and rejects account credentials. The relay sees the room identifier, timing and message sizes. The invitation key stays with the clients.
- Both channels use [WebSocket hibernation](https://developers.cloudflare.com/durable-objects/best-practices/websockets/). Connections can survive eviction of an idle object from memory. A room waits up to ten minutes for a peer, lasts up to eight hours after pairing and closes when either peer disconnects. The Worker forwards binary messages of 1 to 12,288 bytes. Each sender has a burst of 48 messages and 96 KiB, refilling at 16 messages and 32 KiB per second. The relay stores no message history.

The [edge limits](Deploy/api.jsonc) apply per minute and per Cloudflare location. The overall ceiling is 180 requests per IP address. The following limits also apply.

| Scope | Requests per minute |
| --- | --- |
| IP address | 8 account creations and 20 room connections |
| Account | 25 sync writes across all profiles |
| Account invitations | 72 reads, 16 writes and 20 connection attempts |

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
zsh Tests/Atlas.command
bash Tests/Account/run.sh
Tests/DuoHousehold/run.sh
Tests/Together/run.sh
node --test Tests/SharedProgress.test.cjs Tests/Social.test.cjs Deploy/tests/{social,watch,watch-integration}.test.mjs
NEKO_DUO_TEST_RELAY=ws://127.0.0.1:8753/v1/duo Tests/DuoRoom/run.sh
```

The last four tests require macOS and the Xcode tools. The household test runs two native room clients against the local Worker. It verifies delivery, joining and playback synchronization. Server integration tests create temporary accounts and delete them afterward. The HTTP and Swift suites share rate limits. Give account creation a minute to reset between the two suites or start a separate local Worker. The HTTP tests accept a loopback origin via `NEKO_TEST_API`. Set `NEKO_ACCOUNT_TEST_PORT` for a different Swift test port. In development, the feeds query their public source when no publisher is configured. Never use a real account key for tests.

### Self-hosting

- Update the domain, Worker name and rate limit namespaces in `Deploy/api.jsonc`. Change the API endpoints in `Sources/Together.swift`, `Sources/Account.swift`, `Sources/DuoRoom.swift`, `Sources/Atlas.swift`, `Sources/Editorial.swift`, `Deploy/refresh.mjs` and the relevant tests. Preserve object migrations when updating an existing service. The `neko-3` migration adds `DuoRoom` without replacing the account objects. Deploy the API before releasing household clients.
- Update the allowed repository in `.github/workflows/bulletins.yml` and enable Actions. Generate a random 32-byte publisher credential encoded as unpadded base64url. Store it as the `NEKO_BULLETIN` secret in both the repository and the Worker. Keep it out of source code, the app, process arguments and distributed files.
- In `Deploy`, review the output of `npm run api:check` and deploy to your Cloudflare account with `npm run api:deploy`. Use the interactive prompt in `npx wrangler secret put NEKO_BULLETIN -c api.jsonc` to set the Worker secret. Run the feed workflow manually and check both views. The publisher credential grants access only to those two feeds.
- Monitor [Durable Objects quotas](https://developers.cloudflare.com/durable-objects/platform/pricing/), [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) and scheduled workflow failures. [Per-location rate limits](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) help absorb spikes. They do not enforce a global quota. The service has had no large-scale capacity test and offers no availability guarantee.

### Design references

- [Durable Objects transactional storage](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/)
- [Cloudflare Workers Cache API](https://developers.cloudflare.com/workers/runtime-apis/cache/)
- [Apple CryptoKit](https://developer.apple.com/documentation/cryptokit/aes/gcm) and [Keychain protection](https://developer.apple.com/documentation/security/ksecattraccessiblewhenunlockedthisdeviceonly)
- [AniList data terms of use](https://docs.anilist.co/guide/terms-of-use)
