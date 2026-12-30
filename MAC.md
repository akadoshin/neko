# Neko 10.26.0 for Mac

[Release downloads](https://github.com/akadoshin/neko/releases/latest) · [What's new](Release-notes.md) · [Buffering, seeking and recovery](Performance.md)

Neko is an independent client for [JKAnime](https://jkanime.net/), [AnimeAV1](https://animeav1.com/), [TioAnime](https://tioanime.com/), [HentaiLA](https://hentaila.com/) and [Hentai.tv](https://hentai.tv/) on Apple Silicon Macs running macOS 14 or later. It includes selected episodes from YouTube channels and looks up alternative titles on [AniList](https://anilist.co/). You need an internet connection to update the catalog and stream videos. You can watch downloads offline.

## First launch

Verify the downloaded DMG, open it, drag Neko into Applications and eject the disk image. Launch Neko from Applications. The ZIP contains the same app. Use the [illustrated guide](https://neko.akadoshingames.co/en/#instalar-mac) or [video walkthrough](https://neko.akadoshingames.co/en/#video-mac). If Apple could not verify Neko, [jump to the warning](https://neko.akadoshingames.co/en/#aviso-mac). The release uses a local signature and lacks Apple notarization. Stop if the file differs, you are unsure of its origin, or macOS reports damage or malware.

### TV playback components

The Mac download includes a separate executable built from [FFmpeg](https://ffmpeg.org/) under LGPL 2.1 or later, with [dav1d](https://code.videolan.org/videolan/dav1d) under the BSD license. No additional installation is required. For the corresponding source archives, license texts and build instructions, open the app package and look in **Contents/Resources/Converter**. The helper uses system frameworks for H.264 encoding. The TV receives a temporary local URL restricted to its address. Treat the local network as trusted.

When building from source, install the developer prerequisites with `brew install meson ninja pkgconf` and run `./build.command`. The initial build downloads and checks both pinned archives. To rebuild the standalone converter from the included sources, set `NEKO_MEDIA_CACHE` to a writable directory containing the two archives and run `bash build.sh /path/to/output` on Apple silicon. The executable is written under Helpers.

## Neko account

Open **Profiles → My account & devices** or **Preferences → General → Account and sync**. On the Mac with your library, select **Create my account**, check the profile name and click **Create and sync**. Existing single-profile accounts can choose **Enable shared profiles**. Under **Sync and recovery → Show private key**, save a private copy in your password manager.

### Connect a Mac or iPhone

1. On the **new device**, open **My account & devices → Connect this device**. The QR, link and eight-character device code refer to the same five-minute request. Keep Neko open on both devices.
2. On the **already connected device**, choose **Connect another device**. Enter the code or paste the device link and click **Compare numbers**. You can also use **Read QR from image** on Mac or scan the QR with Camera on a connected iPhone.
3. Compare the **six digits** on the two screens. Click **Numbers match · Approve** on the connected device only if both screens agree and the new device is yours. Otherwise cancel. If the timer runs out, start again on the new device.
4. On the new device, choose your profile and select **Sync this profile**. If the local profile already holds data, **Link and merge** combines lists and keeps the latest progress. Cancel if the local library belongs to another person.

### Manage profiles and recover access

- **Profiles on this account → Create profile** creates a separate library on the account and this Mac. Pick a name and avatar. Your current profile stays active.
- **Add to this device** imports one additional profile. **Add all to this device** appears when several profiles are missing. To connect an existing local profile, switch to it and choose **Use [name]’s account**. An account can hold eight profiles.
- **Sync and recovery → Sync now** sends pending changes. **Disconnect** keeps the local library. **Delete account** removes all profiles’ server copies.
- **Use a recovery key → See profiles** restores access if your other device is unavailable. Choose your profile and review the merge. If you lose both the key and all connected devices, the service cannot restore your account.

Each approved device has access to the entire account, including profiles you leave off its picker. Keep the recovery key private. For independent accounts, use **Friends**. See [account setup and privacy](Backend.md).

## Playback and profile safeguards

- **If the player closes unexpectedly**, Neko can reopen Home and offer **Resume** for a public episode you watched on your own with history enabled. If you were watching together, rejoin the room manually. After another interruption within two minutes, use **Retry** and choose an episode from Continue Watching.
- **Progress by profile.** Neko keeps the 200 most recent records and compacts older entries by sharing metadata within each edition. When resuming, it looks up the episode number and verifies the title's identity. If a profile's library reaches 6,000,000 bytes, Neko warns you and keeps the last valid copy. Avoid saving with an older version, which recognizes only the recent records. This change cannot recover entries discarded before the update.
- **Clear progress** includes activity from personal files even if you've never streamed an episode. Videos and favorites stay in place. Each profile owns its files and indexes.
- **Switching streams.** If a source fails while an episode is paused, the player tries to preserve the position and pause state when switching to another copy. The channel viewer does the same when it can control the episode.
- **Mika.** Indexed title matches take precedence over secondary aliases. For personal actions such as viewing your list or resuming an episode, Mika sends the action type alone as the prompt. Your question, library and progress stay out of the provider request. Imported files are excluded from public references.
- **Regression tests.** Run `Tests/Progress/run.sh`, `Tests/Native.command`, `Tests/OfflineApp/run.sh`, `Tests/Playback/run.sh`, `Tests/Channels/run.sh` and `node --test Tests/*.test.cjs Tools/editorial.test.mjs`. The macOS tests create temporary data. Live comparisons depend on the network. Run `Tests/Leaderboard.command` and `Tests/Reception.command` separately.

## Downloads and personal files

Click the download arrow on the episode or part you want to save. For a standalone movie or special, choose **Download** in the row below the playback controls. This checks for a compatible direct file without opening the player or marking the episode as watched. Confirm the proposed download or cancel the check by pressing the button again.

In the player, press **⌥⌘S** or choose **Settings → Download for offline viewing**. A download arrow also appears in the top bar when available. Check the title and the copy you're watching before confirming. Neko saves the file as supplied by the source. External tracks and subtitle overlays may be missing.

Open the download arrow next to Mika, choose **My List → Downloads** or press **⌘⇧D** to see videos saved by the active profile. My List keeps your favorites separately.

- **Import** copies your own MP4, M4V and MOV files. **From link** accepts a direct HTTPS URL for a video you're authorized to download. **Save As…** exports a copy to a folder you choose. Deleting the download leaves the imported original and exported copies untouched.
- Each profile can queue 25 jobs, with one transfer active at a time. Keep the app open until the queue finishes. You can close the panel and keep watching. Pausing a transfer keeps the connection open for as long as the server allows. Retrying starts from scratch. Quitting Neko discards pending jobs and their links.
- **Prefer local copies** uses a file with the same source, title and episode when playing from the catalog. By default, local copy selection activates when the browser detects it's offline. You can always play from Downloads. Consecutive saved episodes support autoplay according to your profile settings. Remember progress also applies to offline copies. Clearing history resets playback positions.
- Each profile's folder under `Application Support/Neko/Descargas` contains randomly named files and an index of titles, sizes and positions. The folder icon in the header opens Finder. Hiding titles in the panel affects only what you see. All profiles share one macOS account. Resetting or deleting a profile removes its managed downloads and cancels pending transfers. External files and exported copies are preserved.
- The limit is 8 GiB per file, with 512 MiB of space held in reserve. The engine accepts direct files from public HTTPS servers on the standard port, with HTTP 200, a known length and no redirects. It sends no cookies, username or password. It rejects documents, protected videos, HLS and DASH manifests, and sources that expose no downloadable file. For external services such as Crunchyroll, see the [official options](https://help.crunchyroll.com/es/article/how-do-i-download-content-to-watch-offline).
- After the container check, AVFoundation verifies the track and decodes a frame. [WKURLSchemeHandler](https://developer.apple.com/documentation/webkit/wkurlschemehandler) receives read requests from the player. Access lasts for one session and ends when you exit or switch videos. The library never serves videos over the local network.

The macOS tests use Swift, ffmpeg and Python 3 in temporary folders. Run `Tests/OfflineTransfer/run.sh`, `Tests/OfflineShelf/run.sh`, `Tests/OfflineScheme/run.sh`, `Tests/OfflinePlayback/run.sh`, `Tests/OfflineUI/run.sh` and `Tests/OfflineApp/run.sh`. The optional `Tests/OfflineTransfer/public.sh` test uses the internet to check the [MDN MP4 sample](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/video) with the production engine. It deletes the sample when done.

## Cast to a TV or another display

During playback, click the Cast icon or press **⌘⇧T**. You can also cast from the mini player and Mac panels. Neko waits for you to choose a destination. Each nearby TV offers two ways to play. Select the TV name for **Neko TV** or **Video and audio only** for its built-in player.

- **Direct playback.** For a compatible UPnP AV renderer on the same private network, choose **Video and audio only** under its name. Allow local network access and approve the Mac on the TV if prompted. The Mac prepares a compatible stream in the background. Leave Neko running and keep the Mac awake. Choose **Browse** to keep watching while exploring the catalog. Use the minus button to shrink the remote and the up arrow to expand it. The remote shows the TV, episode, playback time, available buffer and transport controls. Skipping far ahead may require a short wait. Chapter controls need a matching episode in the same language. Choose Stop or Return to Mac before quitting. Some sources cannot be sent to another device.
- **Watch together on TV.** Open the two-person icon on the Mac remote or playback strip. Add a second local profile with consent, invite a friend to another screen, or use a phone as a remote for one shared screen. Use Back to browse. The room uses the TV clock and waits for slow participants. Direct TVs report whole seconds and play at normal speed. The next episode follows the room's approval rules. The room controls and reactions stay in Neko when the TV uses its built-in video player.
- **Neko TV.** Select the TV name to use the receiver in its browser. On supported Samsung TVs, allow the connection from Neko to open the receiver automatically. This one-time launch uses the SmartView service and discards its pairing token. If the page does not open, enter the temporary address shown on the Mac in the TV's Internet browser. Press OK if the browser blocks playback. This optional mode requires browser support for fragmented H.264/AAC MP4. With Media Source Extensions the receiver reads ordered fragments as they become available. It tries buffered jumps first and falls back to a new stream if the decoder does not confirm the requested position. It serves video and stickers to that receiver on the local network. It does not mirror the desktop or display chat messages. Use direct playback if the browser cannot decode the stream. Use a trusted Wi-Fi network, since the receiver uses local HTTP.
- **TV controls.** Press Down to focus the timeline, then Left or Right to preview a time. Press OK to jump or Back to cancel. With a pointer or touch screen, drag and release to seek. Select **Episodes** to see the adjacent episodes. In a shared room, press Up for reactions when enabled.
- **Video AirPlay** appears when a video element supports the WebKit picker and provides a compatible source. Choose the device in the macOS picker. To stop, reopen it and select your Mac. The receiver must support the source. For embedded viewers controlled through messages or for videos that cannot transfer directly, choose another display. When sending only the video, reactions and subtitle overlays may stay on your Mac.
- **Extended display.** Connect your TV via HDMI or use Control Center → Screen Mirroring to choose a compatible device and extend your desktop. You can also connect an iPad via Sidecar. Select the destination in Neko. The same window fills that display. Your Mac keeps the remote, Watch Together chat and timer. The corner button minimizes the remote. Press **⌘⇧T** to expand it again. Choose **Return to Mac** or press **⌥⌘T** to restore the window. If the sound stays on the computer, select **Sound output**.
- **Google Cast.** Open the local view in Chrome and choose the Neko window. Check the image, then use Chrome's menu to cast that tab to Chromecast or Google TV. Select **Video only**. Everything visible in the selected window will appear on the TV. The page requests video without audio and records no file. Sound stays on your Mac. To finish, stop capture in the tab and casting in Chrome. Chrome and macOS manage permissions and availability. Some protected videos may appear black.
- **Mirroring.** When macOS mirrors the entire desktop, use full screen in Neko. Other windows and notifications may appear on the TV. Neko lists only independent displays available to the system.

`Tests/TVWindow/run.sh`, `Tests/TVControls/run.sh`, `Tests/CastTab/run.sh` and `Tests/Playback/run.sh` cover the window, remote, tab and AirPlay interface. They use local H.264 video, simulated displays, controlled events and a canvas video stream. They do not activate hardware receivers. See the distribution guide for connection requirements.

To test an actual TV and an iPhone simulator together, run `Tests/TVBrowser/paired.sh`. Set `NEKO_TEST_TV` to the exact display name, `NEKO_SIMULATOR` to a dedicated simulator UDID and `NEKO_CROSS_VIDEO` to an absolute path to an authorized local MP4 clip of 75 to 180 seconds. The test uses an isolated local Worker, two temporary profiles and the same clip on both screens. It checks two visible stickers, a paused seek, resumption and both watch histories. The TV plays audio. The phone uses a silent soundtrack. Never run this test on a busy display.

For local verification, run `Tests/TVStreaming/run.sh` and `Tests/TVBrowser/run.sh` with the build prerequisites and Playwright installed. Set `NEKO_WATCH_TV=1` when running `Tests/WatchUI.cjs` against a local test Worker to exercise phone commands and consent with a whole-second clock. Physical checks are opt-in. `Tests/TVControls/run.sh` requires `NEKO_TEST_TV` with the exact renderer name, `NEKO_TEST_DURATION` in seconds and `NEKO_CONVERTER` pointing to the Neko helper. Pass one approved test media URL on standard input. The test requires the selected TV to be idle and stops its own stream at the end.

## Control the TV from another device

Start a cast from Neko on the Mac. Open the same synced profile on the iPhone or another Mac and select the TV bar. The Mac stays responsible for playback. Browsing, closing the remote or losing the controller connection leaves the TV running. Keep the casting Mac awake. The controller needs internet access, even on the same Wi-Fi.

For someone nearby, select **Phone remote** in the cast controls or menu bar. Show the temporary QR, have the other person open it in Neko and approve the request on the Mac. The QR expires in two minutes. Revoke the controller from this panel. This grants temporary playback controls and session chat. For individual progress and room chat, invite the second profile through Watch Together. Starting a private room closes temporary guest access.

## Watch Together

Click **Friends** beside **My List** to find contacts, shared lists, rooms and activity. In the player, the same control opens **Watch together** first. You can switch to **Friends** without closing the player.

Use **Friends → My status** to go online, say you’re up for a show or share your current episode. Each device starts invisible. Use **Share with** to select specific contacts. On a friend’s episode, choose **Ask to join**. The host reviews your request in **Activity**. Once invited, select **Join** and choose whether to save your progress.

### Sleep check-ins

Open **Preferences → Playback → Sleep check-ins**, or choose **More → Sleep check-ins** in the expanded group room. The player settings also offer **Sleep check-ins** during a shared session. Choose 15, 30, 45, 60 or 90 minutes, or **Never**. The default is 45 minutes. The interval belongs to the active profile on this device.

Only advancing playback counts. Pausing, buffering or jumping forward does not spend the interval. The clock carries over to the next episode in the same session. **I’m here** starts a new interval. **10 more min** postpones the next question. The additional actions let you pause, mute just this session or turn off future check-ins. With keyboard focus on the video, press Tab to reach the prompt.

After one minute of unanswered playback, Neko requests a normal room pause. Choose **Resume** or **Stay paused**. The room stays open and each profile keeps its existing history permissions. This is a reminder, not a sleep sensor. The app does not use the camera or microphone. Other participants receive the ordinary playback change, with no sleep status.

Each independent screen answers for itself. People watching one screen share a single question, including when a phone serves as the remote. In the Neko TV browser, use the arrows and OK to answer on the TV. When sending video alone, answer in Neko on the playback device.

### Friends and shared lists

- Your linked profile has a **10-character friend ID**. Click the ID to copy it or **My QR and link** to show the QR and copy the friend link. **Change my ID → Generate new ID** invalidates your old ID and its link. Existing friends, lists and requests remain.
- From **Add a friend**, enter the ID, paste a friend link or choose the QR button to read an image. A phone can open the link with Camera. Older 32-character, one-use friend codes still work until used or expired. If you need to connect your profile, Neko returns you to the request for review. Click **Send request**. The recipient checks the name and avatar in **Activity** and chooses **Accept**, **Decline** or **Block**.
- Click a friend’s name to open **Our list**. Vote with **Watch today**, reserve a title for later or open **Mika for two**. A star pins shared picks and joint progress to Home. From a title, choose **Watch Together** to send the title, add it to a shared list or invite a friend.
- Open **Contact options** with the gear to **Suggest a time** or **Mute invitations**. Before **Remove connection** or **Block**, you can copy shared titles to your own list. Your individual history stays intact.

### Choose a screen or invite someone

Use **On this screen** when a local profile is sitting with you. A friend on another device can join **One screen** to use their phone as a remote. **Create a group** supports up to four profiles. The guest decides whether to record their progress. For separate screens, each viewer needs access to the episode. Keep both apps open. See [privacy and progress](Backend.md#watch-together).

- **Direct invitation.** Choose a contact to invite that person. During playback, **Invite household** offers the second seat to the household.
- **Private room.** In **Watch together**, choose **Create private room**. Use **Copy invitation**, **Share invitation** or **Room QR code**. A guest can scan with their phone camera. On a Mac, choose **Join by link or QR**, paste the link or an older room code, check the relay address and click **Join room**. Opening a link or scanning a QR only fills the invitation. It contains a room secret and expires in ten minutes. Keep it private.
- **Native controls.** Open the panel with **⌘⇧J**, the **Watch Together** menu or the desktop panel. A compatible shared episode can start after a three-second countdown. If another title is playing, the guest decides whether to switch.
- **Connection options.** Neko uses a managed relay by default. **Other connections** offers a [custom relay](Relay/README.md) or a direct connection on a private IPv4 network. Grant local network access if macOS asks. The relay operator can observe IP addresses, a random room identifier, timing and traffic volume.
- **Manual playback.** Whoever has the turn opens the video, clicks **Share and pause** and waits. The other person clicks **Open on this Mac**. Both choose **I'm ready**. After three seconds, playback begins at the position of the person who proposed the episode. At the end you can choose another episode and share it again. To switch turns, withdraw the proposal with the X and click **Pass the turn to my partner**.
- **My status.** In an updated private room, choose **I’m here** for a one-minute check-in or share what you want to do next. Both people can choose **Next** for one eligible episode even with profile autoplay off. Neko waits for both screens to finish and verifies that they agree on the episode. **Other title** and **Done for today** stop automatic continuation. Chat and break notices remain available.
- **Next episode together** appears when another episode is available and the profile has autoplay enabled. Both people must turn it on in the room. When both finish watching, Neko checks that the series and next episode match, opens the videos paused, compares their durations and starts another three-second countdown. You can stop autoplay from the panel. The room allows up to 45 seconds to prepare the videos. If loading fails or the cuts differ, choose again without losing the chat. This option requires the built-in player, two online copies and both screens active. It respects the end-of-episode timer and excludes movies, private files and external sources.
- Both people control pause, position and speed. Each device keeps its own volume, display and video provider. The host's clock determines the order of actions. If one side buffers, the other pauses. The circular arrows request immediate synchronization. The header arrow hides the panel. **Leave room** closes the connection.
- **Take a break.** Select **Be right back** and choose **Pause and notify** or **Keep playing**. If the episode is already paused, the prompt only offers a notice. Cancel to leave the room unchanged. On return, choose **I’m back**. **Resume together** appears only if the room can safely resume your pause. You can always announce your return without playing.
- **Reply in context.** Open the heart next to a message and select **Reply**. A quote takes you to that message without seeking. In a group, **Back to latest** returns you to the conversation. The lightning bolt opens five editable phrases. Nothing is sent until you press Return or choose Send.
- **Move the panel.** Drag the dotted handle in the header or use the four-arrow menu to choose a corner. Neko remembers the position on this Mac. During playback, expand the compact strip to read messages, then open the room controls for additional settings. Folding the chat preserves your draft. While you read older messages, the new-message button takes you back to the latest one.
- **Reactions.** Click the ellipsis for the second set of six cats. **⌥⌘1** through **⌥⌘6** always send the first six. Older versions may ignore the second set. Hide animations locally with the reaction visibility control. Only reactions for the current playback proposal appear over the video.
- Click the timestamp next to a message to revisit that scene together while the proposal is still active. The room keeps the last 48 messages or reactions in memory, with up to 240 characters per message. Leaving or switching profiles clears them.
- Each device plays its own video and applies its own history settings. The room channel uses CryptoKit ChaChaPoly and sends proposed episode identifiers, timestamps, controls, reactions and messages. Private entries omit the title, catalog, path and episode number. In that case, open the video manually on both devices. Neko checks for a match using duration and a room-specific fingerprint. Someone familiar with the content may recognize it.
- Synchronization requires a controllable Neko player, a known duration and the same catalog source, entry and episode. Durations can differ by up to three seconds. Editions of equal length may still have different cuts. Panel messages remain available for YouTube, Crunchyroll and external viewers without direct media access. If the connection drops, create another invitation.

SwiftUI and WebKit share the emblem and twelve cats. Run `node Tools/duo-art.mjs --check` to verify the artwork and reaction order.

Reproducible tests are in `Tests/DuoLocal/run.sh`, `Tests/DuoLink/run.sh --relay`, `Tests/DuoRelay/run.sh`, `Tests/DuoRoom/run.sh`, `Tests/DuoPanel/run.sh` and `Tests/DuoPlayback/run.sh`. The two local relay tests require Node.js 22 or later and npm. The last test uses ffmpeg with libx264. The harnesses compile with CHECKS and use 127.0.0.1. Production remote connections require WSS. The [backend test guide](Backend.md) covers the managed relay and `Tests/DuoHousehold/run.sh` with two native clients.

## Mini player and shortcuts

Press **B** during playback to open [Neko Pocket](README.md#neko-pocket). The same tools are in playback settings. **Esc** returns to the tool list and then to the player.

The **Playback** menu controls the Mac accessories. While watching, press **⌘⇧M** or click the mini player icon. Drag the top strip, resize from the edge and return with the same shortcut or by double-clicking the strip. A full-screen window must finish leaving full screen before it can shrink. For embedded channels, use the restore button on the native strip. The window keeps the same playback document and avoids starting another download.

- The menu bar cat opens the controls without having to find the window. It shows progress during playback. The panel lets you pause, skip ten seconds, open the mini player and move to the previous or next episode when supported. When idle, you can resume from profile history, open Mika, search or go to My List.
- **⌘⇧E** toggles the desktop panel. Drag its header to move it. The pin switches between desktop and floating levels. To recover a lost panel, choose **Playback → Center desktop panel**. Menu bar and panel settings belong to the Mac. Titles and progress belong to the active profile. The eye hides titles in both panels. Private catalogs send a generic name.
- Under **Timer**, schedule a pause in 15, 30, 45 or 60 minutes or stop autoplay at the end of the current video. Cancel it from the same menu. Leaving the player cancels the timer. The end-of-video option is unavailable in YouTube-managed playlists. Some external viewers only support window controls.
- Panels work while Neko is open. The mini player is a floating macOS window containing the original player. This distribution installs neither a WidgetKit extension nor an iOS app.

Control tests are in `Tests/Desk/run.sh`, `Tests/Playback/run.sh` and `Tests/Channels/run.sh`. The `Tests/Window/run.sh` harness uses FFmpeg with libx264 to create a temporary synthetic video and check that it keeps playing while you resize the window. Tests avoid real profiles and providers.

## Getting around Neko

Open **My List → Create list** to organize your saved titles. Select the current list name to switch lists, then choose **Edit list** to rename it, change the selection or delete it. A title can belong to several lists. Removing a title from My List will also remove it from your personal lists after confirmation.

**Shared lists** opens your shared space with each friend. Saving to a personal list never sends a title to a friend. To share a single title from its details, choose **Send title**.

**My List** includes search within the profile, sorting by title or year, and filters for movies, in-progress titles and titles you haven't started. Progress categories depend on the history you choose to keep. To show everything again, select All and clear the search text. Escape clears an active field. Arrow keys move through cover rows. Home and End take you to either end.

Press ⌘ and comma to open **Preferences**. Use the up and down arrows in the left column to move through General, Playback, Catalog and Privacy. Crunchyroll's region setting is under Catalog. Progress settings are under Privacy. Your profile, the profile picker and Mika appear at the top.

In **Explore**, select a decade and then narrow the years. Shift-click a genre to exclude it directly. When searching in a wide window, hover over a suggestion to see the cover and details for that edition. In the player, open the gear menu for speed and connection information.

To verify My List and Preferences with a disposable profile, run `python3 -B Tests/Home/check.py ../prueba-lista --shelves --runtime ../compilacion-inicio`.

## Search by title or story

Open search with the magnifying glass and type part of a title. When your profile has enough data, the top bar also offers ways to keep watching and find titles in your list. Try an alias in another language, a season or a year. Explore suggestions respect active filters.

Use ↑ and ↓ to select a suggestion, → at the end of the text to complete it, Return to open the highlighted option and Esc to close the menu. With nothing selected, Return interprets the query. The last row lets you search for the exact words.

If you remember a scene, try “una chica conectada a internet y a un mundo alterno”. With AI enabled for your profile, Neko searches by meaning on your Mac. Open **View plot matches** to expand the results or **Ask Mika** to add clues. An ambiguous description may produce several suggestions. A sentence with genre, year or episode constraints can become Explore filters.

While you type, Neko may load covers for suggested titles. It processes partial text on the device. Confirming a search or opening a title may trigger online catalog lookups. See the [search test walkthrough](Tests/Autocomplete/README.md).

## Explore

Use the magnifying glass to search for titles, aliases, studios or themes. For a sentence like “Series de fantasía sin romance entre 2010 y 2025 con máximo 26 episodios”, click Mika. The filters remain visible and you can remove them one at a time. Enter also recognizes compound searches with explicit limits.

Open **Combine filters**. Click once to include a genre, twice to exclude it and a third time to clear it. Choose whether results must match all or any included genres. All exclusions and selected themes always apply. The counter previews the result without changing the list until you apply the filters. Episode limits don't apply to movies. Duration refers to one movie or one episode.

Filter by My List or Not started, choose For You, change the sort order or open a random title from the general results. Save up to eight combinations per profile. The count covers the installed index and entries available during the session with known values for the specified conditions. Quick menus retain online browsing.

See [how to build the index](Tools/ExploreIndex.md) and [how to verify the interface](Tests/Explore/README.md). `NEKO_AI_LIVE=1 Tests/ExploreModel.command` includes live inference on a compatible Mac.

## Rankings on Home and What's New

Read the rankings from left to right across two rows. Hover over a thumbnail to enlarge it. With the keyboard, use all four arrow keys, Home and End. Return opens the details and Tab moves to the selected title's actions. The two header buttons move through the ranking in either direction.

The order comes from the catalog. When that ranking is missing, Home can show “By score · Local index” with up to ten rated works from distinct families. It applies profile exclusions and retains the source of each score. On Home, images load as the section approaches the viewport. What's New has space for a synopsis when available. The detail view shows the full poster and preserves the ranking position on return. To browse without transitions, disable **Animations** in Preferences or enable **Reduce motion** in macOS.

## Featured titles and detail cards

The thumbnails on the right change the featured title. You can also use the arrow keys or swipe horizontally with two fingers across the featured image. The bottom button controls rotation. The ink strip animates when motion is allowed.

On Home, hover briefly over a public poster in a row. The card expands without shifting its neighbors. It shows the original poster, available details and actions to play, save, rate or open the full page. Use ← or → to move between titles, ↓ to reach actions, ↑ to return and Esc to close the preview.

Collections group three series or movies around a common theme. **See more** opens Explore with the collection's filters. A section that combines two interests appears when enough titles match both genres. Rating rows use a ten-point scale. Short series show their episode counts.

In **What's New**, browse three featured titles when enough public entries are available. If a recent episode belongs to the same edition, you can open it directly. If updates are unavailable, Neko displays the index by year and labels it as local.

## Personalized Home

Home, Explore and Search share the 3,772 verified editions in the installed directory. Home combines them with available listings and, when permitted, public entries explored in the current session. Recommendations make room for your different interests. Selecting a category groups rows for that genre ahead of general updates.

**Another selection** refreshes suggestions without changing your preferences. **See all** opens Explore with the row's criteria and keeps your genre exclusions. Refine the filters or look for a specific season there. The back button restores your position on Home.

If a provider's home page fails, its verified entries remain available for discovery. Updates and online videos require a connection. When you open an indexed entry whose source is unavailable, Neko can look for another copy with the same edition and confirmed episodes.

The first featured title and discovery rows draw on your genres, preferred format and favorites. When learning is on, My List and any history you've allowed also count. Tags under the featured title temporarily narrow the selection. The heart and crossed-out eye let you adjust it on the same screen. Undo either action in My tastes.

The page preserves the order of new releases and Continue watching. Images come from the corresponding title's gallery or episodes. If only a cover is available, the center image keeps its original proportions. Discreet mode still controls adult imagery.

[Tests/Home/README.md](Tests/Home/README.md) covers interface and model tests. Run `NEKO_AI_LIVE=1 Tests/HomeModel.command` to include live generation in the local model harness.

## Recall a story

Describe a scene to Mika even if you can't remember the title. A question and a fragment without punctuation can trigger the same identification process. The card suggests a possible match and lets you add a clue. Questions about numbers, explicit titles and recommendation requests have dedicated views.

With chat enabled, Mika asks OpenAI or Anthropic to interpret your clues and suggest possible titles. Neko checks candidates against keywords, meaning, format and edition. [Mika](Mika.md) describes the matching process. Building plot indexes requires no cloud keys.

## Conversations and quality checks

- Press **⌘J** and try “¿Cómo activo la reproducción automática?”. The guide links to Neko's settings panel, shows the current state of toggles and leaves the decision to you.
- Search favors exact titles over sequels. Ask “¿Cuánto puntúa Naruto en AniList?” and follow up with “¿Y ahora según MyAnimeList?”. A source without data leaves the reference edition intact.
- For a genre rating query, Mika compares the highest scores in the evaluated selection using the same sources. If a provider cannot answer a plot question, Mika shows **Chat paused**. Choose **Catalog only** to search the index yourself.
- The [assistant architecture](Mika.md) explains how the service selects a provider. The [historical WebKit scenarios](Tests/MikaScenarios/README.md) supply regression questions for older releases. Use the [current checks](#verify-mikas-orchestration) to verify provider routing.

## Identify a title from clues

Press **⌘J** and describe what you remember. Try “hay una serie de dos hermanos que son alquimistas, como se llama?”. When both adaptations match, the 2003 and 2009 versions appear separately, each with its year, cover and episode count. “¿Cuántos episodios tiene la segunda?” follows the card order. To narrow the result, select **Add a clue** or type “¿Y la de 2009?”. A vague memory may need another detail.

- The provider can propose up to three titles. `Service/Director.swift` selects the identification path. `identify.js` queries the local SQLite database through `Knowledge.swift`, compares words, characters and themes, and retains edition and format. A theme match, a year or a model suggestion alone cannot establish identity.
- The supplemental index groups 35,617 relationships across 10,553 works and 114 concepts. Another resource gathers vocabulary from 2,439 public synopses. Their coverage overlaps. The client builds word lists in memory on the first identification request. Bundled data includes neither questions nor history. For regeneration instructions see [Plot clues](Tools/Clues.md).
- External catalog sources may receive the verified canonical title to find an edition. This path never sends them the free-form description. Only catalog matches have library actions. **Search in Neko** checks the availability of references. Neko verifies current video availability when playback starts.
- The clue view preserves numbering and edition details. Questions about a character in a known work or about statistics use the conversation or data tools. Interpretations can be wrong, and the index is incomplete.
- Run `node --test Tests/Identify.test.cjs Tests/MikaRouting.test.cjs` for local matching and routing checks. The [live check](#verify-mikas-orchestration) includes two descriptions of remembered scenes.

## Adaptive responses in Mika

Press **⌘J**, try “Recomiéndame algo según mis gustos” and then “Dame otras”. **Covers** and **List** switch that turn's layout without calling the model or changing the order of the options. Saved responses reopen in their original layout. The My List shelf, similarity explanations and searches share the same editing controls.

- **Compara los episodios de Naruto y Frieren** places the two entries side by side. Add “Death Note” and put each title in quotes to see a chart per title. Relative bars appear only for comparable measurements.
- **¿Cuántos episodios tiene Naruto?** offers **Plan a marathon**. Its controls adjust the daily pace and calculate the first seven days in memory. The estimates assume you start at the beginning. The adjustment leaves history untouched and schedules no reminders.
- **¿Qué dicen las reseñas de Frieren?** lets you inspect samples from each available provider and see what contributes to the rating.
- `scenes.js` uses intent, data and the number of titles to compose the response. `discovery.js` defines browsing variants. The model never supplies executable HTML. Layouts support the profile color, narrow panels and reduced motion. Run `python3 -B Tests/Scenes/matrix.py` to check the layouts in WebKit.

## Facts and comparisons in Mika

Press **⌘J**, enter “¿Cuál es la serie que más capítulos tiene?” and try “¿Y la segunda?”. Other examples include “¿Cuántos episodios tiene Naruto?”, “¿Y si veo 2 episodios al día?”, “¿Qué series tienen más episodios que esa?”, “¿Cuánto dura cada episodio de Frieren?”, “¿Y para Naruto?” and “¿De dónde sale esa cifra?”.

- With chat enabled, the provider interprets questions, including greetings and calculations. The local tools validate the request and calculate answers using indexed counts, durations and dates. A query outside their coverage may prompt clarification or a missing-data notice.
- The quantitative table contains 21,812 editions. A ranking requires a valid measurement, cover, MyAnimeList or AniList identifier and at least two reference links. Links establish neither votes nor independent verification. Series include TV and multi-episode ONA releases. The initial episode ranking covers 4,944 Japanese productions. **All origins** expands that to 8,786, including productions of unknown origin. Minimum episode counts favor completed series. You can specify another status.
- The count dates from **July 4, 2026** and may differ between entries. A single broadcast may contain multiple stories. Seasons remain separate. Neko merges duplicates by identifier and edition. Estimated total series runtime multiplies the episode count by typical minutes per episode, without breaks. Feature films use the runtime on the entry.
- **Search in Neko** checks the connected catalogs for an edition. References without a local edition have no library or player actions. To query the loaded catalog, ask “¿Qué serie tiene más capítulos en Neko?”. The comparison uses up to 200 entries in memory without testing every video. To compare saved titles, ask “¿Qué serie de mi lista tiene más episodios?”.
- Run `node --test Tests/Facts.test.cjs Tests/Curator.test.cjs` and `Tests/Knowledge.command` to check measurements, follow-ups and index access.

## Genre rankings in Mika

Press **⌘J** and ask “¿Cuál es la serie mejor calificada de los géneros que me gustan?”. Tags show the genres Mika used. Each title must match at least one genre and respect exclusions. Among editions with comparable scores, the highest public average in the sample takes first place. **Sort by affinity** helps you choose among the displayed entries according to your profile.

- Genres you choose in **My profile** come first. If you haven't chosen any, Mika can infer up to three from your favorites and the activity your settings permit. If data is missing, reply with a genre for that query or open **Choose my genres**.
- Try “¿Y en películas?”, “¿Y según MyAnimeList?” and “¿Y solo de fantasía?”. **First title's rating** explains the same numbers and sources shown on the card. A new question prompts a fresh choice of format and source.
- “Que todavía no he visto” excludes titles with progress recorded in this profile's history. Mika has no information about viewing outside Neko.
- Rankings use available public lists and entries known to Neko with verifiable ratings. Mika indicates how many editions it could compare. Positions may vary by source or date.
- Run `node --test Tests/ProfileQueries.test.cjs Tests/Scoreboard.test.cjs Tests/Scenes.test.cjs` to check interpretation, filters and the interface. `Tests/MyAnimeList.command` checks the queue and cache.

## Ask Mika about ratings

Press **⌘J**, type “Busca Sousou no Frieren” and follow up with “¿Qué series hay mejor calificadas que esa?”. If the reference is ambiguous, choose one of the cards. **How it's calculated** explains the scores and exclusions from the current turn. **Analyze reviews** requests samples from AniList and MyAnimeList. **Does it suit me?** uses your profile on this Mac to assess how well the entry fits your tastes. Try “Compara las notas de Naruto y Frieren” followed by “¿Y según MyAnimeList?”.

- `Reception.swift` combines up to 50 AniList entries and 100 MyAnimeList entries via Tenrai per format. It checks edition, IDs and IMDb data when a match exists. The first load of the IMDb index can continue in the background. `ReviewSample.swift` processes reviews selected for helpfulness in memory without storing the text or usernames. The median and theme mentions describe that sample.
- `reception.js` combines the sources with Neko entries and ratings, local index metadata and profile signals. It excludes duplicates and distinguishes seasons from entire series. `Service/Consensus.swift` calculates scores from a numerical table. Every row in a comparison uses the same combination of sources. Multiple sources carry equal weight. Broad rankings use the most diverse combination with sufficient coverage. Personalized order is independent of the public rating.
- Providers receive catalog identifiers or titles and search parameters. History and preferences stay on the Mac. Results cover a sample, depend on available data and provide no guarantee that the video has been tested. Disabling **Online ratings** suspends these queries.
- `Tests/Reception.command` and `Tests/ReviewSample.command` check live source matching and review analysis. `python3 Tests/Consensus.py /ruta/Neko.app` checks the signed executable's numerical engine, including missing sources, ties and rounding.
- `Tests/Leaderboard.command` checks live AniList responses and query validation.
- `node --test Tests/Scoreboard.test.cjs` checks questions, references and turn recovery.
- `node --test Tests/ProfileQueries.test.cjs Tests/Scenes.test.cjs` checks personal queries and the presentation of verified data.

## Set up with Mika

Open **⌘⇧P → Set up with Mika**. Choose genres to tailor the Favorites list to your tastes. Neko alternates between related title families and shows trends when current data is available. Mark a title with a heart to enable Similar picks. See others uses your draft selections for the next batch. Typing a title searches for local matches. Search can query catalogs and resolve alternative titles. The last screen previews up to three Home recommendations before saving. Skip closes setup without applying your draft.

- `shortlist.js` computes Favorites suggestions and filters for the dice button. `starters.js` includes 282 directory entries ranked by popularity on December 26, 2026. When choosing favorites, Neko adds a sample by genre and format from the Explore index. It also considers featured titles, Atlas trends, favorites and permitted activity signals. Selection uses each title's metadata and profile preferences. It excludes hidden, dismissed and adult entries.
- `Tools/starters.py` matches public JKAnime directories against the derived local database described below. To prepare a release, place the HTML pages from `/directorio?tipo=animes&filtro=popularidad&p=N` and the equivalent with `tipo=peliculas` in a staging directory, naming the files `animes1` through `animes12` and `peliculas1` through `peliculas6`. Run `python3 Tools/starters.py DIRECTORIO AAAA-MM-DD` in a working copy. The date is the capture date. The client neither bundles the pages nor requests them in bulk. Source content can change.
- `curator.js` and `taste.js` use the same selection for the summary, Home and profile requests in Mika. Try “Para mí” and “Más opciones”. Dismissing a recommendation leaves the title available in explicit searches. `signals.js` can suggest a common genre or a format when there is enough evidence. User choices and learning permissions take priority.
- `tuning.js` offers playback tips based on settings and, when the profile permits, technical measurements available in `routing.js`. Click a tip to change one setting. Undo it in the same panel. Privacy settings stay under user control.
- Verify with `node --test Tests/*.test.cjs Tools/editorial.test.mjs` and `Tests/Library/run.sh`. Tests cover genres, searches, profiles, editing, undo, exclusions, selection continuity and panel width.

## Index, search and playback

The local reference index and playback sources operate independently. Press **⌘J** to open Mika. Try “Una serie de viajes en el tiempo”, “Busca Spirited Away” and “Quiero ver un anime sobre voleibol”. For a new release, also check regular search and What's New.

- **Public data.** `Resources/NekoIndex.sqlite` derives from [manami-project's anime-offline-database, release 2026-27](https://github.com/manami-project/anime-offline-database/releases/tag/2026-27), updated July 4, 2026. It is available under ODbL 1.0 and DbCL 1.0. [Resources/NekoIndex.LICENSE](Resources/NekoIndex.LICENSE) contains both licenses. The source distribution includes the derived database, transformation and vector generator. It omits videos, synopses from that database and image files. Neither the original project nor its sources endorse Neko.
- **Preparation.** `Tools/index.py` inspects 41,537 records and retains 35,784 after filtering titles, statuses and tags. It normalizes names and translates motifs into Spanish. The 197,691 entries count name–identifier pairs, including aliases for the same title. It computes 11,432 vectors for unique combinations of genres, motifs and themes. Several works share a vector. Titles without useful tags remain searchable by name. Training never uses personal history.
- **Local engine.** `Knowledge.swift` serializes access through a Swift actor. It opens the database read-only without an HTTP server and searches aliases and [FTS5](https://www.sqlite.org/fts5.html) with BM25. When the system has the correct revision and dimensions of [Spanish NLEmbedding](https://developer.apple.com/documentation/naturallanguage/nlembedding), it can query vectors. The bundle stores them as 8-bit integers. On demand, the engine expands them to Float and normalizes them. Accelerate computes cosine similarity. Switching profiles, disabling AI or starting playback releases the vectors. Without the model, name and text matches remain available.
- **Ranking.** Explicit motifs require a match before ranking by additional clues, metadata, similarity and diversity. Open searches combine text and vector ranks. The median from the reference file breaks retrieval ties and never contributes to the public average. Selection respects the profile's exclusions, format, timing and progress for up to four suggestions.
- **Availability.** `knowledge.js` enriches the featured section with grouped lookups of up to 96 names per call. To expand results, it sends up to three reference names per query to general catalogs. Adding a new entry requires a compatible identity and a listed episode. An index entry alone never serves as a playback link. Sources may fail later. The app resolves the playback route when playback starts. `Atlas.swift` maintains a separate trends cache. No private network service is required.
- **Freshness.** With learning enabled, a temporary inverted index adds up to 512 general entries from Explore and detail pages during a session. It excludes raw searches, players and progress. Reloading, clearing progress, switching profiles, quitting the app or disabling learning discards the index. Live catalogs remain available regardless of the installed database's date.
- **Upgrades.** `ProfileStore.swift` limits imports to the original local profile and stops returning older records once a unified library exists. `library.js` normalizes input. Intentionally empty lists take precedence. Original bookmarks survive edition resolution.

### Rebuild and verify

The app ships with the index ready to use. To regenerate this release from source, you need Xcode with Natural Language support, the Spanish model, Python 3 with FTS5 and zstd. Run `Tools/prepare-index.command` from the working copy. It also accepts the path to the original compressed archive. The script verifies the input's SHA-256, builds the database in a temporary folder, checks integrity and sizes, then replaces the source resource. It never writes into a signed app. Run `Tests/Knowledge.command` and then `./build.command`. For another release, verify provenance, license and schema, then update the version and digest together.

The distribution uses revision 1 of the 640-dimensional Spanish model. Regression tests compare known cases in both modes. Results can change with a different dataset version. These tests establish neither overall accuracy nor the availability of every video.

## Using Mika

Press **⌘J**, ask “Una película de aventura sin terror”, click **Compare** and ask “¿Cuál de estas dura menos?”. Also try “Tengo dos horas para una película” or “Quiero algo para desconectar”. Requests with a time limit require a known runtime. For episodes, Neko compares the runtime per episode. Entries may have incomplete data.

### How Mika makes decisions

1. **Interpretation.** Every new online chat turn goes through Neko's server, including greetings and follow-ups. It selects OpenAI or Anthropic according to the task, complexity, available models and remaining budget. You can start as a guest without API keys. Click the provider label on a reply to see the model and the tools Mika used.
2. **Tools.** `SecondOpinion.swift` checks the provider, model and response fields. `Service/Director.swift` and `curator.js` resolve references, validate title matches and use catalog data to calculate figures and rankings. Personal results come from the active profile. Only an explicit command can save a title.
3. **Adaptive views.** Neko chooses a layout on the Mac based on intent and verified results. `scenes.js` builds cards, charts or lists from app data. Model output cannot supply executable HTML or issue commands.
4. **When chat pauses.** If service access fails or an answer cannot be verified, Mika shows a temporary notice and keeps your typed question available. Depending on the issue, you can try again, check your quota or unlock the account. Choosing **Catalog only** turns off online chat and analysis for that profile. Select **Enable chat** to turn them back on. Apple Intelligence never takes over the conversation.

### Privacy and quota

Use **⌘⇧P** to open **My profile → Mika and my privacy**. **Use AI in Mika** and **Chat and online analysis** start enabled. To retain local personalization while disabling online AI, turn off only **Chat and online analysis**. On supported Macs, Apple Intelligence can still assist with setup, Home, search and title analysis.

- **Data sent.** Neko sends the current public question and up to four relevant public entries over TLS. The server and provider can read this content. For private actions such as opening your list, resuming a show or reviewing your tastes, only the action type goes into the prompt. Account authentication and quota checks happen separately. Conversation history, favorites and progress stay out of the prompt. Avoid entering personal information. [Privacy and retention details](Mika.md).
- **Quota.** Guests have up to 8 analyses per installation each day. Linked accounts have up to 40 across all profiles and devices. The quota resets at midnight in Colombia. Each new online turn uses the shared analysis allowance, even if you repeat a question. A failed attempt can count once the server reserves capacity. Service limits can also pause chat before your balance reaches zero. Choose **Refresh Mika quota** to check the balance.
- **Previous installations.** If **Delete old keys** appears, you can remove the local credentials earlier Neko versions used. This affects all profiles on the Mac. Online analysis keeps its configuration.

### Planning on the Mac

Neko launches `Contents/Helpers/NekoService` inside its signed bundle to handle local decisions. The process uses private input and output channels without opening ports. It accepts `health` and `direct` with JSON messages up to 48 KiB per line. Neko's server handles access to AI providers and validates responses. Batch index preparation uses [Node.js](Tools/README.md) and separate storage.

### Verify Mika's orchestration

From the project root, build with `./build.command` and test app decisions with `python3 Tests/Director.py dist/Neko.app`. Run `Tests/SecondOpinion.command` for the bilingual provider contract and `Tests/Native.command` for WebKit boundary checks. These checks make no paid model requests.

For a separate live check, `Tests/MikaLive.command --live` sends **five billable requests** through Neko's production service using a temporary guest identity. It covers identification, a private list request, analysis and comparison across Spanish and English. It consumes production quota and budget. The service selects the provider for each turn.

“Guarda la segunda en mi lista” requires an unambiguous reference. Neko resolves it against the numbered choices and checks whether the title is already saved. The model's interpretation cannot execute this action.

### Check online analysis

1. Open **My profile → Mika and my privacy** and check the guest quota. With a linked account, verify that both Mac and iPhone show the same quota after selecting **Refresh Mika quota**.
2. Ask a public question and click the provider label to check which model answered. Repeat the question after the first answer arrives. A new chat turn requests a fresh response. Reopening a saved turn or changing its layout uses the existing result.
3. Turn off **Chat and online analysis** and check the **Catalog only** label. Search for a title and open your list. Choose **Enable chat** when you want online answers again.
4. To check server controls, install dependencies and run `npm --prefix Deploy run api:test`. Contract tests do not measure model availability. See the [Mika operations guide](Deploy/Mika.md) for service checks and the [index guide](Tools/README.md) for catalog validation.

### Separate local regression tests

`node --test Tests/*.test.cjs Tools/editorial.test.mjs` includes privacy, continuity and card checks. `Tests/Reason.command` checks question and answer validation. `Tests/Episode.command` rejects incorrect episodes and editions, identified previews and future dates. `Tests/Panel/run.sh` verifies file reading and local responses without credentials.

## Recommendations, analysis and video

Mika offers four steps per profile. Skip or repeat them from **⌘⇧P → Set up with Mika**. Apple's model interprets free text and the app checks proposals against Neko's vocabulary. On confirmation, the questionnaire saves selected genres, favorites, exclusions and format. Favorites searches use titles. Neko discards the questionnaire text and keeps any other preferences on an existing profile.

### Local engine

- **Atlas.swift** groups simultaneous queries for AniList's global trends and keeps a partial index of up to 24 works on the Mac. Data stays fresh for one hour. The app revalidates older copies up to a maximum age of one day. Only identified library matches appear. **Online ratings** also controls this lookup. The trends query excludes profile data.
- **radar.js** matches results by identifier, name, format, year, part and season where available. It rejects ambiguous matches. When you open **Mika's analysis**, the model receives only a length-limited synopsis and a list of permitted themes. The response can be reused throughout the session. An [optional editorial index](Tools/README.md) built from supplied entries can show an analysis from OpenAI or Anthropic with its source identified. The app contains no AI keys.
- **taste.js** combines themes, format, genre, studio and activity date. Finishing or advancing changes the signal. A dated record's weight is inversely proportional to one plus its age in days divided by 60. An abandoned first episode or movie counts only between 60 seconds and the quarter mark, with at least one minute of observed progress. A penalty requires two distinct titles of the same genre within 30 days, and either 48 hours must have elapsed or the titles must have been removed from Continue watching. The −1.75 adjustment never penalizes a favorite or selected genre and never hides titles. Disabling learning removes these signals. Resuming overwrites the record.
- **ratings.js** keeps overall scores deduplicated. It separately calculates the median of three to eight ratings from featured AniList reviews, using the numeric [Review score](https://docs.anilist.co/reference/object/review) field without review bodies. Large differences among those ratings weaken the score's role in breaking ties. Missing data never counts as a bad rating.
- **Playback** reuses an alternative's preparation time in Auto. It distinguishes cold starts from resumes using a standby stream and counts repeated stalls. To switch because of slowness, the player needs an alternative with recent evidence of playback. Manual controls and switching on failure remain available. Playback never waits for AI. Older samples that did not distinguish preloading expire after six records or seven days.

### Focused checks

Run `Tests/Atlas.command` to check caching, expiration, filters and API limits. `NEKO_ATLAS_LIVE=1 Tests/Atlas.command` includes a live query. `Tests/Editorial.command` checks imports. `node --test Tests/*.test.cjs Tools/editorial.test.mjs` also tests both providers with simulated responses. [Tools/README.md](Tools/README.md) explains credentials and options for processing your own batch. The simulation requires neither credentials nor internet access.

## Profiles and Mika

Open **My profile** with **⌘⇧P** or click your avatar and choose your name. Under **Profiles**, use **Change primary** to pick the default viewer on this Mac. **When Neko opens** chooses between the primary profile and the last viewer. Changing this preference leaves the original library, progress and settings with their owner.

**Edit profiles** lets you rename, reset or remove a viewer. Choose a new primary before removing the old one. **Reset Neko on this device** erases all local profiles and returns to setup. Check your [recovery options](Backend.md#primary-profile-and-local-reset) first. This action preserves server copies and other devices.

Each profile keeps separate data under the current macOS user. [Sync your profile](Backend.md) from **Preferences → General → Account and sync**. Anyone with access to this macOS session can switch profiles. Each switch clears temporary WebKit data. Neko can reuse the public ratings index and catalog caches.

- Activity counts titles in My List, completed episodes and movies, titles in progress and likes. It uses available history, including compacted episodes. A series can have watched episodes and still be in progress. Statistics and Mika exclude 18+ entries. Playback settings and general library behavior stay unchanged.
- Choose genres and use **Like** or **Not interested** on title pages or Mika cards. Each set keeps up to 200 recent choices. Review and remove them in **My profile**. Dismissing a title removes it from recommendations. It remains available in search and My List. The personalized row appears on Home when there are matches.
- **⌘J** opens Mika. Try “Algo como Naruto”, “Solo películas”, “Otra de menos de dos horas”, “Busca Frieren”, “Analiza mis gustos” or “¿Qué puedo seguir viendo?”. Each turn displays up to four matches. Click a cover or title to open its page. **More like this** uses that entry as the reference.
- In **Mika and my privacy**, adjust learning from My List and progress, AI use, online chat and conversation storage separately. All four controls start enabled on new profiles. Turning off learning preserves explicit choices. Chat saves the last 12 exchanges per profile. Disable storage to delete that copy and switch to a temporary session that clears when the panel closes. Clearing chat and clearing progress are separate actions.
- On supported Macs, [Apple Foundation Models](https://developer.apple.com/documentation/foundationmodels/generating-content-and-performing-tasks-with-foundation-models) help with local tasks. Chat works through Neko's server even when Apple Intelligence is unavailable. An Apple Intelligence label in an older saved conversation identifies the model used at the time.
- For [online chat](#privacy-and-quota), Neko limits what it sends to the provider. For catalog search, sources may receive a title, genre or format filters and entry IDs. Avoid typing personal information. Generated answers can be wrong. Results reflect a sample of the catalog. Neko checks video availability at playback time.

### How personalization works

`ProfileStore.swift` separates preferences by stable identifier. `Browser.swift` rejects messages from old sessions. `Companion.swift` uses an ephemeral session and [structured generation](https://developer.apple.com/documentation/foundationmodels/generating-swift-data-structures-with-guided-generation). Local tools can suggest filters and preferences. The separate `secondOpinion` bridge handles online chat. Generated text cannot create entries, execute commands or choose video URLs. `curator.js` queries existing sources, validates matches and cancels pending results when you switch profiles. `studio.js` displays controls and conversations.

`taste.js` applies explicit weights. A selected genre contributes 8 points. Only one signal counts per title, in priority order from Like (6) to My List (3) to history (up to 3 according to progress and age). Ranking also considers the studio, relationship to the reference entry and diversity. It excludes known upcoming releases and requires verifiable runtime when you set a time limit. The app recalculates preferences from activity and lets you correct them. It never trains a model on your library.

## Ratings

On a title page, click the star below the controls to compare published scores and vote counts. Click again or press **Esc** to collapse the breakdown. Queries run in the background and leave video server order unchanged.

- **Neko rating** converts scores to a ten-point scale and calculates the arithmetic mean across comparable sources. Each source has equal weight. A single score appears as is. Vote counts appear separately, since one person may vote on multiple sites.
- Neko reads JKAnime entries without mixing likes into the score. When JKAnime shows the exact same figure as MyAnimeList or its catalog copy and has no vote count, Neko treats it as a duplicate. Two independent scores could coincidentally trigger this rule. AnimeAV1 and HentaiLA show MyAnimeList scores. TioAnime may supply an identifier even without publishing a score. Hentai.tv shows the average across rated episodes.
- Neko checks available IDs, title, year and format to avoid ambiguous matches. [AniList](https://docs.anilist.co/reference/object/media) supplies its weighted mean out of 100. [MyAnimeList queries through Tenrai](https://api.tenrai.org/documentation) use the verified numeric ID. [Tenrai](https://api.tenrai.org/faq) is an independent intermediary. Its numbers may lag.
- [IMDb](https://data.imdb.com/non-commercial-datasets/) supplies the weighted rating and votes for the entire series or movie. Neko matches IDs on the Mac using [Fribb](https://github.com/Fribb/anime-lists). If a title specifies a season or part, or multiple installments share an IMDb series, the score appears for reference and stays out of the average. Missing data never becomes a zero.
- **Preferences → Online ratings** is enabled by default. Turning it off preserves scores already shown on catalog pages. Crunchyroll availability lookups work independently. Adult titles use only ratings from their own catalogs.
- The first IMDb lookup downloads two indexes totaling about 15 MB. The app caches a reduced selection on the Mac for 24 hours. If an update fails, it accepts a copy up to seven days old. The index excludes your history and is distributed separately from the app. This feature is intended for [personal, noncommercial use](https://help.imdb.com/article/imdb/general-information/can-i-use-imdb-data-in-my-software/G5JTRESSHJBBHTGX).

Information courtesy of IMDb (https://www.imdb.com).

## Continue watching

**Preferences → Video preloading** is on by default and may increase data usage. Turn it off to begin loading only when you open the player. Configure autoplay and history separately for each catalog.

- When **Play next** is active, Neko can start looking for links during the last 42 seconds. In the last 38 seconds it evaluates how much uninterrupted video remains buffered and how fast that buffer is shrinking. If there is room, it prepares the next episode paused and muted using the usual quality and language selection.
- Neko releases the standby player if the buffer is at risk of running out. It can reuse the selected episode without repeating the search. After releasing a standby player for this reason, Neko waits until the ending has loaded before preparing video again. Pausing or seeking triggers another position check.
- Low Data Mode and networks macOS marks as expensive suspend speculative preparation. The profile toggle and requested playback stay intact. Press **I** to see the estimated number of available seconds at the current speed. The viewer may update this figure in chunks.
- The six-second end notice adjusts to playback speed. Press **Esc** or **Cancel** to stay on the episode. At the actual end, Neko advances without another countdown. Single-file movies end on their closing screen.
- With **Remember progress** enabled, leaving a compatible video midway retains the paused session for up to 90 seconds. Press **⌘⇧S** or **Continue** to resume. On launch, Neko may prepare the last unfinished anime video on Home. For other titles it starts loading when you hover over or focus a resume option.
- Neko keeps one standby video. It releases it when you switch videos, hide the window, lose connectivity, clear progress or disable preloading. Preparation leaves history untouched. Startup may take longer if the viewer lacks compatible controls, the connection is slow or WebKit discards the data. Temporary standby requires a connection. Use Downloads to keep a file.

## Movies and specials

Find a movie under **Explore → Format → Movies**. You can also paste the URL of its page or video with **⌘K**.

- The page shows the original poster and, where available, alternative title, year, runtime, synopsis, genres and studio. After opening a recommendation, click **Back** to return.
- **Watch movie** opens Neko's player. With history on, **Continue** restores the saved position. The button to its right lets you **Watch from the beginning**. The eye marks a movie as watched. The checkmark undoes that action. When the movie ends, return to the page or watch again.
- **Ends at…** estimates the local finish time from the remaining runtime and selected speed, excluding pauses and network delays. The file's duration replaces the catalog runtime when available. Without a reliable duration, the estimated finish time stays hidden.
- Navigate split movies by **Parts**. Standalone specials, shorts and OVAs use the individual page when the format and video count confirm it and the work is no longer airing. TV series retain episode navigation even when only the first episode is available.
- Crunchyroll remains optional. Titles without local copies keep their pages. When the catalog cannot confirm a video, Neko avoids creating a fictional first episode.

## Continuous lists

- In **Explore** and **Search**, scroll down. Neko requests more results as you approach the end. The floating arrow returns to the top. If a request fails, click **Retry** without losing previous results.
- In **Episodes**, keep scrolling or enter a number in **Go to episode** and press Return. **First** and **Last** jump to the beginning and end of the list. A direct link to a distant episode opens the relevant section.
- **Home** prepares cards for nearby rows. **What's New**, **My List** and **Related** also create cards as you scroll. These views stop at the end of the available data.

### How loading works

**Catalog.** Each source tracks how far it has responded. Identical pending requests share a response. Explore and Search can reuse up to 18 recent responses for 30 seconds. Checking copies for playback queries the catalog again. Neko compares incoming titles against displayed ones to prevent duplicates. If another source arrives while you're still at the top without a focused card, it joins the first batch. While you're reading, its entries go to the end.

**Navigation.** Changing a query or filter discards previous responses. The app retains up to three recent Explore states in memory so you can return from a search. The active list keeps metadata for results you've browsed. Very long sessions can increase memory use.

**Interface.** The grid keeps row heights stable and renders the visible area plus two rows on either side. It tries to preserve the reading position during window resizing. The episode page prioritizes the visible area and requests up to two blocks concurrently. When its local cache exceeds eight blocks, it removes older ones except those the view still needs. Some catalogs return the entire index with the title details. Scrolling never starts playback.

## Catalogs and playback

Neko combines five catalogs and a selection of seven channels on Home, in What's New and in search. Click **Play** to select a copy automatically. Only an explicit Crunchyroll action opens the browser. Channels play inside the app. Playlists and multi-episode compilations stay separate from individual episode history.

Neko groups matches by title, alternative names, year, format, season, part and episode number. Before switching copies, it checks the entries and available numbering. Missing episodes join the regular list when Neko verifies a match. Ambiguous results stay separate.

Click the eye on an episode to mark it as watched and the checkmark to undo. If you had already started the episode, you recover the previous position. History must be on for that content. Use the clock in the toolbar or **⌘⇧S** to continue the most recent unfinished episode.

## Watch anime

1. Open **Neko.app**. Use the top bar to return to **Home**, filter the catalog in **Explore**, check **What's New** or open **My List**. Press **⌘K** to search by title.
2. Click **Play** on the featured section to start the featured series or **Continue** to resume. Open **Episodes** to choose a specific episode. For a long series, type the number and press Return.
3. Use the gear menu to change playback priority, language and speed where available. Neko handles the connection.
4. Return to **Home → Continue watching** to resume an episode. When only one or two series are unfinished, they appear in a compact row. Neko saves progress when the server lets it read the video position.

For series, Continue watching and the title page use the next known episode after you finish the previous one. Removing a card from the row preserves series history. Explicitly seeking to zero lets you restart an episode. To clear progress across all sources, including older versions, open **Preferences → Clear progress** and confirm. My List and settings stay intact.

If you paste an episode URL, **⌘R** retains that episode. **Esc** cancels a pending query. For series with gaps in numbering, search by number uses published episodes.

## Quality and stability

Open a movie or episode and press **I**, click the gear or click the resolution indicator. A reading of 1080p indicates the incoming image height. **Startup** measures the time between Neko's playback attempt and the first video advance. **Buffer** shows continuous seconds loaded ahead. **Stalls** counts waits of at least 350 ms after startup, excluding pauses and manual seeks. Hover over the count for total stall time.

- **Auto** is the default. Among servers compatible with Neko's player, it favors the highest stable resolution. It also considers startup time and recent failures.
- **Quality** gives more weight to resolution. **Smooth playback** favors continuity and startup time. This preference stays on the Mac.

The app checks copies of each video in parallel. For full movies, Auto initially favors JKAnime over third-party viewers with no prior measurements. Actual measurements of quality, loading and stability take precedence over that initial preference. During recovery, Neko avoids switching between a single-file movie and a split edition. When one copy is available and others are pending, the usual comparison window is 480 ms in Auto, 110 ms in Smooth playback and 950 ms in Quality. If the preferred language is missing, Neko may wait longer before starting. These windows apply to selection. Time to first frame depends on the video and connection.

When enough measurements exist, Neko compares video height, startup, wait time, recent errors and dropped frames. On a first attempt, quality is an estimate. If playback fails, it tries to recover the same episode and language while retaining position. It discards duplicate links and keeps the browser closed on failure. Changes in priority apply to the next connection.

Neko can keep data and links for up to three episodes in memory for 90 seconds. The standby video is separate. The **Ready** indicator requires at least two continuous seconds of playback at the chosen speed from the starting position. With less than that, Neko can still reuse the session when the current video ends. [WebKit](https://webkit.org/blog/7734/auto-play-policy-changes-for-macos/) restricts autoplay. [Preload](https://web.dev/articles/fast-playback-with-preload) is a browser hint. Neko checks availability against [buffered ranges](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/buffered). Embedded YouTube viewers and some Hentai.tv viewers use their own controls and may limit measurements, shortcuts or progress tracking.

## Crunchyroll in Colombia

Home keeps **Continue watching** first, followed by **Also on Crunchyroll**. Cards in that row open the Neko page. The T1 badge refers only to the first season checked. My List and Explore prioritize regional matches unless you select a manual sort. An exact title takes precedence in search. Other titles, the chronological order in What's New and rankings keep their own criteria.

**Play**, **Continue** and episode buttons use Neko's player. **Watch on Crunchyroll** opens the official page in your default browser. Subscription access and progress there depend on the account in that browser. Neko never reads Crunchyroll credentials, launches another app on server failure or treats a visit as a watched episode.

In **Preferences**, change Colombia to another region or disable **Prioritize in catalog**. Entries, sources and links stay in place. Selecting another region without verified data removes Colombia's priority. See the [regional selection and its sources](Colombia.md).

The initial selection includes 12 first seasons checked on December 26, 2026. Priority expires after 45 days. Links to the series remain. When you open other anime entries, Neko queries AniList by title in the background for edition-specific links. An AniList link alone grants no regional priority. HentaiLA and Hentai.tv are excluded from automatic AniList and TMDB queries.

### Optional regional refresh

If the Neko process receives a TMDB read credential through `TMDB_READ_TOKEN` or `TMDB_API_KEY`, it checks TV series availability when you open their pages. Without a credential, it skips that check and the included Colombian selection works until it expires. Neko verifies title, premiere year and season. Only a direct Crunchyroll subscription offer grants priority. The Amazon channel is excluded. Live matches stay in memory for one hour. Order updates when views reload, so cards stay still while you browse. Neko stores no TMDB key in the project and shares none with WebKit.

Offers come from JustWatch. [TMDB season provider documentation](https://developer.themoviedb.org/reference/tv-season-watch-providers). This product uses the TMDB API but is not endorsed or certified by TMDB.

## Search and links

Click **Expand search** to look up alternative names through AniList. Integrated results stay in place. If another entry only has a Crunchyroll link, Neko checks again for internal episodes before presenting the external action as primary. A lack of internal results does not establish exclusive rights. Opening Crunchyroll requires a click and leaves the episode's watched state unchanged.

Save international entries in **My List**. When an unambiguous local match appears, Neko updates the bookmark while keeping the original.

## Browse Home

The featured area combines catalog stills and series posters. The selector has a bar per series. Click a bar to go straight to a title, or use the arrows to move to the previous or next one. You can also swipe horizontally with two fingers over the featured area. The pause button stops automatic rotation. Click it again to resume.

Rotation pauses while you read a title page, use the featured controls or scroll down the catalog. When you return, the bar resumes where it stopped.

Swipe horizontally with two fingers on the trackpad to browse a row, or click the arrows next to its title. In **Latest episodes**, each card opens the indicated episode. When you leave the video, Neko returns to the original card and updates its progress bar. If you came from a detail page, it highlights the last episode opened.

## Surprise me

Click the dice in the top bar to discover a title. If you've set preferences, Neko prioritizes profile recommendations and verifies the title page and its episode or movie list. Choose **Another series** for a different suggestion or **Previous** to restore the one you just left. During a search, Esc cancels the change. When a page is open, Esc closes it and returns focus to the dice.

From the same screen, save the series to **My List**, select an episode or continue from where you left off.

Hover over a card or focus it with the keyboard to see its actions. Click the list icon with a **+** to add the series to **My List**. Click again to remove it. Returning from another section with Esc or closing search restores the reading position of the page and its rows.

| Key on a card | Action |
| --- | --- |
| ← · → | Move to the previous or next card in the row |
| ↓ | Focus the first card action |
| ↑ | Return from the actions to the card |

## A unified catalog

Home, Explore, What's New, My List and Continue watching combine available sources. Rankings use JKAnime's order. Initial letter, genre and year filters are shared where the data is compatible.

If a source is slow or fails, you can keep browsing the others. The indicator next to your avatar warns when the catalog is incomplete. Press **⌘R** to refresh it.

HentaiLA and Hentai.tv are for adults aged 18 and older. Adult titles appear in the same rows from the start, with a name and a text-only card. **Preferences → Show 18+ images** enables images from those catalogs for the session. Quitting and reopening the app hides them again. The catalog uses titles, tags and synopses to restrict results to works about adults. Information may be incomplete, and the filter may omit series.

Press **⌘K**, paste a series or episode URL from any of the five web catalogs and press Return. When Neko recognizes an episode, it opens the title page and highlights that episode. Click **Play** to watch it.

Neko imports previous lists. Verified editions share progress. Matching identifiers from different catalogs alone cannot merge series. History is on by default in Neko's player. Preferences provides separate settings for anime and adult content. Adult autoplay starts disabled. **Clear progress** deletes history from the unified library.

## Preferences and shortcuts

The cat avatar opens settings for animation, featured title rotation, video preloading, ratings, autoplay, progress and filtering. Turning off **Remember progress** preserves existing history. To delete it, click **Clear progress** and confirm.

If you disable autoplay or cancel the notice during the last six seconds, you can choose the next episode or replay the current one when it ends. At the end of a series, browse the episodes or repeat the last one.

| Shortcut | Action |
| --- | --- |
| ⌘1 · ⌘2 · ⌘3 | Home, Explore and My List |
| ⌘⇧S | Continue watching |
| ⌘⇧M | Enter or exit the mini player |
| ⌘⇧E | Show or hide the desktop panel |
| ⌘4 | What's New |
| ⌘K | Search |
| ⌘D | Add to or remove from My List |
| ⌘R | Refresh |
| ⌘, | Preferences |
| ⌘⇧P | My profile |
| ⌘J | Ask Mika |
| Space or K | Play or pause |
| J or ← · L or → | Skip back or forward ten seconds |
| ↑ · ↓ · M | Raise or lower volume and mute |
| P · N | Previous and next episode |
| I | View resolution, startup, buffer, stalls and priority |
| F or ⌘T | Toggle full screen during playback |
| Esc | Cancel selection or autoplay, close the panel, exit full screen or go back |

## Data and protection

The local interface presents the catalog, title pages and player without comments. WebKit filters known advertising domains and blocks pop-ups. Strict filtering also limits external scripts on episode pages. Disabling strict filtering keeps the basic blocking in place.

The Mac stores your list, progress and preferences. Cookies use a temporary session. Neko queries the five web catalogs at launch and sends search terms to those services. It filters the channel index on the Mac. When you open an anime entry, Neko also looks for the same edition in the other anime catalogs. Direct links go to their original source. Playback servers receive the necessary requests when you open an episode. Neko leaves your browsers and Mac network settings untouched.

Some external providers have their own controls and may restrict shortcuts, playback speed, autoplay or resume. Episode and language availability depends on each server. You may see ads embedded in the video or served from new domains.

Performance records are grouped by source, language and server, without series names or video URLs. Neko uses the six most recent samples per route for seven days. **Preferences → Reset connection settings** clears them without affecting your list or progress. Neko shares metadata requests in memory and lets the player manage video segments. It installs no network services.

When you open a title page, Neko may send the title to AniList. It keeps AniList queries in memory for up to five minutes and Tenrai scores for ten minutes. Opening an international bookmark looks up the title in anime catalogs. During the session Neko also remembers image height per series to distinguish editions with different resolutions. That association stays in memory.

## Build

See [Design.md](Design.md) for design decisions, animations and editable assets.

Use Xcode or its command line tools with the macOS SDK. Run these commands from the project directory.

```sh
./build.command
open dist/Neko.app
```

The app uses SwiftUI and WebKit. Distribution builds also embed the pinned Sparkle framework for [signed updates](Updates.md). Its local signature does not include distribution notarization. Generate the icon in the Icon directory with `swift NekoIcon.swift`. To update it, copy `Neko.icns` to Resources before rebuilding.

[Design.md](Design.md) describes provider images, the logo, icons and interface motion.

- `Sources` contains the window, native navigation, storage and WebKit configuration.
- `Resources/shell.html`, `app.js`, `app.css` and `base.js` make up the interface. `catalog.js` coordinates the `data.js`, `extra.js`, `hl.js`, `ht.js` and `channels.js` adapters for the unified catalog in `catalog.js`. Requests to the second catalog go through `Sources/Source.swift`.
- `Resources/cinema.js` shares text, progress and finish times across cards, the detail page and the player. `cinema.css` defines the movie page layout. `Catalog.presentation` chooses the view based on title metadata and the verified video count.
- `Resources/grid.js` manages grids, reading position and keyboard navigation. `Catalog.feed` in `Resources/catalog.js` handles progressive loading and late results.
- `Resources/plan.js` and `routing.js` select streams and manage retries across catalogs.
- `Resources/player.js`, `player.css`, `remote.js` and `embedded.css` manage the player.
- `Resources/filters.json` contains filter domains and selectors. Rebuild after editing the project.

### Distribute a notarized Mac ZIP

Use macOS 14 or later with full Xcode, a [Developer ID Application identity](https://developer.apple.com/documentation/xcode/creating-distribution-signed-code-for-the-mac) and its private key. Configure a [notarytool Keychain profile](https://developer.apple.com/documentation/security/customizing-the-notarization-workflow) for the same developer team in advance. From the project root, copy the 40-character certificate fingerprint from the first command and substitute your profile name.

```sh
security find-identity -v -p codesigning
NEKO_DEVELOPER_ID='<fingerprint>' NEKO_NOTARY_PROFILE='<profile>' Tools/notarize-mac.sh artifacts
```

The script builds a fresh app, signs the nested Sparkle components, helper and bundle with hardened runtime and secure timestamps, submits a ZIP to Apple and prints the notary log. It staples the ticket to the app, repackages it and checks an extracted copy with Gatekeeper. Only a successful run creates `artifacts/Neko-<version>-Mac.zip`. Use a fresh version for publication, review the log and [regenerate the website and checksums](Web-guide.md). The script never overwrites an existing release or publishes files.

## Integration tests

Run `Tests/ProfileStore.command` to validate directory handling and isolation in a test domain. `Tests/Companion.command` tests local validation. `NEKO_AI_LIVE=1 Tests/Companion.command` requires the model to be available and adds synthetic queries and cancellation. `node --test Tests/*.test.cjs` includes preferences and assistant tests. `Tests/Library/run.sh` also tests profiles and chat in WebKit without depending on the model.

`Tests/Availability.command` checks behavior without credentials and with simulated TMDB responses. It uses no real keys. Binaries built with `NEKO_TEST=1` ignore TMDB credentials.

Run `Tests/IMDb.command` and `Tests/MyAnimeList.command` to verify responses, matching and caching with simulated data. `NEKO_IMDB_LIVE=1 Tests/IMDb.command` also checks real downloads. `Tests/Library/run.sh` covers the ratings panel, late responses and the privacy setting.

Local cache, server selection and title matching tests run offline with `node --test Tests/*.test.cjs`. Use `Tests/Playback/run.sh` to check the WebKit player with simulated videos, language changes, interruptions and automatic recovery.

Run `node --test Tests/Feed.test.cjs` to verify batches, caching and deduplication. WebKit tests cover a catalog with simulated network errors, two late sources, a 1,000-episode series and two window sizes with 558 titles.

Use `node --test Tests/Cinema*.test.cjs Tests/Plan.test.cjs` to check formats, copies, timing and priorities. In WebKit, `Tests/Library/cinema.js` verifies the title page and navigation. `Tests/Playback/run.sh` simulates the different ways playback can end.

Use `Tests/Library/run.sh` to check the library, title pages, links, preferences and shortcuts with simulated WebKit data. Run `Tests/Native.command` to verify storage, navigation and web process recovery in an isolated environment. These tests run on macOS with Xcode command line tools.

`Tests/Channels/run.sh` checks the channel interface offline. `NEKO_CHANNELS_PLAY=1 Tests/Channels/run.sh` adds live muted playback, resume and shutdown.

The following tests use the live catalog and separate preferences. The test app quits when finished and prints results in the terminal.

```sh
NEKO_TEST=1 ./build.command dist-pruebas
dist-pruebas/Neko.app/Contents/MacOS/Neko -ApplePersistenceIgnoreState YES
```

To check a few seconds of muted playback as well, run the following command. Results depend on server availability at the time.

```sh
NEKO_PLAY=1 dist-pruebas/Neko.app/Contents/MacOS/Neko -ApplePersistenceIgnoreState YES
```

Add `NEKO_PLATFORMS=1` to that command to check AniList matches and episode links for Naruto without opening the platforms.

Use this command in the test build to check catalog integration, HentaiLA search, the library, migration, simulated progress and player URLs without starting playback or requesting covers from that source.

```sh
NEKO_HL=1 dist-pruebas/Neko.app/Contents/MacOS/Neko -ApplePersistenceIgnoreState YES
```

To reproduce the **Kanojo no Tomodachi** check, run the following command with an internet connection. The test finds the series on JKAnime, verifies muted startup for episodes 1 through 11 in Neko, jumps to the end of episode 11 and checks the transition to episode 12. The countdown should appear when the window is visible. In the background it should remain paused, and the test clicks **Watch now**. The test records observed resolution in each case. A lower resolution still allows startup verification. The test does not assess stability over a full episode.

```sh
NEKO_KANOJO=1 dist-pruebas/Neko.app/Contents/MacOS/Neko -ApplePersistenceIgnoreState YES
```

## Buffer checks in 9.2

The preloading control in `Resources/routing.js` receives seconds already adjusted for speed. If the end is still unbuffered, the standby stream requires 12 seconds initially, 18 seconds after one stall and the entire ending after two. The player releases it below 7 seconds or when the decline over 4 to 7 seconds suggests a risk of interruption. These policy thresholds are independent of bandwidth measurements. The player reassesses the decision as playback progresses. Link preparation starts with at least 4 seconds of headroom or when the video itself can be prepared.

The player considers switching early on repeated waits only when it has a previously tested alternative in the same language that avoids a failed route. After two waits of at least 1.5 seconds in a minute, the third can trigger recovery after 4 seconds if the buffer has less than 1 second left and the alternative's historical startup time fits within the wait. In Quality mode, an early switch requires the same or higher average resolution. A blocked seek has its own visible 18-second deadline. Routes without direct video access retain provider controls.

Run `node --test Tests/Streaming.test.cjs Tests/Plan.test.cjs Tests/RemoteHold.test.cjs Tests/Tuning.test.cjs` to check the logic. `Tests/Playback/run.sh` replays controlled events in WebKit without contacting external catalogs. A separate package contains transport and playback measurements with synthetic video and scripts to reproduce them.

### Implementation references and player constraints

- [WebKit and video ranges reported by HTMLMediaElement](https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Audio_and_video_delivery/buffering_seeking_time_ranges)
- [Video element preload hint](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/preload)
- [macOS network policy](https://developer.apple.com/documentation/network/nwpath)
- [Combining partial HTTP responses](https://www.rfc-editor.org/rfc/rfc9110.html#section-15.3.7.3)
- [Adaptive HLS streaming](https://developer.apple.com/streaming/)
