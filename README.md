# Neko 10.26.0

<img align="right" src="Web/assets/mark.svg" width="84" height="84" alt="">

Neko is an open source anime player for Apple silicon Macs and iPhones. Ask Mika to identify a show from a scene, keep a separate watchlist for each profile, or watch in sync with friends. Each remote screen needs access to its own video.

[Tour Neko](https://neko.akadoshingames.co/en/) · [Spanish site](https://neko.akadoshingames.co/) · [Latest release](https://github.com/akadoshin/neko/releases/latest) · [Release notes](Release-notes.md) · [Support Neko](https://neko.akadoshingames.co/en/#apoya)

[Contribute](CONTRIBUTING.md) · [Report a bug or suggest a feature](https://github.com/akadoshin/neko/issues/new/choose) · [Report a security issue privately](SECURITY.md)

## Get started

| Your device | Installation | Before you install |
| --- | --- | --- |
| Apple silicon Mac · macOS 14 or later | [Mac guide](https://neko.akadoshingames.co/en/#instalar-mac) | The Mac download is locally signed and lacks Apple notarization. |
| iPhone · iOS 17 or later | [iPhone guide](https://neko.akadoshingames.co/en/#iphone) | Use AltStore Classic or Xcode for personal signing. |

The catalog includes adult sources. You can use Neko without an account. [Mika’s online chat](#getting-started-with-mika) is on by default. [App analytics](#optional-app-analytics) are opt-in.

Choose **English**, **Español** or **System default** on the welcome screen or in **Preferences → General → App language**. The choice stays on that device. Neko follows English or Spanish system preferences and uses Spanish for other system languages. Your saved titles, watch history and conversations stay intact.

## Opening the Mac download

[Watch the Mac guide](https://neko.akadoshingames.co/en/#video-mac) · [Video in Spanish](https://neko.akadoshingames.co/#video-mac)

Open the DMG and drag Neko to Applications. The ZIP contains the same app. Both use a local signature and have no Apple notarization ticket. The [interactive Mac guide](https://neko.akadoshingames.co/en/#instalar-mac) can check either file locally. If macOS says it could not verify Neko, review the [specific warning](https://neko.akadoshingames.co/en/#aviso-mac). Stop if the checksum differs, the source is uncertain or macOS reports damage or malware. See [Apple’s guidance](https://support.apple.com/en-us/102445).

## Installing on iPhone

Follow the [interactive iPhone guide](https://neko.akadoshingames.co/en/#iphone). Install through AltStore Classic with a Mac or PC, or build from source in Xcode on a Mac. Both require a personal signature. Free provisioning expires after seven days. The independent catalog includes adult sources. See [installation and renewal](iPhone/README.md#build-and-install) for details.

## Keeping Neko current

If you have version 10.9.3 or earlier, quit Neko and replace the app in Applications once. While running, Mac releases check for signed updates hourly as of 10.22.0. Versions 10.10.0 through 10.21.0 check every six hours. It normally installs them when you quit. Use **Neko → Check for Updates…** or change **Automatic Updates** in the same menu. Developer builds keep their own code. On iPhone, open **Preferences → General → Neko updates** for the latest build and installation options.

See [release and recovery instructions](Updates.md) for publishing, security and platform limits.

## Build from source

| Platform | Requirements | Getting started |
| --- | --- | --- |
| Mac | Apple silicon, macOS 14 or later, Apple developer tools, Meson, Ninja and pkg-config (build only) | Run `./build.command` from this directory and open `dist/Neko.app`. |
| iPhone | iOS 17 or later and Xcode with the corresponding SDK | Open `Neko.xcodeproj`, choose the Neko scheme, select a simulator and press ⌘R. For a physical device, select your team under Signing & Capabilities and set an available bundle identifier. |
| Optional self-hosted relay | Node.js 22 or later | The app includes a managed relay. Follow the [relay guide](Relay/README.md) to host your own. |

The iPhone project includes shared sources and the touch interface in `iPhone/`. Regenerate it with `xcodegen generate -s Phone.yml`. The local Mac signature is suitable for development. Review signing and notarization before distributing the app.

## Account and sync

Open **Profiles → My account & devices** or **Preferences → General → Account and sync**. Choose **Create my account** on the device with your library. Save your recovery key privately under **Sync and recovery → Show private key**.

1. On your new Mac or iPhone, choose **Connect this device**. Keep the eight-character code on screen.
2. On your connected device, choose **Connect another device**, enter the code and select **Compare numbers**. You can also scan the QR with the connected iPhone’s Camera.
3. Compare the six digits on both screens. Select **Numbers match · Approve** only on a device you control and only if the numbers agree.
4. On the new device, choose the profile to sync. Review any **Link and merge** prompt before combining local and account data.

**Profiles on this account** lets you add more profiles individually. Up to eight profiles can share a household. An approved device has access to the whole account even if you sync just one profile. To recover your account without a connected device, choose **Use a recovery key**. Keep the key to yourself. See [setup, recovery and privacy](Backend.md).

## Neko Pocket

During playback, open **Playback settings → Neko Pocket** or press **B** on Mac. The video stays in view as you switch tools. Press **Esc** to go back, or close the pocket to return to the player.

- **Yen exchange** uses your profile region as a starting point. Choose a currency, enter an amount or use the quick additions. The arrows reverse the conversion. The app requests [Frankfurter reference rates](https://frankfurter.dev/) when you open the converter. Check the date under the result. A refresh can reuse the last response for one minute. Neko caches the feed for six hours and can use a marked offline copy for up to 30 days. You can also enter your own rate.
- **What did they say?** searches 45 expressions by Japanese spelling, pronunciation or meaning. Tap a phrase to see how to use it. The dice reveal a random entry from the selected category.
- **Japan time** translates a Japanese broadcast date to your device’s local time. Enter 25:30 for 01:30 the following day in Tokyo.
- **My marathon** includes the current episode, remaining time, speed and planned breaks. Later episodes use the current runtime as an estimate. For a film it shows only the projected finish.
- **Kanji numbers** shows the written number and its pronunciation. You can send a number straight to the yen converter.
- **Japanese calendar** converts a date to its era or looks up a year by era name.

Only the converter needs network access for updated rates. Frankfurter gets the same yen feed request for every currency. Amounts, manual rates, dates and glossary searches stay on the device. An explicit currency choice syncs with the linked profile.

## Neko TV remote

Start casting from Neko on Mac. Open the TV bar on an iPhone or another Mac using the same synced profile. A guest can use a temporary QR invitation after you approve it on the Mac. For separate viewing histories, invite a second profile through **Watch Together → One screen**. The casting Mac keeps playing when you close the remote. See [Mac controls](MAC.md#control-the-tv-from-another-device) and [iPhone controls](iPhone/README.md#tv-remote).

## Follow a premiere

Choose **Notify me** on an upcoming title to follow it. **Save** adds it to My List independently. Both appear under **My upcoming premieres** on Home. Tap the clock for local air time. Partial dates never start a countdown. Use the bell to stop following.

Neko checks public catalog pages for the selected edition. A future date or advertised episode count alone never triggers an alert. Your account syncs followed titles per profile. Device permissions and delivery receipts stay local. Private catalogs are excluded. Allow notifications on each device to see the title on the lock screen. With permission off, check Home for availability.

The Mac checks while Neko is running. On iPhone, iOS decides when background refresh can run. Reopening Neko checks again. Availability can lag the scheduled broadcast. A verified player listing cannot guarantee every stream is reachable.

## Save and organize

Open **My List → Create list** to name a personal list and choose titles. On a title page, **Save** lets you organize it into multiple lists. **Edit list** updates the name and membership. Deleting a personal list leaves the titles in My List.

**My List → Shared lists** and **Friends → Lists** open the same space. Select a friend to start a list together. From a title page you can also send the title, invite someone to watch or add it to a shared list.

Use the download arrow on an episode or part. For a standalone movie or special, choose **Download** below the playback controls. Neko checks for a compatible file and asks for confirmation before saving it. Open **Downloads** next to Mika or in **My List** to see your transfers and offline copies.

## Watch Together

Open **Friends** in the main navigation, at the top on Mac or at the bottom on iPhone. Use **Friends** to share with someone who has a separate account. Use **Watch together** for a session, including one without an account.

Open **Friends → My status** to go online, say you’re up for a show or share your current episode. Every session starts invisible on that device. You can still see friends who share with you. The number on the two cats counts these friends. A pink dot marks pending activity.

Use **Share with** to select specific contacts. When playback is paused, private or excluded from history, **Share what I watch** shows only your online status. If nobody is sharing, you can still send an invitation or choose **Sparks** next to a name.

You can invite a friend before choosing an episode. With Neko open, an invitation stays visible until you respond, set it aside or it expires. Find it again in **Friends → Activity**. If you both send compatible invitations to each other at the same time, Neko keeps one room with the original host. An invitation to a larger group still needs a separate decision.

### Room alerts with Neko closed

1. On an account-linked profile, open **Friends → Activity → Room alerts** and choose **Create code**. Copy the single-use code. It expires in ten minutes.
2. On Mac open [Neko Duo](https://neko.akadoshingames.co/alerts/) in Safari on macOS Ventura or newer, or in a supported desktop browser. On iPhone with iOS 16.4 or later, open the same link in Safari, tap **Share → Add to Home Screen**, then launch **Neko Duo** from its icon.
3. Paste the code, enable alerts and allow notifications when prompted. Send a test. Repeat on each device you want to notify.

The alert opens a link to review activity. Joining and playback always require a separate decision. Delivery depends on browser support, connectivity and system notification settings, including Focus. The browser can be linked to one profile at a time. Remove just this device in Neko Duo, or disable all alerts for the profile in Neko.

### In the room

In a private room, chat, pick a title or pass the choice to your partner. If a title was already selected, playback waits for the other person and the shared countdown. In a group or a one-screen room, the host can choose a title or select **Start together** once someone has joined. Each participant controls progress saving independently.

On a friend’s episode, choose **Ask to join**. The host reviews your request in **Activity**. Once invited, select **Join** and choose whether to save your progress.

- **Add a friend.** Copy your 10-character ID or open **My QR and link**. The other person chooses **Add a friend**, enters the ID or link and selects **Send request**. You decide whether to accept in **Activity**. Earlier one-use friend links work until used or expired.
- **Share a link.** Anyone with a friend link sees the name and avatar you shared. Change your friend ID to invalidate the link. Sharing your short ID alone does not create a public preview.
- **Choose what to watch.** Open a friend’s shared list to vote, reserve a series or get suggestions from **Mika for two**. Use the star to pin the list to Home. From a title, send its details or invite someone to watch.
- **Watch together.** Choose **On this screen** for a local guest, **One screen** for a remote control or **Create a group** for up to four profiles. Each person can choose whether to save progress.
- **Invite by private link.** Choose **Create private room**. Share the invitation privately or show the QR for the other person’s phone camera. To join manually, choose **Join by link or QR**, paste the link or a previous-format room code and confirm **Join room**. Opening the link alone never joins a room. Invitations last ten minutes.

**Still there?** Open **My status** in a private room. **I’m here** shares a one-minute check-in. You can also say you want the next episode, prefer another title or are done for today. Select your choice again to clear it. The room stays open for chat after the episode. A connection only tells you the other device is reachable.

**Deciding together.** In a group or a one-screen room, open **Up next** while watching or decide at the end. Choose **New title** to suggest a public title from your library or search. The host reviews the suggestion before switching. Choose **I’m done** to stay in chat and hold the next video. When a next episode is available, everyone can vote in the last ten seconds or at the end.

**Taking a break.** Choose **Be right back** to pause together or send the notice and let the video play. Closing the prompt sends nothing. Choose **I’m back** when you return. If your pause still applies, you can resume together or leave the video paused.

**Chat.** Select the heart next to a message for reactions and replies. Select a quote to read the original without moving the video. The lightning bolt adds a phrase to your draft. Edit it before you send.

See [Mac controls](MAC.md#watch-together), [iPhone controls](iPhone/README.md#watch-together), [shared data and progress](Backend.md#watch-together) and the [private relay](Relay/README.md).

## Support Neko

Support development with a [one-time coffee on GitHub Sponsors](https://github.com/sponsors/akadoshin?frequency=one-time). Sponsorship is optional and does not change access to Neko.

## Getting started with Mika

Select **Mika** in the navigation bar or press **⌘J** on Mac. You can minimize a conversation and keep browsing while the reply arrives. On iPhone you can also swipe down from the chat header. Change **Mika by your side** in **My profile → Mika and my privacy** to control when suggestions appear.

Ask Mika to identify an anime from a scene without signing up or configuring API keys. Chat and online analysis are on by default. To turn them off, go to **My profile → Mika and my privacy → Chat and online analysis**. The local catalog stays available.

Every eligible chat turn uses OpenAI or Anthropic through Neko’s server. It receives the current question and relevant public metadata over TLS. For private actions it receives only the action type. Tap the provider label for the actual model. If the service is unavailable, retry or use the catalog. Apple Intelligence can screen ambiguous questions locally and assist with Home and search. The app never includes credentials, earlier conversations or viewing history in model inputs. Keep personal details out of your questions.

Guests get up to **8 analyses per installation per day**. A linked account gets up to **40 per day** across all profiles and devices. Quotas reset at midnight in Colombia. See [how Mika works](Mika.md) and the [service operations guide](Deploy/Mika.md).

## Data and preferences

- Neko contacts external services to refresh the catalog, retrieve title details and play videos. The catalog includes adult content sources. Some titles, searches and image requests go to the corresponding services.
- You can optionally [sync selected profiles](Backend.md) between Mac and iPhone through device pairing. Downloads stay on the device. Apple Intelligence features depend on the operating system and available models.
- TMDB credentials are optional and independent of Mika. Keep them outside the repository.
- Some sources restrict access by region or subscription. Only access or save material you have permission to use. The app's open source license grants no rights to third-party videos or trademarks.

## Optional app analytics

Choose whether to share daily counters for this installation in **Preferences → Privacy**. Sharing starts only after you opt in. The choice covers every profile on this device. Turning it off requests deletion. A second choice enables live activity and playback counts using a temporary session code. Existing daily consent never enables live reporting. The [private dashboard](Insights.md) counts participating installations, activity, return visits and playback quality. It excludes titles, text, account credentials and profile identifiers.

Online services separately count requests, failures, aggregate Mika budget use, invitation outcomes and device transfers. The [operations guide](Insights.md#read-the-operations-report) explains these totals and the limits of live room counts. Operators can [open the private panel](Insights.md#open-the-private-dashboard) to check services, recover delayed feeds and adjust Mika's limits.

## Documentation

- [Mac manual](MAC.md), [iPhone, widgets and Live Activities](iPhone/README.md) and [interface design](Design.md)
- [Mika](Mika.md), [local index](Tools/ExploreIndex.md) and [multilingual models](Tools/Multilingual.md)
- [Performance](Performance.md) and [regional catalog](Colombia.md)
- [Credits, data licenses and external resources](THIRD_PARTY.md)

## Check your contribution

The [contributing guide](CONTRIBUTING.md) explains how to run Neko CI locally, test a change on Mac or iPhone, and open a pull request. Read the [code of conduct](CODE_OF_CONDUCT.md) before participating.

## Website

See the [website and donations guide](Web-guide.md) to prepare downloads, set up a support page and build the site.

## License

Neko's original code is available under the [MIT license](LICENSE). Third-party data, trademarks, fonts, models and assets retain the terms and credits listed in [THIRD_PARTY.md](THIRD_PARTY.md). See also the [contributing guide](CONTRIBUTING.md).
