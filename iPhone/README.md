# Neko for iPhone · 10.11.0

The project includes the app and **NekoWidget** extension for iOS 17 or later. Both targets share the deployment target and build version. You can start using the app without an account.

Choose English or Spanish on the welcome screen or in **Preferences → General → App language**. Each device remembers its own choice. Live Activities use the language of the app when playback starts.

## Updates

Starting in 10.10.0 (build 15), Neko checks for releases when you open or return to the app. It reuses a successful check for six hours and waits 15 minutes before retrying a failed check. Notices wait until you finish watching and close other panels. Tap a notice for instructions, a 24-hour reminder or **Skip this build**. Dismissing the notice also postpones it for 24 hours. A newer build can still appear.

Open **Preferences → General → Neko updates** to turn automatic checks off on this iPhone. **Check now** works even if you turned checks off or skipped a build. The check reads [public release metadata](https://neko.akadoshingames.co/updates/iphone.json) without sending profiles, account keys or viewing history.

Install this first update using the [iPhone instructions](https://neko.akadoshingames.co/en/#iphone). For Xcode builds, keep your signing team and bundle ID. If someone registered the device for you, ask them for the new build. Neko never installs executable code itself.

For maintainers, the project setting `NEKO_PHONE_CHANNEL` defaults to `local` for Xcode, Simulator and registered devices. Only set `appstore` or `testflight` for a corresponding distribution. Publish the matching `appStoreID` or `testFlightCode` in the feed once the build is available there. Neko constructs the Apple link from that identifier and suppresses notices if it is missing.

## Continue on another device

1. Open **Profiles → Account & shared profiles** or **Preferences → General → Account and sync**. Choose **Create account**. For an existing single-profile account, choose **Enable shared profiles**.
2. Choose **Show private key** and save the key in a password manager. Share it only with people you trust. The key grants access to all profiles.
3. Tap **Account profiles → Create profile**. Enter the other person’s name and choose an avatar. Their empty profile appears on this iPhone and the account. Your profile stays active.
4. On the other device, choose **I already have a key**, enter the key and tap **See profiles**. Choose the matching name and confirm **Link and merge**. If the profile hasn’t been created yet, tap **Add my own profile**.
5. To connect a second local profile, open it and tap **Join the account of …**. To add existing household profiles to your phone, choose **Account profiles → Bring missing profiles here**.

Keychain protects the key. Neko encrypts each library and the profile directory before sending them. Recovery requires the key or a linked device. Disconnecting keeps the local copy. Deleting the account removes every profile's server copy and keeps local libraries intact. See [accounts and shared services](../Backend.md).

## Watch Together

Tap the two cats on Home, a title or the player. Pick a household profile, or add someone on a different account with a one-time link, code or QR image. Send the request and have them approve it in Activity. Never send anyone your recovery key.

Use **One screen** to control the video on a Mac from your phone. Choose whether to save your own progress. In a remote pair or group, keep the apps open while each screen plays its own copy. The group can vote to continue. For a one-off invitation, use **Temporary room**. Read [shared data and privacy](../Backend.md#watch-together).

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

Mika works immediately without registration or API keys. The catalog, multilingual vectors and planner run on the iPhone. Apple Intelligence interprets requests on supported devices and in supported languages.

**Online analysis** is enabled by default. If you remember a scene and the phone needs help, Neko's server can automatically select a model from OpenAI or Anthropic. Eligible questions and relevant public title details travel over TLS. The server and provider can read them. The app keeps credentials, previous chats and viewing history out of the analysis. Avoid entering personal data.

Guests receive up to 8 analyses per installation each day. Linked accounts receive up to 40 across all profiles and devices. Quotas reset at midnight in Colombia. Under **My profile → Mika and my privacy**, tap **Refresh Mika quota** to see your balance. To retain local AI while disabling remote analysis, turn off **Online analysis** and leave **Use AI in Mika** on.

If **Delete old keys** appears, use it to remove keys earlier versions stored for that profile. See [how Mika makes decisions](../Mika.md).

## Widgets and playback

- After opening Neko, add its widget to the Home Screen or Lock Screen. **Continue** opens your latest episode or your list if you have no progress. The medium widget also links to Mika, Explore and Downloads. Shortcuts use the active profile and keep the library inside the app.
- When playback supports it and duration is known, Neko displays a Live Activity with progress, pause and resume when the system permits. Compatible iPhones also show it in the Dynamic Island. Tap the activity to return. Personal files appear as **Private video**.
- In **Playback → Timer**, schedule a pause after 15, 30, 45 or 60 minutes. Choose **At the end** to finish the current episode without starting the next. Timed pauses carry over across episodes. Closing the player cancels the timer. On integrated channels, tap the moon beside AirPlay. Channel playlists support timed pauses only.
- Under **My list → Downloads**, import MP4, M4V or MOV files. External providers may restrict downloads, AirPlay or Picture in Picture. Open **Watch Together** to share controls and reactions. Both participants need their own access.
- In player settings, open **Scenes and subtitles** to load SRT or WebVTT files from Files. Adjust the offset in tenths of a second. If progress tracking is enabled, you can bookmark a scene and set the end of the opening.
- Under **My list → My journal → Sync**, import a Neko JSON profile. Review the summary before merging with the active profile.
- Sync is optional and independent for each profile. Downloads remain on the device. The catalog includes adult sources. Browsing contacts external services. The original code is available under MIT. The data retains the licenses listed in **Resources**.

## Tests

Run `Tests/PhoneUpdates/run.sh` from the repository root on macOS to verify version comparisons, channel links, cache timing, offline behavior, reminders and opt-out. The simulator test `testUpdateNoticeAndManualCheck` exercises both languages with a local fixture.

With the **Neko** scheme and an empty test simulator, press **⌘U**. Tests cover tabs, search, Watch Together, the calendar, scenes, Downloads, Mika, widget links and rotation. Automated navigation tests run without connecting paid providers.

In the full repository, run `node Tests/Playback/PhoneControls.cjs` with Playwright and WebKit installed. `NEKO_PLAYWRIGHT` and `NEKO_WEBKIT` accept custom paths. The test uses five viewport sizes, a simulated track and local messages to verify the timer, persistence across episodes, miniature player controls and double tapping while paused. Casting and system Picture in Picture require verification on compatible hardware.
