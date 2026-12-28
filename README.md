# Neko 10.11.0

[Neko website](https://neko.akadoshingames.co/) · [Downloads](https://github.com/akadoshin/neko/releases/latest) · [Support Neko](https://neko.akadoshingames.co/en/#apoya) · [Report an issue](https://github.com/akadoshin/neko/issues/new/choose)

[Release notes](Release-notes.md) · [iPhone, widgets and Live Activities](iPhone/README.md) · [Mika](Mika.md) · [Website and donations](Web-guide.md)

Neko brings anime search, series and movie details, playback, profiles and recommendations to Mac and iPhone. Mika can identify a title from clues and search the local index. Watch Together lets people share controls, messages and reactions. For remote playback each screen needs its own access to the video.

Choose **English**, **Español** or **System default** on the welcome screen or in **Preferences → General → App language**. The choice stays on that device. Neko follows English or Spanish system preferences and uses Spanish for other system languages. Your saved titles, watch history and conversations stay intact.

## Opening the Mac download

[Watch the Mac guide](https://neko.akadoshingames.co/en/#video-mac) · [Video in Spanish](https://neko.akadoshingames.co/#video-mac)

Open the DMG and drag Neko to Applications. The ZIP contains the same app. Both use a local signature and have no Apple notarization ticket. The [interactive Mac guide](https://neko.akadoshingames.co/en/#instalar-mac) can check either file locally. If macOS says it could not verify Neko, review the [specific warning](https://neko.akadoshingames.co/en/#aviso-mac). Stop if the checksum differs, the source is uncertain or macOS reports damage or malware. See [Apple’s guidance](https://support.apple.com/en-us/102445).

## Installing on iPhone

Follow the [interactive iPhone guide](https://neko.akadoshingames.co/en/#iphone). Install through AltStore Classic with a Mac or PC, or build from source in Xcode on a Mac. Both require a personal signature. Free provisioning expires after seven days. The independent catalog includes adult sources. See [installation and renewal](iPhone/README.md#build-and-install) for details.

## Keeping Neko current

If you have version 10.9.3 or earlier, quit Neko and replace the app in Applications once. Starting in 10.10.0, the Mac release checks for signed updates every six hours while running. It normally installs them when you quit. Use **Neko → Check for Updates…** or change **Automatic Updates** in the same menu. Developer builds keep their own code. On iPhone, open **Preferences → General → Neko updates** for the latest build and installation options.

See [release and recovery instructions](Updates.md) for publishing, security and platform limits.

## Build from source

| Platform | Requirements | Getting started |
| --- | --- | --- |
| Mac | Apple silicon, macOS 14 or later and Apple developer tools | Run `./build.command` from this directory and open `dist/Neko.app`. |
| iPhone | iOS 17 or later and Xcode with the corresponding SDK | Open `Neko.xcodeproj`, choose the Neko scheme, select a simulator and press ⌘R. For a physical device, select your team under Signing & Capabilities and set an available bundle identifier. |
| Optional self-hosted relay | Node.js 22 or later | The app includes a managed relay. Follow the [relay guide](Relay/README.md) to host your own. |

The iPhone project includes shared sources and the touch interface in `iPhone/`. Regenerate it with `xcodegen generate -s Phone.yml`. The local Mac signature is suitable for development. Review signing and notarization before distributing the app.

## Account and sync

One account supports up to eight profiles. Open **Profiles → Account & shared profiles** or **Preferences → General → Account and sync**. Choose **Create account** and save the private key. On an existing account, choose **Enable shared profiles**.

Choose **Account profiles → Create profile**. Enter the other person’s name and pick an avatar. Their empty profile appears on the account and this device. Your profile stays active. On their device, they can choose **I already have a key → See profiles**, enter the shared key, select their name and confirm the merge.

If you haven’t created their profile yet, they can choose **Add my own profile** instead. An existing local profile can use **Join the account of …** on the same device. Neko encrypts the directory and each library on the device. Anyone with the key has access to all profiles. See [accounts, privacy and self-hosting](Backend.md).

## Watch Together

Open the two-cat button on Home, a title or the player. Choose someone in your household or add a friend by one-time link, code or QR. Each friend request needs approval. Keep your recovery key private.

- Pin a profile to resume together from Home. Send a title, suggest a time, reserve a series or vote on your private list.
- Pick **One screen** to watch with another local profile or use a phone as a remote. A guest can save from the moment they join or just watch.
- Choose a group for up to four profiles. For a private two-person session, invite someone directly. A [temporary room](Relay/README.md) also works without adding a friend.
- Read [how shared data and history work](Backend.md#watch-together) before inviting someone. Instructions for [Mac](MAC.md#watch-together) and [iPhone](iPhone/README.md#watch-together) cover the player controls.

## Support Neko

Support development with a [one-time coffee on GitHub Sponsors](https://github.com/sponsors/akadoshin?frequency=one-time). Sponsorship is optional and does not change access to Neko.

## Getting started with Mika

Ask Mika to identify an anime from a scene without signing up or configuring API keys. Online analysis is on by default. To turn it off, go to **My profile → Mika and my privacy → Online analysis**. The local catalog stays available.

For eligible requests that need more context, Neko sends the current question and relevant public metadata over TLS. The server can read this data and automatically selects a model from OpenAI or Anthropic. The app never includes credentials, earlier conversations or viewing history in model inputs. Keep personal details out of your questions.

Guests get up to **8 analyses per installation per day**. A linked account gets up to **40 per day** across all profiles and devices. Quotas reset at midnight in Colombia. See [how Mika works](Mika.md) and the [service operations guide](Deploy/Mika.md).

## Data and preferences

- Neko contacts external services to refresh the catalog, retrieve title details and play videos. The catalog includes adult content sources. Some titles, searches and image requests go to the corresponding services.
- You can optionally [sync each profile](Backend.md) between Mac and iPhone using a private key. Downloads stay on the device. Apple Intelligence features depend on the operating system and available models.
- TMDB credentials are optional and independent of Mika. Keep them outside the repository.
- Some sources restrict access by region or subscription. Only access or save material you have permission to use. The app's open source license grants no rights to third-party videos or trademarks.

## Documentation

- [Mac manual](MAC.md) and [interface design](Design.md)
- [Mika](Mika.md), [local index](Tools/ExploreIndex.md) and [multilingual models](Tools/Multilingual.md)
- [Performance](Performance.md) and [regional catalog](Colombia.md)
- [Credits, data licenses and external resources](THIRD_PARTY.md)

## Check your contribution

From the repository root, run `node --test Tests/*.test.cjs Tools/editorial.test.mjs` with Node.js 22 or later. Additional macOS tests are in `Tests/`. For iPhone, press ⌘U with a test simulator selected. Read the instructions before running tests that contact third parties.

Describe the change, how you tested it and the source of any new assets. Remove credentials, profile data, private material and temporary URLs from shared reports and screenshots.

## Website

See the [website and donations guide](Web-guide.md) to prepare downloads, set up a support page and build the site.

## License

Neko's original code is available under the [MIT license](LICENSE). Third-party data, trademarks, fonts, models and assets retain the terms and credits listed in [THIRD_PARTY.md](THIRD_PARTY.md). See also the [contributing guide](CONTRIBUTING.md).
