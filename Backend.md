# Neko · Accounts and shared services

## One account for the household

Choose the connection that fits what you want to do.

| Goal | Where to start | What you confirm |
| --- | --- | --- |
| Sync your Mac and iPhone | **My account & devices → Connect this device** | Eight-character code, six matching digits and approval on a connected device |
| Share lists with a separate account | **Friends → Add a friend** | 10-character friend ID or link, then a request the recipient accepts |
| Watch once without an account | **Watch together → Create private room** | A private invitation the guest reviews before selecting **Join room** |

### Set up and connect a device

1. On the device with your library, open **Profiles → My account & devices** or **Preferences → General → Account and sync**. Select **Create my account**, review your name and choose **Create and sync**. An existing single-profile account can choose **Enable shared profiles**.
2. On the new device, choose **Connect this device**. It displays an eight-character code, a QR and **Copy link**. They represent the same five-minute request. Keep both apps open.
3. On the connected device, open **Connect another device**. Enter the code or paste the link and choose **Compare numbers**. You can scan the QR with a connected iPhone’s Camera or use **Read QR from image**.
4. Compare the six digits on the two screens. Approve **only your own device** with **Numbers match · Approve**. If the digits differ, cancel on both devices. Start again with a new code after expiry.
5. On the new device, select your profile and choose **Sync this profile**. If your local profile has data, review **Link and merge**. It merges lists and uses the most recent progress. Cancel if the local data belongs to someone else. Opening a link, entering a code or scanning a QR never approves a device on its own.

### Profiles and access

Only the chosen profile appears on the new device at first. **An approved device can access the entire account**, including adding other profiles and deleting the account. Use separate accounts and Friends when people need independent access.

- **Profiles on this account → Create profile** adds an empty library to the account and current device. Your active profile stays selected. Up to eight people can have separate profiles.
- **Add to this device** imports just the selected profile. **Add all to this device** appears when several profiles are missing. Anyone using Neko on the device can switch between its local profiles.
- To connect an existing local profile on a shared device, switch to it and choose **Use [name]’s account**. Select the matching profile or choose **Add my own profile** for a separate library.
- **Sync and recovery → Sync now** sends pending changes. Exit the player and keep Neko in the foreground until sync finishes.

### Primary profile and local reset

Open **Profiles → Change primary** and select a viewer. The star marks this device’s primary profile. The checkmark marks the current viewer. The choice takes effect on the next launch and leaves each account, member ID and library in place. **When Neko opens → Last used** keeps the most recent viewer instead. Other devices can use different defaults.

- **Edit profiles → Reset profile** keeps the display name and appearance, disconnects the local account link and restarts onboarding with an empty library. You can reset the only profile on the device.
- **Edit profiles → Delete profile** removes the local viewer. Select a different primary before removing the current primary. Removing the active viewer switches to the primary.
- **Reset Neko on this device** shows all affected profiles and asks you to type **RESET** in English or **BORRAR** in Spanish. It clears local profiles, preferences, chats, saved lists, progress and Neko-managed downloads. It creates one empty profile. Public catalog caches, update settings and the installation quota identifier remain in place.

Before disconnecting, save a recovery key or verify access on another device. Local reset leaves the cloud account and other installations intact. Signing back in can restore synchronized items. If Keychain blocks cleanup, **My account & devices → Remove unused keys** retries deletion of disconnected items only.

### Paused Keychain access

On Mac, a previous version may have stored the account key under an older application signature. If macOS requires approval, **My profile → Sync paused → Unlock and sync** lets you request access. Local viewing remains available if you decline. The next sync reconciles pending changes. A guest who uses online analysis can choose **Check** under Mika’s quota and then **Unlock**. The installation key and each linked profile use separate Keychain items.

Background checks in the locally signed release never open a password dialog. The system can ask for approval when you explicitly unlock or remove an item. Enter the password only in the macOS dialog. A one-time approval can require a later unlock. Neko drops its temporary key after five minutes, a profile change, sleep or a screen lock. If you do not want to grant access, keep using the local library. You do not need to erase or recreate your account.

### Recovery and removal

Choose **Sync and recovery → Show private key** and save a private backup in a password manager. The recovery key grants access to every profile. Keep it out of chats, invitations and screenshots. If no connected device is available, choose **Use a recovery key → See profiles**, select your profile and review the merge. Losing both the key and every connected device makes recovery impossible.

**Disconnect** unlinks the current profile and keeps local data. Deleting a local profile affects only its device. **Delete account** requires confirmation and erases all server libraries, the profile directory and pending invitations. Other devices retain their local copies and detect the deletion when they reconnect. If a device is lost, deleting the account from a trusted device and creating a new account with a new key revokes the old account’s access. This affects everyone in the household.

## TV remote relay

Deploy the separate Worker from `Deploy` with `npx wrangler deploy -c remote.jsonc`. The native clients use `wss://neko-remote.akadoshingames.co/v1`. A self-hosted build must update this endpoint and the custom domain together. The health route returns the protocol version. No media passes through the relay.

A per-profile secret derives separate mailbox and encryption keys. A temporary QR carries a public key. An approved guest uses a distinct ephemeral key agreement. Each Durable Object relays binary packets to at most seven other open sockets. No message history is stored there. Clients validate freshness, reject duplicates and scope commands to an episode. Reconnecting controllers request current state instead of replaying taps.

To check locally, start `npx wrangler dev -c remote.jsonc --port 8817` in `Deploy`. From the repository root run `node Deploy/tests/remote-wire.mjs` and `NEKO_REMOTE_URL=ws://127.0.0.1:8817/v1 Tests/Remote/run.sh` on macOS. The environment override is compiled into the test binary only.

## Watch Together

Open **Friends** in the main navigation. Under **Friends**, the active linked profile shows its name and stable 10-character ID. Tap the ID to copy it or **My QR and link** to show the QR and copy the link. Use **Change my ID → Generate new ID** to invalidate the previous ID and links. Existing friends, shared lists and pending requests stay in place.

Use **Friends → My status** to go online, say you’re up for a show or share your current episode. Each device starts invisible. Use **Share with** to select specific contacts. On a friend’s episode, choose **Ask to join**. The host reviews your request in **Activity**. Once invited, select **Join** and choose whether to save your progress.

The SocialDirectory actor keeps live activity, viewer selections and requests in memory. No migration is required. A cold actor forgets them. An opted-in foreground page renews a 75-second lease on the existing conditional state poll. While the panel is open or a join is in progress, polling runs about every 5.5 seconds. Idle screens poll every 16 seconds. Both the actor and the client expire stale entries. A sequence number prevents a delayed update from reviving a hidden episode within the lease. The live directory is separate from usage analytics.

The server can read the opted-in title, source, slug, episode, year and presentation. Presence omits stream URLs, exact position and playback history. Pausing, switching to a private or offline item, disabling history or entering a shared session clears the solo title. The online indicator can remain. Backgrounding hides that screen and a newly opened session starts invisible. Another opted-in device can still be visible.

A viewer needs an approved contact or household relationship. Either side can mute requests or block access. A selected audience further restricts the visible device. Each join request binds a contact to the current device and episode for at most two minutes, subject to renewal of the host’s lease. The host can decline, and the viewer can withdraw. Approving uses the existing group room flow. Only that room receives the playback position. Deploy the social API first. The client hides live controls when the server does not return `presence` and waits for `presence.canSelect` before offering profile selection.

**Public previews.** Copying or sharing a friend link publishes a snapshot of your display name, avatar and color. Anyone with the link can see it. Sharing again refreshes it. A messaging app can keep an earlier preview. The authenticated `friendLink` operation issues a random handle. Only that handle works at `GET /v1/friend/<handle>`. The native client uses the authenticated `friendPreview` operation for review. A preview never consumes an invitation. Changing your friend ID or deleting the account revokes the link. The short ID and QR continue to work without publishing a preview.

Under **Add a friend**, enter their ID, paste a link or read a QR from an image. Camera on iPhone can open a friend QR directly. An unlinked profile can choose **Connect and continue** and review the request after linking. Select **Send request**. The recipient can **Accept**, **Decline** or **Block** in **Activity**. Requests expire in seven days. Earlier 32-character one-use invitations are accepted until used or expired. A friend link never grants device access or automatically adds a contact. Neko never uploads an address book.

Tap a friend’s name for **Our list**. Choose **Watch today** to vote, **Reserve** to get a reminder before watching alone, or **Mika for two** for a shortlist based on shared choices. Pin the friend to put the list and joint resume point on Home. You can send a title, suggest a time or invite a single profile from the episode you’re watching.

**Sparks.** Open a friend’s list and select **Sparks**. Swipe right to pick, left to pass, or use the buttons and arrow keys. Undo the last choice with the center control or Command/Ctrl + Z. Review and withdraw previous picks in **My picks**. **Invite** sends a 24-hour request to **Activity**, containing the UTC day, format and round number. It does not start playback. Open a match to watch together or let Neko draw from multiple matches. With one device, choose a second local profile under **On this screen** and then **Sparks**. Both turns run in memory. The second person sees the same titles, and the reveal waits for both turns to finish. Saving viewing progress remains a separate choice.

The bundled catalog and shared list supply up to 12 cards per round. `match-catalog.js` orders candidates using a symmetric pair seed, date, shared genres and edition metadata, then removes blocked and previously seen items locally. Catalog versions and personal exclusions can produce different decks. `match-deck.js` owns the current turn and input methods. `social.js` handles the active profile, authenticated writes, list reconciliation and handoff to the existing player. Swipes do not trigger model calls. The device can fetch artwork for the current and next cards.

Passes stay on the device. The list actor stores up to 100 pending catalog picks per person and relationship. A single vote is visible to its author and server, without bumping the other person's version or shared revision. Two positive votes publish one shared entry atomically. Undo after a match withdraws the person's vote and leaves the shared entry accessible. The client checks for `sparks` and `sparkInvites` in the list response. Older services support voting on existing list entries only. Deploy the social Worker before enabling catalog matches and round invitations for public clients.

The authenticated `POST /v1/social` endpoint uses a per-profile scope and a random household handle. The server can read social data, including display names, avatars, relationships, shared titles, list changes, votes, suggested times and joint positions. Only a match reveals the other person's vote to you. Pinning and muting are personal. Each relationship has a separate list with up to 100 entries. An atomic revision check rejects stale reordering. Unlinking revokes access, cancels pending invitations and retires the list. Either person may already have saved a personal copy. Blocking also prevents new requests. Deleting the entire account removes its server-side relationships.

Use the gear to open **Contact options**. Choose **Suggest a time**, **Mute invitations** or **Pin to Home**. **Block** and **Remove connection** end access to the shared space. If it contains titles, **Copy titles to My List** lets you keep a copy before you confirm. Members of the same household can block invitations but cannot remove their household connection here.

**Private pair.** Direct invitations last ten minutes. The native client wraps the room invitation using the two profile keys and authenticated encryption. Public keys come from Neko. The [two-person relay](Relay/README.md) forwards encrypted controls, chat and reactions. The social service separately stores a joint position for direct invitations. Choose **Invite household** to offer another household profile the second seat. For a one-off session, select **Create private room** and share the link privately. Guests can open the link, scan the QR with Camera or use **Join by link or QR** to paste an invitation, including an older room code. Check the relay address and explicitly select **Join room**.

**One screen and groups.** A local guest can confirm on the host device. Their pending progress is applied when that profile opens. A remote companion can control a screen without opening a second video. Group and companion sessions use HTTPS. The server can read their controls, chat and reactions. Chat stays in memory and can disappear on a restart. The server stores a temporary room snapshot without chat. These rooms expire after ten minutes without activity. The host and guests need the app open for live control. Each remote video player obtains its own stream.

**Room status and decisions.** The group and one-screen service reports each member’s connection, player readiness, buffering, edition mismatch and end signal to room members. These describe the device. Neko cannot tell whether someone is looking at the screen. The service receives no location or other app activity for these indicators.

Clients check `features.intent` before sending `watch.intent`. A member can propose a different title with `choose`, opt out with `done` or clear their choice. Proposals use the same public metadata filter as a shared video. A proposal has no playback authority. Only the host can confirm a switch. A connected guest’s opt-out blocks that switch. A break between episodes also holds the switch until the member returns or the break expires. The existing `watch.vote` operation replaces a plan with consent to advance. Every joined member must be online, in agreement and back from any break. Votes and suggestions stay in memory. A new turn, a replay or loss of the member’s eight-second heartbeat lease invalidates the corresponding decisions.

Two-person rooms negotiate support over the encrypted channel. Partners exchange their own check-ins and plans directly. Older peers continue with their existing controls. To exercise the group experience with a local Worker and a two-minute H.264 file, run `NEKO_TEST_API=http://127.0.0.1:8753 NEKO_WATCH_VIDEO=/absolute/path/to/video.mp4 NEKO_WATCH_DECISIONS=1 node Tests/WatchUI.cjs`.

**Breaks and replies.** Group and companion clients read the room’s `breaks` and `reply` capabilities. A break notice and its optional pause are one operation. The server checks the returning member, the original pause and the current playback revision before resuming. Another break, a new transport command, an episode change, expiry or a restart prevents a stale return from restarting playback. The in-memory break expires after ten minutes. Expiry never starts the player. A reply stores only the original message ID alongside the new text. The server checks visibility and clients stop showing the quote when the original leaves the 48-message window or expires. Drafts stay on the device. Older servers still accept break notices and regular chat. Linked replies and conditional resume need the updated room service.

**History.** Each guest can decline progress in one-screen and group sessions. Playback intervals exclude gaps caused by seeking or buffering. For an episode in your history, open **Watch together** with a friend and choose **We watched it together**. The recipient must confirm or edit the proposed interval before it enters their history. A bounded local ledger supports undo and protects later solo plays. Shared progress enters ordinary profile sync only when that profile saves it. Personal lists and viewing history are never copied into the friend directory. The shared picker ranks shared candidates locally.

## What syncs across devices

| Data | Behavior |
| --- | --- |
| My List, favorites, dismissals, genres and exclusions | The app merges these items and syncs subsequent removals. |
| Format, episode advancement and Crunchyroll priority | Linking applies the account settings to the device. |
| Neko Pocket | Only the selected currency code syncs. Clients that omit it preserve the local choice. |
| Episode progress, scenes and intros | These sync only when history is enabled. The most recent playback timestamp wins, even if you went back. |
| Learning from playback | The local learning preference applies. Watch time and the point where you stopped watching help personalize results when enabled. |
| Saved filters | Structured filters merge. Typed queries and studio filters stay on the device. |
| Profile name, avatar and color | The encrypted account directory stores these separately. Choose **Use my local name and avatar** to publish changes to your household. |
| Permissions, device settings, downloaded videos, chats, credentials and adult titles | These stay outside the shared library. |

The app works without an account and when the service is unavailable. It keeps pending changes in the local library. If you close the app immediately, changes may remain unsent. The copy can hold up to 1,100,000 bytes before encryption. When you exceed a limit, the app warns you and preserves your complete library.

## Architecture

| Component | Responsibility |
| --- | --- |
| [Private operations panel](Insights.md#open-the-private-dashboard) | Service checks, HTTP counters, connected rooms and invitation outcomes. Operators can recover delayed feeds and adjust Mika's limits. |
| [API](https://neko-api.akadoshingames.co/v1/health) | A Cloudflare Worker runs independently of the website, with fixed routes and rate limits. |
| Public catalog | Everyone uses the same compressible index. Edge caches store data by version. The device verifies the digest and revalidates with an ETag. |
| Trends and calendar | GitHub Actions publishes two public feeds. Independent objects retain the latest valid updates. Edge copies last at most 60 seconds, or ten seconds for delayed data. |
| Private account | One SQLite-backed Durable Object per account stores independently versioned libraries, a profile directory and a temporary invitation. The device encrypts each payload. Private responses disable HTTP caching. |
| Device pairing | A temporary DevicePair object coordinates approval between a new device and a connected device. |
| Friends and lists | SocialDirectory holds profile relationships and invitations. SocialList keeps each pair’s list and votes. |
| Watch Together | The account object delivers household invitations. A separate object for each private room relays encrypted messages. Group and companion rooms use the social service. |
| Mac and iPhone | Keychain protects the key. The device handles library operations, search, personalization and merging changes. |
| Mika | [Mika’s backend](Deploy/Mika.md) selects the model and manages keys, usage and limits. Response caches are scoped to each profile. The account shares a daily allowance. The server and model can read online queries, which are separate from the encrypted sync copy. |

### Recommendations and search

Catalog preparation links each edition to aliases and related titles. It uses the project's multilingual Model2Vec vectors and combines similarity, tags, edition metadata and quality. When vectors are unavailable, it uses catalog signals. It deduplicates title families and keeps up to eight alternatives per edition. The [current catalog manifest](https://neko-api.akadoshingames.co/v1/catalog) lists coverage, date, size and SHA-256. The relationship count measures directed links. It does not count distinct titles. See [credits and licenses](https://neko-api.akadoshingames.co/v1/catalog/licenses).

With AI and online data enabled, the device can download the full graph. Autocomplete searches alternative names and suggests related works. Home gives a limited boost to titles that already qualify under the profile's preferences. The existing rules for tastes, dismissals and history still apply. Neko keeps individual keystrokes on the device and excludes private history from global model training. Separate settings govern external provider searches and remote AI requests.

The index is rebuilt when the source resources change and the API is deployed. The [Refresh schedule and trends](https://github.com/akadoshin/neko/actions/workflows/bulletins.yml) workflow updates the feeds separately. It runs on a twice-hourly schedule, though runs may start late. It requests only two fixed public views from AniList, extracts a bounded set of fields and discards responses ineligible for storage. This refresh leaves the vectors and directory coverage unchanged.

Every ten minutes, the API checks for missing or unusable publications and delays of two hours or more. It attempts an independent refresh of each affected feed, subject to a cooldown. A failed attempt preserves the original bulletin and timestamp. An HTTP 200 can still indicate delayed content. See [feed recovery](Insights.md#recover-delayed-feeds) for manual controls and verification.

The service removes past events and expires the response at the next showing or sooner. The client checks the source directly when allowed. If that fails, it can display a labeled saved schedule and use earlier metadata to enrich matches. Only trends less than an hour old can be ranked as live. Both platforms reject data at 24 hours and respect storage restrictions. A missing or expired publication returns HTTP 503 with a retry interval.

### Sync and privacy

The client generates a random 256-bit key with CryptoKit. HKDF derives distinct keys for authorization, the directory, profile libraries and household invitations. The authenticated data includes the revision. The recovery key stays off the server. The storage identifier comes from a digest of the authentication secret. Linked devices have equal authority. The API uses HTTPS and disallows browser-based sign-in.

For encrypted account backups, the server sees request frequency, opaque identifiers, revisions and payload sizes. The hosting provider processes the connecting IP address and may retain technical data or recovery copies under its policies. Worker traces and invocation logs are disabled. Deleting the active copy leaves other devices untouched. The provider may retain backups for a time after deletion.

The app compares the last accepted baseline with the local and remote states. The server checks the revision and saves changes in one atomic operation. A conflict returns HTTP 409. The client fetches the latest state and merges again, with up to three attempts per round. It increases the delay between attempts on unstable networks. The app batches closely spaced changes and checks for updates roughly every 150 seconds in the foreground. It avoids competing with playback or interrupting edits. Progress timestamps depend on each device's clock.

### Account API

The native app sends a derived bearer credential to `/v1/account` over HTTPS. `POST` creates an empty root at revision zero. Older clients keep using that original library. Newer clients also use `X-Neko-Profile: directory` for the roster and a separately derived 43-character base64url identifier for each additional library. The server echoes this header on successful scoped reads and writes, including HTTP 304. The app checks the echo before writing to prevent a legacy server from treating a profile request as a root update.

Each slot accepts a conditional `GET` and a revision-checked `PUT`. A new slot on an existing account starts with a null box at revision zero. The service allows up to eight extra slots per account, in addition to the root and directory. The app limits the directory to eight members including the original profile. The Worker limits each encoded library to 1,500,000 bytes and the encoded directory to 32,768 bytes.

Only the root accepts `POST` and `DELETE`. Once a directory or extra slot exists, deletion also requires `X-Neko-Household: all`. A legacy client that tries to delete a shared account receives HTTP 409. The explicit acknowledgement protects against accidental deletion. It grants no extra privileges.

### Device pairing API

`POST /v1/pair` coordinates one short-lived exchange per eight-character device code. The new device starts it. The connected device authenticates to the account and joins. Each participant also keeps its own random private ticket. The code alone cannot retrieve the account key. The native clients compare six digits derived locally from the exchange. The connected device sends the sealed account material only after explicit approval.

The Worker keeps commitments, public keys, hashed tickets, an opaque account handle and the sealed envelope. It receives neither the verification digits nor the plaintext recovery key. Once the new device retrieves the envelope or someone cancels, the service retains only the expiration time to prevent reuse before the five-minute deadline. A connection loss after retrieval may require starting over. See [trusted device checks](Tests/Pairing/README.md).

### Optional Web Push for invitations

Deploy the API before the website. Generate a stable P-256 VAPID key once per environment. Check the Worker secret names first. Only run the second command if **NEKO_PUSH_PRIVATE_KEY** is missing. A new key invalidates existing subscriptions.

```sh
cd Deploy
npx wrangler secret list -c api.jsonc
node -e 'process.stdout.write(JSON.stringify(require("node:crypto").generateKeyPairSync("ec",{namedCurve:"P-256"}).privateKey.export({format:"jwk"})))' | npx wrangler secret put NEKO_PUSH_PRIVATE_KEY -c api.jsonc
```

The public site proxies only GET and POST **/v1/push** over its API binding. A linked profile can request **pushPair**, **pushStatus** or **pushRevoke** over the authenticated social API. One new code replaces the previous grant and expires in ten minutes. The web client trades it for a browser-specific capability. Only its digest is stored on the server. No account key is sent to the website.

Each profile supports six browser endpoints for up to 180 days. The encrypted payload indicates an invitation or test only. Delivery expires after two minutes. The registry suppresses repeat alerts within 15 seconds, checks muted and blocked contacts, rejects redirects and removes dead subscriptions. A failed delivery does not cancel the in-app invitation. Sharing a private room URL by itself cannot notify a specific device.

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
| Device pairing | 150 requests per IP, including at most 12 starts or joins per IP and 8 joins per account |

## Run and operate the service

Use Node.js 22.19 or later, Python 3 with NumPy and the project dependencies. Start the first terminal at the repository root.

```sh
cd Deploy
npm ci
npm run api:build
npm run api:dev
```

In another terminal, run the checks from the repository root against the development server on port 8753.

```sh
npm --prefix Deploy run api:test
npm ci --prefix Relay
npm test --prefix Relay
node --test Tests/*.test.cjs Tools/editorial.test.mjs
zsh Tests/Atlas.command
bash Tests/Account/run.sh
Tests/DuoHousehold/run.sh
Tests/Together/run.sh
Tests/Pairing/run.sh
node --test Deploy/tests/pair.test.mjs
node --test Tests/SharedProgress.test.cjs Tests/Social.test.cjs Tests/MatchCatalog.test.cjs Deploy/tests/{social,watch,watch-integration}.test.mjs
node Tests/MatchLocal.cjs
node Tests/MatchSync.cjs
node Tests/SocialUI.cjs
node Tests/PresenceUI.cjs
NEKO_DUO_TEST_RELAY=ws://127.0.0.1:8753/v1/duo Tests/DuoRoom/run.sh
```

The Swift and shell checks require macOS and the Xcode tools. The household test runs two native room clients against the local Worker. It verifies delivery, joining and playback synchronization. Server integration tests create temporary accounts and delete them afterward. The HTTP and Swift suites share rate limits. Give account creation a minute to reset between the two suites or start a separate local Worker. The HTTP tests accept a loopback origin via `NEKO_TEST_API`. Set `NEKO_ACCOUNT_TEST_PORT` for a different Swift test port. In development, the feeds query their public source when no publisher is configured. Never use a real account key for tests.

### Self-hosting

- Update the domain, Worker name and rate limit namespaces in `Deploy/api.jsonc`. Change the API endpoints in `Sources/Together.swift`, `Sources/Account.swift`, `Sources/DuoRoom.swift`, `Sources/Atlas.swift`, `Sources/Editorial.swift`, `Deploy/refresh.mjs` and the relevant tests. Update the friend link origin in `Resources/social.js` and the corresponding website handler if you host the landing page separately.
- Preserve object migrations in order through `neko-6` for Operations. Follow the [monitoring setup](Insights.md#configure-a-fork) for private namespaces and named service bindings. Deploy statistics before the API, then the operator console. Deploy the API before releasing clients.
- Update the allowed repository in `.github/workflows/bulletins.yml` and enable Actions. Generate a random 32-byte publisher credential encoded as unpadded base64url. Store it as the `NEKO_BULLETIN` secret in both the repository and the Worker. Keep it out of source code, the app, process arguments and distributed files.
- In `Deploy`, review the output of `npm run api:check` and deploy to your Cloudflare account with `npm run api:deploy`. Use the interactive prompt in `npx wrangler secret put NEKO_BULLETIN -c api.jsonc` to set the Worker secret. Run the feed workflow manually and check both views. The publisher credential grants access only to those two feeds.
- Monitor [Durable Objects quotas](https://developers.cloudflare.com/durable-objects/platform/pricing/), [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) and scheduled workflow failures. [Per-location rate limits](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) help absorb spikes. They do not enforce a global quota. The service has had no large-scale capacity test and offers no availability guarantee.

### Design references

- [Durable Objects transactional storage](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/)
- [Cloudflare Workers Cache API](https://developers.cloudflare.com/workers/runtime-apis/cache/)
- [Apple CryptoKit](https://developer.apple.com/documentation/cryptokit/aes/gcm) and [Keychain protection](https://developer.apple.com/documentation/security/ksecattraccessiblewhenunlockedthisdeviceonly)
- [AniList data terms of use](https://docs.anilist.co/guide/terms-of-use)
