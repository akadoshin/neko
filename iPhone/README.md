# Neko for iPhone · 10.8

The project includes the app and **NekoWidget** extension for iOS 17 or later. Both targets share the deployment target and build version. You can start using the app without an account.

Choose English or Spanish on the welcome screen or in **Preferences → General → App language**. Each device remembers its own choice. Live Activities use the language of the app when playback starts.

## Continue on another device

Under **Preferences → General → Account and sync**, create an account on the first device. Choose **Show private key** and save a copy in your password manager. On the second device, open the profile to connect and choose **I already have a key**. Review the notice before merging libraries. Each account corresponds to one profile.

The app stores the key in Keychain and encrypts the snapshot before sending it. Recovery requires the key or a linked device. Disconnecting keeps the local copy. Deleting an account removes the active server copy and leaves local libraries intact. The device matches searches against Neko's public data. See [how the service works](https://github.com/akadoshin/neko/blob/main/Backend.md).

On **Home**, swipe across the genre row to reveal more options. The ink mark shows the selection. Under **Watch Together**, choose Create room or Join. Before creating an invitation, select Same Wi-Fi or Remote.

## Build and install

1. Open **Neko.xcodeproj** in Xcode. The **Neko** scheme runs the app and embeds its extension. Select an iPhone simulator and press **⌘R**. To use the standalone **Neko-Simulador-arm64.zip**, extract the app and drag it into Simulator on an Apple silicon Mac.
2. For a physical iPhone, connect the phone to the Mac, unlock it and select it as the destination. Select your signing team under **Signing & Capabilities** for both **Neko** and **NekoWidget**. If Xcode requests another identifier, change the project-level **NEKO_PHONE_ID** in **Build Settings** to an ID available to your team. The extension automatically adds the `.widget` suffix.
3. Press **⌘R** and follow the trust and Developer Mode prompts. The simulator ZIP runs only in Simulator. Development signing depends on your Apple account.
4. After changing the folder structure, regenerate the project with `xcodegen generate --spec Phone.yml` if needed. Save local signing settings first.

## Browse the library

- On **Home**, touch and hold a cover to open a quick preview. Swipe horizontally over it to continue along the row or vertically to scroll the page. Tap the active tab again to return to the top.
- Under **My list → My journal**, swipe the section row to reach **My year** and **Sync**. The row stays visible while you browse the calendar. Open a title's details to see its **Saga guide**.
- While reading an older reply in Mika's chat, tap **Jump to end** to return to the latest messages.

## Using Mika from the first launch

Mika works immediately without registration or API keys. The catalog, multilingual vectors and planner run on the iPhone. Apple Intelligence interprets requests on supported devices and in supported languages.

**Online analysis** is enabled by default. If you remember a scene and the phone needs help, Neko's server can automatically select a model from OpenAI or Anthropic. Eligible questions and relevant public title details travel over TLS. The server and provider can read them. The app keeps credentials, previous chats and viewing history out of the analysis. Avoid entering personal data.

Guests receive up to 8 analyses per installation each day. Linked accounts receive up to 40 across their devices. Quotas reset at midnight in Colombia. Under **My profile → Mika and my privacy**, tap **Refresh Mika quota** to see your balance. To retain local AI while disabling remote analysis, turn off **Online analysis** and leave **Use AI in Mika** on.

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

With the **Neko** scheme and an empty test simulator, press **⌘U**. Tests cover tabs, search, Watch Together, the calendar, scenes, Downloads, Mika, widget links and rotation. Automated navigation tests run without connecting paid providers.

In the full repository, run `node Tests/Playback/PhoneControls.cjs` with Playwright and WebKit installed. `NEKO_PLAYWRIGHT` and `NEKO_WEBKIT` accept custom paths. The test uses five viewport sizes, a simulated track and local messages to verify the timer, persistence across episodes, miniature player controls and double tapping while paused. Casting and system Picture in Picture require verification on compatible hardware.
