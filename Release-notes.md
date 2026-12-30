# Neko 10.27.0

- **My status** lets you check in for a minute, ask for another episode or say goodnight in a private room. Your partner can see your choice even with chat minimized.
- **Decide together** after an episode. A one-time agreement waits for both screens to finish and leaves your profile's autoplay setting unchanged.
- **Up next** in group rooms lets you suggest a different title for the host to review. Take a break or stay in chat without starting another episode.
- **Updates** use the signed Sparkle feed and the existing local Mac identity. Apple has not notarized this build. The iPhone app checks for updates and still requires personal signing.

# Neko 10.26.0

- **Room alerts** can reach you with Neko closed. In Friends → Activity → Room alerts, create a code for your linked profile and open Neko Duo. On iPhone with iOS 16.4 or newer, add the page to your Home Screen first. Open it from its icon, paste the code and allow alerts.
- **Private by default.** Notifications leave out names, titles and room codes. Review invitations in Neko before joining. You can turn off one device or disconnect the entire profile.
- **Watch Together** lets you invite friends before choosing an episode. Compatible invitations sent to each other meet in a single room. Playback waits until you start together.
- **Player controls** adapt to iPad and smaller windows.
- **Updates** use the signed Sparkle feed and the existing local Mac identity. Apple has not notarized this build. The iPhone app checks for updates and still requires personal signing.

# Neko 10.25.0

- **Premiere passes** show the date or the countdown to the first scheduled broadcast in your time zone. Tap the clock to switch views. Save the pass to stamp it with your profile.
- **Notify me** follows a public title independently of My List. Neko checks for a first episode or movie before sending a device alert. Availability may follow the original broadcast.
- **My upcoming premieres** on Home brings saved and followed titles together. Manage the bell on the pass or on Home. Each profile has its own selection.
- **Downloads** sit beside each episode or part. Standalone movies and specials have one download action below Play.
- **Updates** use the existing Mac signing identity and Sparkle feed. The Mac build is locally signed and not notarized by Apple. The iPhone package still requires personal signing.

# Neko 10.24.0

- **Mika in the navigation bar** lets you keep browsing while you wait for an answer. Minimize the conversation and tap the avatar to return to your draft or pick up where you were reading. Reply notifications keep the message private.
- **An interactive skyline** follows the time you set for a session. Drag the star to preview when you could finish and build a plan, or leave the time flexible.
- **Suggestions** adapt to how much help you want. In My profile → Mika and my privacy, choose Quiet, Balanced or Companion. Remove the current title or search from your question before sending it if you want to change topics.
- **Viewing plans** can start from Continue Watching, filtered results or a shared list. Choose a friend to plan together and review the invitation before sending it.
- **Solo reminders** count time spent watching. Pauses, buffering and seeking do not use up your time. When a reminder appears, you can pause, keep watching or add five minutes.
- **Updates** keep the same Mac signing identity and signed Sparkle feed. Apple has not notarized this Mac build. The iPhone app checks for updates and requires personal signing to install.

# Neko 10.23.0

- **Playback recovery** reloads Neko once if WebKit closes unexpectedly. Choose Resume to return to an interrupted public episode on the same profile when history is enabled. Rooms, casting and private playback stay closed.
- **Buffering and seeking** keep the selected position while loading, ignore events from replaced viewers and check faster sources when a stream stops responding. Solo playback can recover from a tiny gap between buffered segments.
- **Mika** can plan a session around your available time, adjust it as you watch and answer questions about a scene using verified episode information. Review tasks, reminders and proposed changes before sharing anything.
- **Friends, lists and downloads** are easier to reach. Create personal lists, organize shared picks and download compatible episodes from the title page before starting playback.
- **Updates** use the existing Mac signing identity and signed Sparkle feed. This Mac build is locally signed and has no Apple notarization. The iPhone app checks for updates and requires personal signing to install.

# Neko 10.22.1

- **Watch Together** keeps the room open across episodes. Choose whether to pause or keep playing when you step away. When you return, resume together if the original pause still applies.
- **Chat** adds quoted replies, editable quick phrases and floating messages and reactions. Open a quote to find the original without seeking the video.
- **Sleep check-ins** let you pick a reminder interval, snooze or turn reminders off. Unanswered check-ins pause shared playback.
- **Neko TV** lets you use an iPhone or another Mac as a remote. Use the same synced profile or approve a temporary QR invitation on the casting Mac. Browse the queue, seek, change episodes and send reactions.
- **Friends and Sparks** show shared activity and give you a faster way to invite friends, review your picks or try another round. Each session starts invisible.
- **Neko Pocket** puts a yen converter, Japanese expressions, Tokyo time, a marathon planner, kanji numbers and a Japanese calendar in playback settings. Press B on Mac.
- **Installation** keeps the same local Mac signing identity and signed Sparkle updates. Apple has not notarized this build. If macOS cannot launch the installer, quit Neko, reopen it from Applications and choose Neko → Check for Updates. The iPhone IPA requires personal signing.

# Neko 10.22.0

- **Friends** can share online status, what they are watching and an invitation to join. Choose what to share per profile or stay invisible.
- **Watch Together** adds a swipe deck for picking a title together, tighter synchronization after buffering and TV playback with reactions.
- **Mika** checks clues against catalog evidence and uses follow-up details to narrow the search. Chat shows where the answer came from.
- **Playback** checks more streams before showing video and rejects suspiciously short clips. The TV remote can seek inside the buffer.
- **Updates** now check hourly while the Mac app is running and when returning to iPhone after an hour. On Mac, automatic installation normally happens when you quit.
- **Installation** keeps the existing local Mac certificate and signed Sparkle updates. Apple has not notarized the Mac app. The iPhone IPA requires personal signing.

# Neko 10.21.0

- **Direct TV playback on Mac** lets you choose a compatible TV on the local network and keep browsing while it plays. Keep Neko running on the Mac.
- **The TV remote** shows the current episode and buffered range. Jump ten seconds, scrub the timeline, switch episodes or bring playback back to your Mac.
- **Progressive conversion** starts during preparation and continues while you watch. The Mac app includes its own signed FFmpeg helper and corresponding sources. No separate installation is required.
- **iPhone widgets and Live Activities** handle waiting and stale progress more accurately.
- **Installation** keeps the existing local signing identity and signed Sparkle updates. Apple has not notarized this Mac release.

# Neko 10.20.1

- **Subtitles** display imported SRT and WebVTT cues as plain text. Formatting tags stay out of the dialogue, while line breaks and comparisons remain readable.
- **Downloads** are now published as immutable GitHub releases. You can verify each file against the release checksums. Future fixes ship under a new version number.
- **Installation** keeps signed Mac updates with the existing local certificate and Sparkle key. The Mac app is not notarized by Apple. The iPhone IPA requires personal signing.

# Neko 10.20.0

- **Mika chat** now uses OpenAI or Anthropic for every eligible turn. The service chooses a model according to the question, availability and remaining budget. Open the provider label to see which model answered.
- **Privacy** keeps personal results on the device. For private actions like checking your list, the model receives only the action type. Existing opt-outs remain in place. To enable chat, open Mika and choose **Enable chat**.
- **Recovery** keeps your draft if the service is unavailable. Retry or use the catalog. Apple Intelligence can still help with Home, search and lightweight analysis outside chat.
- **Installation** uses signed updates on Mac with a local signature and no Apple notarization. The iPhone IPA still requires personal signing.

# Neko 10.19.0

- **Optional live counts** let you share whether this device is active or playing video. You can join on Home or in **Preferences → Privacy**. The new option starts off, including for people who already share daily totals.
- **Playback reporting** counts video that actually advances, including mini player playback. Pauses, buffering and jumps do not count as playback. The temporary session code is separate from daily analytics. No title, profile or account is included.
- **Service monitoring** now flags outdated calendar and trend data even when the server responds normally. Neko keeps the last valid publication while attempting recovery.
- **Installation** uses signed updates on Mac with a local signature and no Apple notarization. The iPhone IPA still requires personal signing.

# Neko 10.18.0

- **Optional analytics** lets you share usage and playback quality counters for the current device. Choose on Home or change your mind in **Preferences → Privacy**. Sharing is off until you opt in. Turning it off also requests deletion.
- **Private reporting** separates GitHub downloads, reporting installations, activity and retention. App reports exclude titles, search text, chats, account and profile identifiers.
- **Installation** Mac builds use a local signature without Apple notarization. Existing installs can use signed updates. The iPhone IPA needs personal signing.

# Neko 10.17.0

- **Mika** has ten expressions. Tap her portrait to say hello. She listens while you type, thinks with a paw under her chin and takes out her magnifying glass when searching the catalog.
- **Chat** shows what Mika is doing in a speech bubble. Saving a suggestion or rating a recommendation gets a reaction, too. Earlier messages stay still while you read.
- **Across Neko** Mika joins you in onboarding, search and title analysis. Reduced Motion keeps the expressions and turns off the animation.
- **Installation** Mac builds use a local signature without Apple notarization. Existing installs can use signed updates. The iPhone IPA needs personal signing.

# Neko 10.16.0

- **Friends** now shows your avatar and friend ID on a ticket. Tap the ID to copy it or open the QR to share your link. The invitation shows the sender before you decide.
- **Watch together** previews all 12 reactions by pointer or keyboard. The first message makes room for the conversation. When sharing a screen, check the guest avatar before saving progress.
- **Home and Profiles** bring the website’s lettering and illustrations into the app, with clearer text on night scenes, larger profile artwork and support for reduced motion.
- **Installation** Mac builds use a local signature without Apple notarization. Existing installs can use signed updates. The iPhone IPA needs personal signing.

# Neko 10.15.0

- **Friend invitations** have their own page with a name, avatar and direct Open Neko button. The app keeps the invitation while it starts. You review the person before sending a request.
- **Share a profile** from Friends → My QR and link. Anyone with the URL can see your shared name and avatar. Change your friend ID to revoke it. Earlier links and short IDs still work.
- **Website previews** now feature the Mac and iPhone interface in English and Spanish. Private invitations stay out of analytics and search listings.
- **Installation** Mac builds use a local signature without Apple notarization. Existing installs can use signed updates. The iPhone IPA needs personal signing.

# Neko 10.14.0

- **Meet 16 new cats** in Fantasy and Café. The eight Originals are still here. Try the dice in Edit profile to meet someone new without changing your color.
- **Little reactions** bring each portrait to life. Hover or focus a cat, pick one, or tap the large portrait to see it again. Gestures play once and respect Reduce Motion and the Neko animations setting.
- **Households and friends** recognize all 24 avatars. Older versions show a classic cat and may replace a new avatar when editing profiles. Update all devices before editing.
- **Installation** Mac builds use a local signature without Apple notarization. Existing installs can use signed updates. The iPhone IPA needs personal signing.

# Neko 10.13.7

- **Button highlights** now stay inside the button and fade away. This fixes the stray stripe beside Explore anime in an empty watchlist and the same effect on search, release and playback actions.
- **Motion and focus** keep keyboard outlines visible and skip the highlight on touchscreens and when motion is reduced.
- **Installation** Mac builds use a local signature without Apple notarization. Existing installs can use signed updates. The iPhone IPA needs personal signing.

# Neko 10.13.6

- **Profiles** groups Edit profiles and Change primary under the avatars. Both actions have matching touch targets, illustrated icons and keyboard support. Escape returns focus to the action you chose.
- **My account & devices** gets its own row with the active profile name. The startup choice sits just below it when you have multiple profiles.
- **Installation** Mac builds use a local signature without Apple notarization. Existing installs can use signed updates. The iPhone IPA needs personal signing.

# Neko 10.13.5

- **Profiles** lets you choose a primary viewer on each Mac or iPhone. Start with that profile or the last one used. Changing the primary leaves your current session and libraries in place.
- **Edit profiles** can reset one library while keeping the name and avatar. To delete the original profile, choose a different primary first.
- **Reset Neko on this device** lists affected profiles and requires typed confirmation. It clears local data and managed downloads while preserving cloud accounts and other devices. Save recovery keys before resetting.
- **Installation** Mac builds use a local signature without Apple notarization. Existing installs can use signed updates. The iPhone IPA needs personal signing.

# Neko 10.13.4

- **Keychain on Mac** now uses a stable signed service. If an older account key needs permission, background sync pauses quietly. Choose **Unlock and sync** in your profile when you are ready. macOS may ask for approval for each older key.
- **Profiles and Friends** keep your linked profile and local changes when you decline. You can resume from the same screen without linking the account again.
- **Mika** checks the online quota on request. Opening a profile or changing a preference leaves the quota alone.
- **Installation** Mac builds use a local signature without Apple notarization. Existing installs can use signed updates. The iPhone IPA needs personal signing.

# Neko 10.13.3

- **Mika** keeps your viewing preferences and sports filters when you ask what to watch. Questions about the story of an unknown title still use plot identification.
- **Calendar** tries to refresh a delayed schedule and labels saved times when it cannot reach the source. Past broadcasts drop out as time passes.
- **Trends** preserve the original update time. A slow trends request no longer blocks the shared calendar. Saved data expires after 24 hours.
- **Installation** Mac builds use a local signature without Apple notarization. Existing installs can use signed updates. The iPhone IPA needs personal signing.

# Neko 10.13.2

- **Loading** uses the Neko mascot in your profile color. It gives a little hop and a wink when you open an episode, browse titles or wait for a room. Smaller controls use a simpler mark, and downloads keep their progress bars when the total is known.
- **Reduced motion** keeps the mark still when you turn off animations in Neko or enable Reduce Motion on your device. The player keeps brief buffering gaps free of visual interruptions.
- **Installation** Mac builds use a local signature without Apple notarization. Existing installs can use signed updates. The iPhone IPA needs personal signing.

# Neko 10.13.1

- **My profile** shows favorite genres and genres to avoid in separate, compact lists. Series and movie preferences stay visible above them.
- **Edit genres** lets you prioritize or avoid each genre directly. Select the same option again to clear it. Changes save automatically, and Undo restores both lists.
- **Small screens** keep the column labels and actions in view as you scroll. Genre suggestions now use the profile’s display language.
- **Installation** Mac builds use a local signature without Apple notarization. Existing installs can use signed updates. The iPhone IPA needs personal signing.

# Neko 10.13.0

- **Video playback** measures how quickly playable video arrives at your chosen speed. On a strong connection Neko can prepare the next episode earlier. When the buffer shrinks, the current episode gets priority over automatic downloads.
- **Seeking and recovery** combine rapid skips, preserve useful buffered ranges and give slow transfers time to finish. An offline interruption no longer counts against a video source.
- **Watch Together** keeps a pause followed by a small seek in order. Rooms check for playable video before restarting and send smaller updates when chat and participants stay the same. Update all viewers for the full benefit.
- **Installation** Mac builds use a local signature without Apple notarization. Existing installs can use signed updates. The iPhone IPA needs personal signing.

# Neko 10.12.0

- **My account & devices** connects your own Mac or iPhone with a five-minute QR or code. Compare both screens before approving. Bring over just your profile or add others to a shared device.
- **Friends** gives each linked profile a renewable friend ID, QR and shareable web link. Review requests, pin your favorite people and build shared lists while keeping separate accounts.
- **Watch Together** opens private invitations for review, keeps group chat clear of the mini player and lets a companion control the timeline from a phone.
- **Installation** Mac builds use a local signature without Apple notarization. Existing installs can use signed updates. The iPhone IPA needs personal signing.

# Neko 10.11.2

- **Watch Together** keeps your most recent instruction when you pause or resume and immediately jump to another scene. Older replies no longer restart a paused episode or stop one you just resumed.
- **Mac and iPhone** include the buffer recovery, drift correction and individual viewing history improvements from 10.11.1. Update both viewers for the best results.
- **Installation** Mac builds use a local signature and are not Apple-notarized. Existing installs can use signed updates. The iPhone IPA needs personal signing.

# Neko 10.11.1

- **Watch Together** waits for the first playable frame on iPhone and corrects drift without repeatedly seeking or changing your chosen speed.
- **Buffering and seeks** keep the other screen close to the same scene while a slow transfer catches up. Updated group players wait for each other after a jump. A newer seek can replace one that is still loading.
- **Profile history** preserves the furthest usable resume point for each viewer. Rewinding updates the shared bookmark. Skipped scenes do not count toward completion.
- **Installation** Mac builds use a local signature and are not Apple-notarized. Existing installs can use signed updates. The iPhone IPA needs personal signing.

# Neko 10.11.0

- **Watch Together** now opens your people, private invitations and shared lists. Add a friend with a one-time code, QR image or link. Pin someone to resume together from Home. Keep account recovery keys private.
- **One screen** lets a second profile record only the part they watched or join without saving. A phone can act as a remote. Group rooms support up to four people, with playback controls, reactions, scene notes and a vote to continue.
- **Mac and iPhone** now have movable playback controls and twelve reactions. Shared votes can help you choose a title. Accept or correct viewing requests and undo a shared entry without erasing later progress.
- **Installation** Mac builds use a local signature and are not Apple-notarized. Existing installs can use signed updates. The iPhone IPA needs personal signing.

# Neko 10.10.1

- **Mac** Open the DMG and drag Neko to Applications. The [illustrated guide](https://neko.akadoshingames.co/en/#instalar-mac) checks the DMG or ZIP on your device. This build is locally signed and has no Apple notarization ticket. If you already use automatic updates, keep using them.
- **iPhone** Follow the [setup guide](https://neko.akadoshingames.co/en/#iphone) for AltStore Classic or use Xcode. The IPA requires personal signing. The catalog includes adult sources. This is an independent distribution outside the App Store.
- **Signing reminders** Neko can show the signing expiration date and remind you once in the last 48 hours. Free personal provisioning lasts seven days. Renew the signature separately from installing a new version.

# Neko 10.10.0

- **Mac** checks for signed updates while running and normally installs them when you quit. Change either preference in the Neko menu. Scheduled notices wait until playback ends.
- **Coming from 10.9.3 or earlier?** Quit Neko and replace the app in Applications once. This initial download still has a local Mac signature and is not notarized by Apple. Follow the [illustrated guide](https://neko.akadoshingames.co/en/#instalar-mac) and verify the ZIP.
- **iPhone** shows an optional update notice with controls to check now, defer or skip a release. The current download is a project for Xcode. The simulator ZIP cannot be installed on a real phone.
- **Website** includes new guides and synchronized version information in Spanish and English.

# Neko 10.9.3

- Choose a profile by its avatar. Use Edit profiles to change a name, character or color without switching profiles. Cancel returns to the chooser. The account view distinguishes profiles on this device from profiles in the cloud.
- The active preference uses a short ink mark. Data saving tips and Watch Together invitations bring back the illustrated shading. Invitations keep the large Join action and support reduced motion.
- On smaller screens, new releases show titles while artwork is unavailable. Selected search results, audio language and playback priority are easier to find. Mika gives featured titles and viewing schedules a subtle backdrop.
- The illustrated Mac guide includes nine zoomable steps and a chaptered video in English and Spanish.

# Neko 10.9.2

- Find your current selection by its checkmark, icon, cover or label in the player, search results, new releases and preferences. Keyboard focus remains separate from selection.
- Mika now places each match icon next to the reason for recommending a title. Shorter, flatter layouts leave room for the artwork and the response.
- Watch Together invitations use the two cats and a direct Join action. A check next to the profile name identifies the active member of the household.
- The language and region menus share a layout on Mac and iPhone. Mika’s accessible viewing schedule follows the interface language.

# Neko 10.9.1

- Open **Mika’s analysis** on a title to see one short reading. Expand **Details** for the rating range, review sample, themes, personal context and analysis source when available.
- A completed online reading now replaces the local preview. Late results and score updates keep the current reading in place. A failed request leaves the local preview available for retry.
- The action row fits narrow screens. Keyboard users can press Escape to close the explanation before leaving the title.

# Neko 10.9

- **One account, up to eight profiles.** Go to Profiles → Account & shared profiles. Create an account or enable shared profiles on an existing one. Under Account profiles, create a separate profile for your partner. Save your key privately. Anyone with it has access to every profile.
- **Connect once.** On the second device, choose I already have a key → See profiles. Select your own profile to sync or add a new one for a separate library. Each profile has its own preferences, history, list and Mika cache. The account shares its daily allowance.
- **Watch Together.** Press the two cats in the player. On the second device, open Neko under a different profile and tap Join. Invitations last up to ten minutes. The first person to accept joins the two-person room. Neko checks that both devices can play the same episode before starting together. Each device uses its own video. In-progress playback, private titles and incompatible editions can require manual action.
- **Other ways to connect.** Share the room code with someone outside your account. Direct local connections and custom relays remain available. The Neko service handles invitations and playback controls without receiving video files.

# Neko 10.8

- Switch between English and Spanish on Mac, iPhone and the website. Choose a language during setup or in General settings. The app follows the system by default.
- Mika keeps your original questions, profile and viewing history when the interface language changes. New explanations use the chosen language. The service keeps English and Spanish responses separate.
- Search and filtering use stable catalog identifiers across languages. Titles, community content, third-party summaries and subtitles retain their original wording.
- The editorial CLI now reports counts with keys such as `plannedCalls`, `calls` and `cached`. Update scripts that parse its output.

# Neko 10.7

- **Mika from the first launch.** Neko's service automatically chooses a model to identify a series, compare stories, analyze a title or summarize an episode. You can use it without signing up or configuring AI keys.
- **Your allowance.** Check your balance under My profile → Mika and my privacy. Each guest installation gets up to 8 analyses per day. Linked accounts get up to 40 across all devices. Reusing a response costs no additional analysis.
- **Privacy.** Chat explains what data leaves your device and lets you choose Local only. Preferences and history are processed on the device. The app lets you remove credentials from earlier versions.

[How Mika works](Mika.md) · [Service budget and operations](Deploy/Mika.md)

# Neko 10.6

- **Neko account.** Open Preferences → General → Account and sync. Create an account for the current profile and save its recovery key to link another Mac or iPhone.
- **Continue watching.** Neko merges lists, preferences, compatible filters, scenes and progress. It encrypts the copy before it leaves the device. Sync waits while a video plays.
- **Search and Home.** The shared catalog supplies alternate names and similarities calculated from metadata and plot vectors. Your profile determines recommendation order.
- **What’s new.** A shared service updates the calendar and trends. Neko can still query the source directly if the feed is unavailable.

[Accounts, data and privacy guide](Backend.md)

# Neko 10.5

- **Playback.** When a seek stalls without data, Neko looks for an alternative in the same language and preserves your destination. It now distinguishes an isolated interruption from repeated stalls and avoids switching to a route that already proved slower.
- **Downloads.** Automatic downloads yield bandwidth to the current episode and resume when capacity returns. When saving a video, Neko compares the decoded file duration with the playing video. Personal files remain separate.
- **iPhone.** The timer is available in the player and in channels. Pause and resume supported channels from the Live Activity.
- **Mika.** If permissions or history change during a request, Mika stops the recap. New tests cover identification from clues, preferences and comparisons between series.

# Neko 10.4

- **Seeking forward and back.** When you tap repeatedly in an unbuffered section, the clock shows the destination immediately and the player requests the last point in the sequence. The bar distinguishes buffered ranges from gaps. On iPhone, double-tapping either side keeps a paused video paused.
- **The right episode.** Neko checks the page, catalog runtime and signs of sample footage. If a copy is incompatible, it preserves your position and tries another in the same language. Short releases and movies split into parts use their own runtimes.
- **Automatic quality.** The player considers seek times and how often the video stalls. It gives the current episode priority over automatic downloads and preloading. When a seek stalls and an alternative has a good track record, it tries to continue from the same point.

# Neko 10.3

- **Scenes and subtitles** shows the episode, bookmark timestamp and video duration. Press Return to save. You can leave the name blank. To set the end of the intro, enter minutes and seconds such as `1:30`, type `90` or adjust the value with the arrows. The change applies to episodes in that edition.
- **Local subtitles** lets you select SRT or WebVTT and adjust timing in tenths of a second. If a new file fails, the previous track stays active. Removing a track clears its offset. On iPhone, Files recognizes the SRT extension.
- **My journal** groups each bookmark with its delete button and labels every action for screen readers. Sync lets you import another profile and review the changes before confirming.
- **Profiles and settings.** Clearer empty-name warnings, better keyboard navigation and an improved region picker. On Mac, the Preferences close button stays clear of options as you scroll.
- **Watch Together and Downloads** add icons and focus indicators to fields. Each room connection option has an icon, a name and a selection mark.

# Neko 10.2

- **Home.** Each of the 14 genres has its own illustration. A stroke in your profile color marks the current selection. On Mac, scroll arrows appear when space is tight. You can also use the arrow keys, Home and End.
- **Explore.** The index marks included genres with a check and strikes through excluded genres. A third tap clears the filter. Select an applied filter's name or its cross to remove it.
- **Mika and profile.** The welcome screen, preferences and recommendations share the same symbols. The journal and chat shortcuts keep keyboard focus visible.
- **Playback.** Choose playback speed on a scale. An ink mark identifies the active language and edition.
- **iPhone.** Watch Together tabs leave more space for the room and its actions. On compact screens, the invitation sheet opens at full height.

## Neko 10.1

- **Home.** Scroll a row or the page directly over a preview. Shift plus the scroll wheel works too. The preview waits for the pointer to move again before reopening. On iPhone, press and hold a cover to see its actions and drag to continue browsing.
- **Search and Explore.** You can scroll suggestions even from the preview. Canceling filters restores your text and previous position. You can apply filters without typing a search.
- **Mika.** If you scroll up to read the conversation, an incoming answer preserves your position. Quick actions keep your draft.
- **My list and journal.** Compact windows make it easier to open the journal and move between sections. If you change files during an import, review the new selection before merging.
- **Title details.** When you open another edition in Saga guide, use Back to return to the previous one. On Mac you can also press Backspace. Escape closes the details view.

## Neko 10.0 · Wink

## What to try

- **My list → My journal** brings together five views. In **Tonight**, set the time you have available. Neko considers episodes in progress first, then saved titles and options from your profile's genres. It excludes titles without a runtime. Times are estimates.
- **Calendar** combines upcoming broadcasts in local time with a list of catalog releases. It requests up to 50 broadcasts for the next seven days from AniList and reuses the response for 15 minutes. An air date cannot guarantee that the episode will be available in your region.
- **My year** counts titles and completed plays using the latest dated progress entry for each episode. Minutes are estimated from saved positions. When you rewatch something, the latest record replaces the previous one.
- **Sync** exports a JSON file containing your profile's list, progress, scenes and preferences. It is an unencrypted personal file. To move between Mac and iPhone, transfer it through a trusted channel, open the same tab and review the record count before merging. This transfer runs manually. Conflicting preferences keep the local value, and the most recent timestamp wins for progress. The export excludes AI accounts, chats, video files and adult catalogs.
- **Saga guide** sorts available editions by release year on supported details pages. It uses directory relationships and titles from the index. The catalog may be incomplete, and release order can differ from story order. Choose an edition, mark episodes watched through a specific episode and undo the change in the same tab if needed.
- **Spoiler-free recap** covers only the last episode in a consecutive run of completed episodes. If Mika lacks enough data to identify it, you'll see where to continue. Third-party synopses may contain errors.
- **Saga guide → Downloads** lets you enable automatic saving for a series. It works after at least eight seconds of playback on an unrestricted network with supported direct sources. It saves individual episodes without downloading the entire season. Use it only for copies you have the right to keep.
- **Player → Settings → Scenes and subtitles** lets you name and save a moment, load SRT or WebVTT and adjust the offset in seconds. Set the intro's end point for that edition. The skip control appears only before that point. Saved scenes appear in the journal.
- **Watch Together** adds six reactions and automatic advancement by mutual agreement. Each person plays their own copy. Separate networks require a [relay server](Relay/README.md).
- **iPhone** includes a widget and a Live Activity. See the [iPhone guide](iPhone/README.md) for installation, signing and device connection instructions.
- **Mika** can automatically use connected accounts and incur charges. Review each profile's options under **Mika and my privacy**. The public release ships without credentials. The local index and Apple Intelligence, where available, retain functionality when external models are unreachable. See the [Mika guide](Mika.md).

## Design

The Wink mark appears in the Dock, menu bar, app screens and website. The site includes a switchable day and night cover, a tour with real screenshots and an interactive reactions demo. You can navigate by keyboard, swipe within the screenshot viewer and turn off transitions using the system's Reduce Motion preference.
