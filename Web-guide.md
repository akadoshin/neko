# Neko website

**Web/** contains the bilingual templates, styles, scripts and original assets. The portable build runs from static files or a subdirectory. Production uses a build step to render each language at a separate address. No client framework or rendering service is required.

| Page | Spanish | English |
| --- | --- | --- |
| Home | [Home](https://neko.akadoshingames.co/) | [Home](https://neko.akadoshingames.co/en/) |
| Project, privacy and licenses | [Project](https://neko.akadoshingames.co/proyecto) | [Project](https://neko.akadoshingames.co/en/project) |

Public URLs determine the language. Old **?lang=en** and **?lang=es** links still work. The offline archive honors the query, saved preference and browser language in that order. Switching languages preserves gallery and guide state. To link a specific screen use **/en/?view=profiles&device=iphone#galeria** or set **device=mac**. Use **#descargas** for both platforms and **#iphone** to open the iPhone installation instructions directly.

## Room alerts

Serve **/alerts/** at the root of the HTTPS site. Its service worker only controls this route. Keep analytics, login keys and pairing codes out of the URL. Notifications link to the activity screen through an explicit user action. See [backend setup](Backend.md#optional-web-push-for-invitations) and [device setup](README.md#room-alerts-with-neko-closed).

Run **node Tests/PushUI.cjs** to test the bilingual flows with isolated browser APIs. For real Chrome delivery, set **NEKO_TEST_SITE** and **NEKO_TEST_API** to the two loopback Workers with a disposable development key and run **node Tests/Web/RoomPush.cjs**. Use **--live** only for an authorized production check. This creates a temporary account, registers a clean Chrome profile, sends a real test and invitation with the tab closed for the invitation, checks revocation and removes the account.

## Landing page interactions

The cover keeps the same artwork in both languages. The first pointer or keyboard interaction with the scene switch loads the night illustration. The Watch Together demo runs entirely in the browser. It keeps the selected sticker visible even with reduced motion enabled. The break preview at **#juntos** lets visitors try both pause states locally. It never creates a room or sends a message. The Pocket tour at **#bolsillo** opens the device-specific player capture.

Run the following with the Playwright setup used by the gallery. The suite checks keyboard navigation, sticky header clearance, landscape downloads, language switching, reactions and reduced motion in Chromium and WebKit.

```sh
node Tests/Web/Landing.cjs Web
node Tests/Web/Landing.cjs dist/public
```

## Search and sharing

The public build creates localized HTML, reciprocal hreflang links, canonical URLs, social previews, structured data and an XML sitemap. It serves a bilingual 404 for unknown URLs. Keep the domain verification record active and submit **/sitemap.xml** to the matching URL-prefix property in Google Search Console. For a new domain, verify ownership independently. An optional meta token is supported for sites without DNS verification. Check the four URLs with JavaScript disabled before publishing. Do not supply a rating for the client based on ratings of shows.

### Friend invitations

The site Worker renders `/friend/<handle>` in English or Spanish through the `NEKO_API` service binding. Deploy the API first. The page sends a fresh, credential-free request for the public preview. It never loads analytics. Keep these paths out of the sitemap and use anonymous test profiles when verifying a release. The original fragment format only works client-side and cannot provide a personalized crawler preview.

`Deploy/friend-art.mjs` builds one JPEG per avatar and color with Sharp from the same vectors as the app. The Worker selects a static image and puts the escaped display name into the title. Rebuild the four public landing page cards with `node Tools/social-cards.cjs` using Playwright when the featured screenshots change. Run `node --test Deploy/tests/{friend,seo}.test.mjs` and `node Tests/Web/Friend.cjs dist/public` for metadata, legacy handoff and privacy checks.

On Apple devices, visible first navigations attempt the registered Neko scheme. Browsers may ask for a tap. The explicit link, copy action and installation instructions remain available. The app requires a separate request and approval.

## Optional website analytics

Use public links like `/?via=yt-duo#juntos` and `/en/?via=ig-mika#mika`. Choose one source from `yt`, `ig`, `tt`, `gh`, `dev`, `hn`, `rd`, `dc` or `community` and one topic from `duo`, `mika`, `sync`, `source` or `profile`. The site ignores duplicate, unknown or UTM-mixed codes. The only exception is the exact set of tags Instagram adds to `via=ig-profile` links (`utm_source=ig`, `utm_medium=social`, `utm_content=link_in_bio`). The analytics payload excludes these tags and click IDs. Never use personal identifiers or private invitation links for campaigns.

After opt-in, filter GA4 traffic acquisition for `neko_launch` and compare source, medium and manual ad content for `page_view` and `download_click`. The site reads the current page's code without storing it or linking it to app telemetry. GA4 has its own session attribution rules. Clicks can repeat and do not prove installation.

The app uses its own opt-in service and [private report](Insights.md). Website consent cannot enable it. Keep the operator report outside the web assets and release archives.

The production build selects the Neko stream only for its exact HTTPS origin. Forks need their own GA4 property and public measurement ID. Disable enhanced measurement on the web stream. Consent and event configuration must run before tag initialization to prevent automatic page views with query strings. The stream receives a fixed page path without query, fragment or referring address. Do not place credentials or Measurement Protocol secrets in the site.

Visitors can accept, decline or change the choice in Analytics. The choice expires after 180 days. Host-only analytics cookies expire after at most 90 days. Withdrawal clears the site's analytics cookies. Global Privacy Control and Do Not Track disable collection. The desktop and iPhone applications are outside this integration.

| Event | Meaning |
| --- | --- |
| page_view | First consented view of the document |
| download_click | File link click. `download_type` is `mac` for either Mac file, `phone` for the Xcode project, `ipa` for the device package, `sim` for the Simulator or `source` for the full source. A click does not confirm installation. |
| gallery_open | First interaction with the gallery or tour |
| install_guide_open, install_video_play | Mac guide link and Mac tutorial playback |
| repository_click, support_click | Interest in source code or supporting the project |

Run the following checks with Playwright configured as for the installation guide. The consent suite intercepts the tag instead of recording test traffic. After a release, check the actual collection request and Realtime report in a fresh browser session. A clean session should make no requests to Google before opt-in.

```sh
node --test Deploy/tests/seo.test.mjs
node Tests/Web/Metrics.cjs
```

## Product screenshots

Keep matching captures in **Web/assets/screens/** under the release number and locale. Each feature has a Mac file and an iPhone file prefixed with **ios-**. Use the actual interface, test profiles and sample content. Check the text, controls and image boundaries at both phone and desktop sizes. When refreshing the gallery, update the image path in **Web/neko.js**, the fallback in **Web/index.html** and the credits in **Web/proyecto.html**. Keep the iPhone screenshot URLs in [the AltStore source](Deploy/altstore.mjs) aligned with the gallery. Test the tour, language switching and full-size images with the same Playwright setup as the Mac guide.

```sh
node Tests/Web/Gallery.cjs http://127.0.0.1:8741/
```

## iPhone installation guide

The [three-step guide](https://neko.akadoshingames.co/en/#iphone) links to the Mac and Windows instructions for AltStore Classic. Its desktop QR code opens the localized **?setup=source#iphone** step in the phone browser. On iPhone, choose **Open in AltStore** or copy the [source URL](https://neko.akadoshingames.co/updates/altstore.json) into AltStore Classic. The source identifies the catalog as including adult content. A separate section offers the Xcode project and the Simulator download. The manual IPA download requires personal signing.

With a free Apple Account, refresh signing within seven days. The guide explains how to keep AltServer available for refreshes. Installing a newer Neko release is a separate action. See [iPhone setup](iPhone/README.md) and [packaging](Tools/Package-phone.md).

After changing the host or localized paths, update the source links in **Web/index.html**, the allowed origin in **Web/neko.js**, the release configuration and the QR destinations in **Tools/PhoneCode.swift**. Run `xcrun swift Tools/PhoneCode.swift` from the repository root on macOS to regenerate and decode both PNGs. Check the guide on desktop and phone in both languages.

```sh
node Tests/Web/PhoneGuide.cjs http://127.0.0.1:8741/
```

## Mac installation guide

The primary download is a [drag-to-Applications DMG](Tools/MacDisk/README.md). The matching ZIP remains available for Sparkle updates and manual installation. Mac downloads use the browser’s normal download flow and open the guide on the same page. Link directly to **#instalar-mac** for verification or **#aviso-mac** for the unverified application alert. With a matching file selected, the guide reports a byte-for-byte match with the published archive. A different file or a read error blocks the installation steps. An alert about malware or damage has its own stop screen.

The [silent video](https://neko.akadoshingames.co/en/#video-mac) uses illustrated examples with on-screen instructions. Select **Watch video** on a step to start there, or **Steps** to return at the current chapter. The English and Spanish videos each run 59 seconds and use [one timeline](Web/assets/mac-steps.js). [Regenerate the media](Tools/MacTour/README.md) when changing the timeline, artwork or filename pattern. The illustrations abbreviate the version number. Serve MP4 files with byte ranges so Safari can load and seek. The site Worker handles ranges for the two movies when the static host returns the entire file.

The **Drag Neko** step explains the one-time replacement for Macs running 10.9.3 or earlier. Keep the first-launch warning until Apple notarizes the build. Sparkle checks the signature of subsequent updates independently of that warning.

The site builder derives the expected size and SHA-256 digest for each Mac download and embeds them in config.js. Serve the generated site over HTTPS or localhost to enable Web Crypto. The browser reads the selected file locally. On browsers without Web Crypto the published checksums remain available. The digest checks release consistency only. It cannot establish publisher identity, detect malware or grant permission to open the app.

For a notarized release, run [the Mac distribution workflow](MAC.md#distribute-a-notarized-mac-zip) and update the local-signature warnings in the guide before publishing. Check both languages using `playwright-core` with its Chromium and WebKit browsers installed. Put the actual release DMG, matching ZIP and SHA256SUMS.txt in the same directory.

```sh
node Tests/Web/MacGuide.cjs http://127.0.0.1:8741/ dist/web/descargas/Neko-*-Mac.dmg
```

## Configure the coffee link

The official site links directly to [the maintainer's one-time sponsorship page](https://github.com/sponsors/akadoshin?frequency=one-time) in both languages, including static HTML. The project also exposes the Sponsor button through GitHub's funding configuration. If the listing closes, remove the configured link and rebuild to restore the automatic check and community fallback. Neko never collects card, tax or banking details. A support click measures interest only.

For the automatic integration, the owner of the personal GitHub account completes [Sponsors onboarding](https://docs.github.com/en/sponsors/receiving-sponsorships-through-github-sponsors/setting-up-github-sponsors-for-your-personal-account), confirms project eligibility and sets up payouts and tax forms directly with GitHub and its partners. Keep the repository owner, **SPONSOR_LOGIN** and **.github/FUNDING.yml** aligned. Offer a one-time tier to let visitors buy a coffee without signing up for a monthly payment. Check the public profile and recipient in a signed-out browser before announcing it. Sponsoring development grants no media rights, subscriptions or premium access.

For a different provider, confirm the provider permits the project and verify the recipient and amount options in its public checkout. Set **coffee** in **Web/config.js** or **NEKO_CAFE** during the build to that reusable HTTPS link. This overrides discovery and also works in static HTML. Never enter a private checkout session, an API key, bank details, an onboarding link or a URL containing credentials. Remove the setting and rebuild if the checkout closes.

Run `node --test Tests/WebSupport.test.cjs Deploy/tests/seo.test.mjs` and `node Tests/Web/Support.cjs` with the same browser setup used for the gallery. After deploying, verify `/apoyo.json` and both `/#apoya` and `/en/#apoya`. Check the recipient, frequency and destination on the provider page without sending money.

## Build a release

Building the website from existing artifacts requires Git, Node 22.19 or later and unzip. If you downloaded a source archive without history, initialize a repository in the project folder, review the files and commit the changes before building the site.

Place five files from the same release in an `artifacts/` working directory.

- `Neko-<version>-Mac.dmg` and `Neko-<version>-Mac.zip`
- `Neko-<version>-iPhone.ipa`, `Neko-iPhone.zip` and `Neko-Simulador-arm64.zip`

The builder uses `CFBundleShortVersionString` from [Info.plist](Info.plist) for the Mac and IPA filenames, both languages’ version labels and the optional `{version}` token in the download prefix. A mismatched numeric GitHub release tag stops the build. The unbuilt templates use generic labels and filenames. Run these commands from the repository root.

```sh
node Tools/site.mjs artifacts dist/web
cd dist/web/descargas
shasum -a 256 -c SHA256SUMS.txt
```

The script checks for nonempty inputs, tests the ZIP and IPA archives, exports a source ZIP from the latest Git commit, calculates SHA-256 checksums for all six downloads and writes the site. The [Mac disk image build](Tools/MacDisk/README.md) verifies the mounted DMG separately. Use a new output path each time. Open **index.html** directly or run `python3 -m http.server 8000 --bind 127.0.0.1 --directory dist/web` from the root.

## Publish

Before distributing a build, review the [third-party notices](THIRD_PARTY.md) and the redistribution rights for the assets. The repository contains code, data, tools and the site. The application downloads are release assets.

If your static host accepts the file sizes, deploy the site folder including **descargas/**. With GitHub Pages you can instead upload the four ZIPs, DMG, IPA and SHA256SUMS.txt to GitHub Releases and set **release** to the public download prefix for that release. You can then publish the site folder without **descargas/**.

| Setting | Build variable | Purpose |
| --- | --- | --- |
| coffee | NEKO_CAFE | Donation page URL |
| repository | NEKO_REPO | Public repository URL |
| website | NEKO_SITE | Canonical URL used for sharing |
| release | NEKO_RELEASE | Base URL for downloadable release assets |
| measurementId | NEKO_GA_ID | Public GA4 web stream ID. Set to an empty string to disable. |
| googleVerification | NEKO_GOOGLE_VERIFICATION | Optional public site verification token |

The script writes local files. It leaves accounts, GitHub Pages settings and payment processing untouched.

## Publish to Neko's domain

The public site uses Workers Static Assets for the site and GitHub Releases for downloads. The deployment directory holds the website, licenses, public configuration and update feeds. Build and test the app separately.

Start at the repository root with the five release artifacts listed above in `artifacts/` and a new output path at `dist/web`.

```sh
NEKO_REPO=https://github.com/akadoshin/neko \
NEKO_SITE=https://neko.akadoshingames.co/ \
NEKO_RELEASE='https://github.com/akadoshin/neko/releases/download/v{version}' \
node Tools/site.mjs artifacts dist/web
```

For a new official release, follow [Updates.md](Updates.md) to generate three files under the built site’s `updates/` directory. Keep the signed Sparkle appcast (`appcast.xml`), iPhone notice (`iphone.json`) and AltStore Classic source (`altstore.json`) together. For a website-only rebuild, `Deploy/prepare.mjs` retrieves missing feeds from the exact GitHub release and validates all three against the release metadata and downloads. Keep signing keys outside the site.

```sh
npm ci --prefix Deploy
node Deploy/prepare.mjs dist/web
npm run check --prefix Deploy
npm run dev --prefix Deploy
```

Check the site at `http://127.0.0.1:8741`. Upload the contents of `dist/web/descargas` and all three feeds to the corresponding GitHub release and verify the download checksums. The domain owner can run `npm run deploy --prefix Deploy` after checking the account and route in `Deploy/wrangler.jsonc`. In a fork, replace the domain, repository, creator and funding file with your own first.

If `NEKO_CAFE` is empty on the official site, the Worker checks the creator’s public GitHub Sponsors page without forwarding browser headers. The public page must identify the owner and contain their sponsorship form. The Worker prefers the one-time tab when offered. Results are cached by creator for five minutes when available or one minute otherwise. If GitHub changes its markup, the contribution button stays hidden until the check is updated. Never substitute another account to make this check pass.
