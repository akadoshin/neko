# Neko for iPhone and iPad · 10.26.0

The project includes the app and **NekoWidget** extension for iOS 17 or later. Both targets share the deployment target and build version. You can start using the app without an account.

Choose English or Spanish on the welcome screen or in **Preferences → General → App language**. Each device remembers its own choice. Live Activities use the language of the app when playback starts.

## On iPad

Swipe horizontally on the sidebar or tap its top button to expand or collapse it. The app adapts to the available window width. Narrow windows use compact navigation. In wider windows, **Explore** keeps the catalog next to the filter editor, series details place the synopsis beside the episodes, and Mika can stay open while you browse. During playback, open **Watch Together** to put the conversation beside the video when space permits. Minimize the chat to give the video the whole screen.

With a keyboard, use **⌘1** through **⌘5** to switch sections, **⌘K** to search, **⌘J** for Mika, **⇧⌘L** to toggle the sidebar and **⇧⌘D** for Downloads. The sidebar and player respect Reduce Motion.

## Updates

Starting in 10.10.0 (build 15), Neko checks for releases when you open or return to the app. As of 10.22.0 it reuses a successful check for one hour and waits 15 minutes before retrying a failed check. Notices wait until you finish watching and close other panels. Tap a notice for instructions, a 24-hour reminder or **Skip this build**. Dismissing the notice also postpones it for 24 hours. A newer build can still appear.

Open **Preferences → General → Neko updates** to turn automatic checks off on this iPhone. **Check now** works even if you turned checks off or skipped a build. The check reads [public release metadata](https://neko.akadoshingames.co/updates/iphone.json) without sending profiles, account keys or viewing history.

Install this first update using the [iPhone instructions](https://neko.akadoshingames.co/en/#iphone). For Xcode builds, keep your signing team and bundle ID. If someone registered the device for you, ask them for the new build. Neko never installs executable code itself.

For maintainers, the project setting `NEKO_PHONE_CHANNEL` defaults to `local` for Xcode, Simulator and registered devices. Only set `appstore` or `testflight` for a corresponding distribution. Publish the matching `appStoreID` or `testFlightCode` in the feed once the build is available there. Neko constructs the Apple link from that identifier and suppresses notices if it is missing.

## Choose a primary profile

In **Profiles**, choose **Change primary** and tap an avatar. **When Neko opens** lets you start with that profile or the last viewer. Each device remembers its own choice. **Edit profiles** includes reset and deletion for individual profiles. **Reset Neko on this device** clears all local profiles and downloads and returns to onboarding. Save a recovery key or check access on another device first.

## Continue on another device

Tap **Profiles → My account & devices** or **Preferences → General → Account and sync**. If your library has never synced, choose **Create my account → Create and sync** on the device that holds it. On an older account, choose **Enable shared profiles** if offered.

1. **On the new device**, tap **Connect this device**. Leave the QR and eight-character code on screen. Both expire in five minutes.
2. **On the connected device**, choose **Connect another device**. Enter the code or paste the device link and choose **Compare numbers**. If your connected device is an iPhone, you can scan the QR with Camera and open it in Neko. **Read QR from image** accepts a saved image.
3. Check all **six digits** on both screens. Tap **Numbers match · Approve** on the connected device only when the digits match and you control both devices. Cancel if anything looks wrong.
4. On the new device, select the matching profile and tap **Sync this profile**. If the local library already has data, **Link and merge** merges lists and uses the newest progress. If those libraries belong to different people, cancel and create a separate profile first.

Only the selected profile appears initially. Under **Profiles on this account**, tap an individual profile to add it, **Add all to this device** for several missing profiles, or **Create profile** for an empty library. Each account supports eight profiles. **An approved device has account-wide access**, even if it displays just one profile. Use Friends for separate accounts.

Keep a private backup under **Sync and recovery → Show private key**. To restore access without a connected device, choose **Use a recovery key → See profiles**. Keychain protects the local key. If you lose the key and every connected device, the service cannot recover the account. Disconnecting preserves your local library. See [accounts and shared services](../Backend.md).

## TV remote

Open the casting profile and tap the TV bar, or use the TV remote widget, Shortcuts or Control Center on iOS 18 and later. A guest can scan the temporary QR shown by the Mac and wait for approval. The phone controls the active episode without opening another player.

Tap a sticker to send a reaction. On Neko TV it appears over the video. Chat stays on the controllers. In a room the next button can vote when the episode is ready. Outside a room, the owner can bring an eligible episode to this device, return it to the Mac or stop the cast. The shared queue lasts for this session.

## Watch Together

Tap **Friends** on the bottom bar or beside **My List** in landscape. The **Friends** tab shows your active profile and its 10-character ID once linked. Tap the ID to copy it or the QR icon for **My QR and link**. **Change my ID** replaces the ID, QR and link while preserving friends, shared lists and pending requests.

Use **Friends → My status** to go online, say you’re up for a show or share your current episode. Each device starts invisible. Use **Share with** to select specific contacts. On a friend’s episode, choose **Ask to join**. The host reviews your request in **Activity**. Once invited, select **Join** and choose whether to save your progress.

- **Add a friend.** Enter a friend ID or paste a link. Scan a QR with Camera, or use **Read a QR code** to load an image. Older one-use friend codes work until used or expired. If prompted, **Connect and continue** brings you back to review the request. Tap **Send request**. The other person chooses **Accept** or **Decline** in **Activity**.
- **Pick something together.** Tap a name for **Our list**. Vote with **Watch today**, reserve a title or ask **Mika for two**. Pin a friend with the star to resume together from Home. Tap the gear for **Contact options**, including **Suggest a time** and **Mute invitations**.
- **Choose your screens.** In **Watch together**, pick **On this screen** for a local guest. With **One screen**, a companion can use their phone as a remote for a Mac. Guests can choose whether to save progress. A group can include up to four profiles. Keep the apps open. Each remote player needs its own access to the episode.
- **Private room.** Tap **Create private room** and choose **Share invitation**, **Copy invitation** or **Room QR code**. Send it privately. To join, open the link or scan the QR with Camera. To paste a link or an older room code, tap **Join by link or QR**. Check the address and tap **Join room**. The invitation expires in ten minutes. Opening a link alone grants no approval.

- **My status.** Open the private room panel to check in or tell your partner what you want to do next. Tap the same choice again to clear it. A one-episode **Next** agreement leaves your profile’s autoplay setting alone. In a group, tap **Up next** or open the room menu to share a plan. The choices appear automatically when the episode ends.
- **Take a break.** Tap **Be right back** to pause together or send a notice while playback continues. Cancel to do neither. Tap **I’m back** when you return. If your pause still applies, you can choose **Resume together**.
- **Reply to a message.** Tap its heart and choose **Reply**. In a group, you can also swipe an incoming message right or your own message left. Tap a quote to find the original without seeking the video. The lightning bolt adds a phrase to your draft. Edit it and tap Send when ready.

- **Sleep check-ins.** Choose **More → Sleep check-ins** in a group or **Preferences → Playback → Sleep check-ins**. Pick 15, 30, 45, 60 or 90 minutes of shared playback, or **Never**. The default is 45 minutes per profile on this device. Confirm, ask again in 10 minutes or open more options to pause or mute this session. If the question goes unanswered for a minute of playback, Neko requests a room pause. A phone being used only as a remote does not ask separately.

Read [what Neko stores for shared sessions](../Backend.md#watch-together).

During playback, minimize the room to keep the video visible. Tap or drag the double chevron to move the controls between the top and bottom positions. The ellipsis opens six more reactions. Both devices need an updated app to display all twelve. Tap the chat button to read or write a message. Minimizing preserves your draft. The close button on the compact controls hides them without leaving the room. Leaving the room clears the draft.

## Build and install

### Personal signing with AltStore Classic

1. Follow the [interactive guide](https://neko.akadoshingames.co/en/#iphone) and [AltStore Classic instructions](https://faq.altstore.io/altstore-classic) to install AltServer on a Mac or PC and AltStore Classic on the iPhone. This third-party option uses an Apple Account for signing. Neko never asks for your Apple credentials.
2. On the phone, open the source link in the guide or add `https://neko.akadoshingames.co/updates/altstore.json` under Sources. Check the domain and permissions, install Neko and retain the widget extension if you use it. The source includes adult content. Alternatively, sign the release IPA with your own tool. The IPA cannot be installed directly from Safari.
3. [Free provisioning](https://developer.apple.com/support/compare-memberships/) expires after seven days. Keep [AltServer](https://faq.altstore.io/altstore-classic/altserver) running on the same Wi-Fi network or use USB. AltStore attempts to refresh in the background. Check **My Apps → Refresh All** before expiry. Install new releases through the same source.

When available, Neko displays the provisioning profile's expiration date in update settings. On iOS 18 or later it also checks a single embedded development certificate and uses its date if earlier. A separate optional reminder can appear once per expiry during the final 48 hours while the app is open outside playback. An expired app can no longer display reminders. Renew using your original installation method and account. Keep the same identifier and avoid deleting the app to preserve local data.

### Xcode on Mac

1. Open **Neko.xcodeproj** in Xcode. The **Neko** scheme runs the app and embeds its extension. Select an iPhone simulator and press **⌘R**. To use the standalone **Neko-Simulador-arm64.zip**, extract the app and drag it into Simulator on an Apple silicon Mac.
2. For a physical iPhone, connect the phone to the Mac, unlock it and select it as the destination. Select your signing team under **Signing & Capabilities** for both **Neko** and **NekoWidget**. If Xcode requests another identifier, change the project-level **NEKO_PHONE_ID** in **Build Settings** to an ID available to your team. The extension automatically adds the `.widget` suffix.
3. Press **⌘R** and follow the trust and Developer Mode prompts. The simulator ZIP runs only in Simulator. Development signing depends on your Apple account.
4. After changing the folder structure, regenerate the project with `xcodegen generate --spec Phone.yml` if needed. Save local signing settings first.

## Browse the library

- On **Home**, swipe across the genre row to see more options. The ink mark shows the selection. Touch and hold a cover to open a quick preview. Swipe horizontally over it to continue along the row or vertically to scroll the page. Tap the active tab again to return to the top.
- Under **My list → My journal**, swipe the section row to reach **My year** and **Sync**. The row stays visible while you browse the calendar. Open a title's details to see its **Saga guide**.
- While reading an older reply in Mika's chat, tap **Jump to end** to return to the latest messages.

## Using Mika from the first launch

You can chat with Mika as a guest without entering API keys. Each new online message goes through Neko's server, which chooses an OpenAI or Anthropic model based on the task, complexity, availability and budget. Tap the provider label on a reply to see which model answered. Apple Intelligence is optional and can help with setup, Home, search and title analysis on supported devices.

If you remember a scene, describe it to Mika. Neko sends the current public question and up to four relevant public entries over TLS. The server and provider can read them. Your iPhone checks proposed titles against the catalog before showing library actions. For private requests such as opening your list or continuing a show, only the action type goes into the prompt. Your iPhone uses the active profile to fill in the results. Previous chats and viewing history stay out of the prompt. Avoid entering personal data.

Guests receive up to 8 analyses per installation each day. Linked accounts receive up to 40 across all profiles and devices. New chat turns share this allowance with online analysis. Reopening a saved reply costs nothing. Service limits can pause chat even with quota remaining. Quotas reset at midnight in Colombia. Under **My profile → Mika and my privacy**, tap **Refresh Mika quota** to see your balance.

If Mika shows **Chat paused**, check the suggested action. A failed provider request never switches to Apple Intelligence. You can choose **Catalog only** to turn off online chat and analysis for this profile. Tap **Enable chat** to restore them. In profile settings, **Use AI in Mika** and **Chat and online analysis** start enabled. To keep local personalization, turn off only **Chat and online analysis**.

If **Delete old keys** appears, use it to remove keys earlier versions stored for that profile. See [how Mika makes decisions](../Mika.md).

## Premiere alerts

Tap **Notify me** on the premiere pass and allow notifications. To use the same profile on another device, enable alerts there as well. Check **My upcoming premieres** on Home to manage each bell. iOS can delay or suspend background checks, particularly in Low Power Mode or after a force quit. Open Neko to check again.

## Widgets and playback

If iOS stops the WebKit content process during playback, Neko can reopen Home. Tap **Resume** to return to the last confirmed position of a public episode on your profile. This requires history and solo playback. Join rooms or connect a screen again manually.

Tap the gear in the player, then [Neko Pocket](../README.md#neko-pocket) for yen conversion, Japanese phrases, numbers, dates, local broadcast times and a marathon calculator. In portrait the video sits above the tools. In landscape it moves to the side.

- After opening Neko, add its widget to the Home Screen or Lock Screen. **Continue** opens your latest episode or your list if you have no progress. The medium widget also links to Mika, Explore and Downloads. Shortcuts use the active profile and keep the library inside the app.
- When playback supports it and duration is known, Neko displays a Live Activity with progress, pause and resume when the system permits. Compatible iPhones also show it in the Dynamic Island. Tap the activity to return. Personal files appear as **Private video**.
- In **Playback → Timer**, schedule a pause after 15, 30, 45 or 60 minutes. Choose **At the end** to finish the current episode without starting the next. Timed pauses carry over across episodes. Closing the player cancels the timer. On integrated channels, tap the moon beside AirPlay. Channel playlists support timed pauses only.
- Open **Cast** in the player. For compatible videos, choose **AirPlay** to select a receiver or switch back to your iPhone. Choose **iPhone output** and tap the AirPlay symbol to open the system picker for nearby displays and speakers.
- Open **My List → Create list** to name a list and choose titles. Tap **Save** on a title to organize it. For a list with a friend, choose **Friends → Lists** and select their profile.
- Tap the download arrow on an episode or part. For a standalone movie or special, tap **Download** below the playback controls. Confirm the proposed file if available. Open **Downloads** beside Mika to manage it.
- Under **My list → Downloads**, import MP4, M4V or MOV files. External providers may restrict downloads, AirPlay or Picture in Picture. Open **Watch Together** to share controls and reactions. Both participants need their own access.
- In player settings, open **Scenes and subtitles** to load SRT or WebVTT files from Files. Adjust the offset in tenths of a second. If progress tracking is enabled, you can bookmark a scene and set the end of the opening.
- Under **My list → My journal → Sync**, import a Neko JSON profile. Review the summary before merging with the active profile.
- Sync is optional and independent for each profile. Downloads remain on the device. The catalog includes adult sources. Browsing contacts external services. The original code is available under MIT. The data retains the licenses listed in **Resources**.

## Tests

Run `Tests/PhoneUpdates/run.sh` from the repository root on macOS to verify version comparisons, channel links, cache timing, offline behavior, reminders and opt-out. The simulator test `testUpdateNoticeAndManualCheck` exercises both languages with a local fixture.

With the **Neko** scheme and an empty test simulator, press **⌘U**. Tests cover tabs, search, Watch Together, the calendar, scenes, Downloads, Mika, widget links and rotation. Automated navigation tests run without connecting paid providers.

For the bilingual Mika bridge checks, run `xcrun simctl list devices booted` on your Mac. From the repository root, run `NEKO_TEST_SIMULATOR=booted Tests/SecondOpinion.command` when exactly one iOS simulator is running, or replace `booted` with its UDID. The checks validate both platforms, including private requests and provider receipts, without sending any questions. The separate [live check](../MAC.md#verify-mikas-orchestration) uses five billable production requests.

In the full repository, run `node Tests/Playback/PhoneControls.cjs` with Playwright and WebKit installed. `NEKO_PLAYWRIGHT` and `NEKO_WEBKIT` accept custom paths. The test uses iPhone and iPad viewport sizes, a simulated track and local messages to verify the timer, persistence across episodes, miniature player controls and double tapping while paused. Casting and system Picture in Picture require verification on compatible hardware.
