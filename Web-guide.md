# Neko website

**Web/** contains the bilingual templates, styles, scripts and original assets. The portable build runs from static files or a subdirectory. Production uses a build step to render each language at a separate address. No client framework or rendering service is required.

| Page | Spanish | English |
| --- | --- | --- |
| Home | [Home](https://neko.akadoshingames.co/) | [Home](https://neko.akadoshingames.co/en/) |
| Project, privacy and licenses | [Project](https://neko.akadoshingames.co/proyecto) | [Project](https://neko.akadoshingames.co/en/project) |

Public URLs determine the language. Old **?lang=en** and **?lang=es** links still work. The offline archive honors the query, saved preference and browser language in that order. Switching languages preserves gallery and guide state. To link a specific screen use **/en/?view=profiles&device=iphone#galeria** or set **device=mac**. Use **#descargas** for both platforms and **#iphone** to open the iPhone installation instructions directly.

## Search and sharing

The public build creates localized HTML, reciprocal hreflang links, canonical URLs, social previews, structured data and an XML sitemap. It serves a bilingual 404 for unknown URLs. Keep the domain verification record active and submit **/sitemap.xml** to the matching URL-prefix property in Google Search Console. For a new domain, verify ownership independently. An optional meta token is supported for sites without DNS verification. Check the four URLs with JavaScript disabled before publishing. Do not supply a rating for the client based on ratings of shows.

## Optional website analytics

The production build selects the Neko stream only for its exact HTTPS origin. Forks need their own GA4 property and public measurement ID. Disable enhanced measurement on the web stream. Consent and event configuration must run before tag initialization to prevent automatic page views with query strings. The stream receives a fixed page path without query, fragment or referring address. Do not place credentials or Measurement Protocol secrets in the site.

Visitors can accept, decline or change the choice in Analytics. The choice expires after 180 days. Host-only analytics cookies expire after at most 90 days. Withdrawal clears the site's analytics cookies. Global Privacy Control and Do Not Track disable collection. The desktop and iPhone applications are outside this integration.

| Event | Meaning |
| --- | --- |
| page_view | First consented view of the document |
| download_click | Click on a file link, with download_type mac, phone, sim or source. This is not a completed install. |
| gallery_open | First interaction with the gallery or tour |
| install_guide_open, install_video_play | Guide link and tutorial playback |
| repository_click, support_click | Interest in source code or supporting the project |

Run the following checks with Playwright configured as for the installation guide. The consent suite intercepts the tag instead of recording test traffic. After a release, check the actual collection request and Realtime report in a fresh browser session. A clean session should make no requests to Google before opt-in.

```sh
node --test Deploy/tests/seo.test.mjs
node Tests/Web/Metrics.cjs
```

## Product screenshots

Keep matching captures in **Web/assets/screens/** under the release number and locale. Each feature has a Mac file and an iPhone file prefixed with **ios-**. Use the actual interface, test profiles and sample content. Check the text, controls and image boundaries at both phone and desktop sizes. When refreshing the gallery, update the image path in **Web/neko.js**, the fallback in **Web/index.html** and the credits in **Web/proyecto.html**. Test the tour, language switching and full-size images with the same Playwright setup as the Mac guide.

```sh
node Tests/Web/Gallery.cjs http://127.0.0.1:8741/
```

## Mac installation guide

All Mac download links keep their normal browser behavior and open a guide in the same page. Link directly to **#instalar-mac** for verification or **#aviso-mac** for the unverified application alert. With a matching file selected, the guide reports a byte-for-byte match with the published archive. A different file or a read error blocks the installation steps. An alert about malware or damage has its own stop screen.

The [silent video](https://neko.akadoshingames.co/en/#video-mac) uses illustrated examples with on-screen instructions. Select **Watch video** on a step to start there, or **Steps** to return at the current chapter. Both translations use [one timeline](Web/assets/mac-steps.js). [Regenerate the media](Tools/MacTour/README.md) when changing the timeline, artwork or filename pattern. The illustrations abbreviate the version number. Serve MP4 files with byte ranges so Safari can load and seek. The site Worker handles ranges for the two movies when the static host returns the entire file.

The **Drag Neko** step explains the one-time replacement for Macs running 10.9.3 or earlier. Keep the first-launch warning until Apple notarizes the build. Sparkle checks the signature of subsequent updates independently of that warning.

The site builder derives the expected size and SHA-256 digest from the Mac ZIP and embeds them in config.js. Serve the generated site over HTTPS or localhost to enable Web Crypto. The browser reads the selected file locally. On browsers without Web Crypto the published checksums remain available. The digest checks release consistency only. It cannot establish publisher identity, detect malware or grant permission to open the app.

For a notarized release, run [the Mac distribution workflow](MAC.md#distribute-a-notarized-mac-zip) and update the local-signature warnings in the guide before publishing. Check both languages using `playwright-core` with its Chromium and WebKit browsers installed. Put the actual release ZIP and SHA256SUMS.txt in the same directory.

```sh
node Tests/Web/MacGuide.cjs http://127.0.0.1:8741/ dist/web/descargas/Neko-*-Mac.zip
```

## Configure the coffee link

In the distributed site's **config.js**, set **coffee** to your own donation page, such as the public URL of a verified Ko-fi or Buy Me a Coffee profile. The header and support buttons open the same external page. Only HTTPS URLs without credentials are accepted. Keep API keys out of this file.

An empty value tells visitors that payments are unavailable and offers other ways to help. To preserve the setting across releases, edit **Web/config.js** in the source tree or set **NEKO_CAFE** in the environment.

## Build a release

Preparing all ZIP files requires Git, Node 22 or later and unzip. If you downloaded a source archive without history, initialize a repository in the project folder, review the files and commit the changes before building the site.

Place `Neko-<version>-Mac.zip`, `Neko-iPhone.zip` and `Neko-Simulador-arm64.zip` in an `artifacts/` working directory. The builder uses `CFBundleShortVersionString` from [Info.plist](Info.plist) for the Mac filename, both languages’ version labels and the optional `{version}` token in the download prefix. A mismatched numeric GitHub release tag stops the build. The unbuilt templates use generic labels and filenames. Run these commands from the repository root.

```sh
node Tools/site.mjs artifacts dist/web
cd dist/web/descargas
shasum -a 256 -c SHA256SUMS.txt
```

The script verifies the ZIP files, exports a source archive from the latest Git commit, calculates SHA-256 checksums and writes the site. Use a new output path each time. Open **index.html** directly or run `python3 -m http.server 8000 --bind 127.0.0.1 --directory dist/web` from the root.

## Publish

Before distributing a build, review the [third-party notices](THIRD_PARTY.md) and the redistribution rights for the assets. The repository contains code, data, tools and the site. The app ZIP files are release assets.

If your static host accepts the ZIP sizes, deploy the site folder including **descargas/**. With GitHub Pages you can instead upload the four ZIPs and SHA256SUMS.txt to GitHub Releases and set **release** to the public download prefix for that release. You can then publish the site folder without **descargas/**.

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

The public site uses Workers Static Assets for the site and GitHub Releases for ZIP files. The deployment directory holds only the website, licenses and public configuration. Build and test the app separately.

Start at the repository root with three release archives in `artifacts/` and a new output path at `dist/web`.

```sh
NEKO_REPO=https://github.com/akadoshin/neko \
NEKO_SITE=https://neko.akadoshingames.co/ \
NEKO_RELEASE='https://github.com/akadoshin/neko/releases/download/v{version}' \
node Tools/site.mjs artifacts dist/web
```

For a new official release, generate the signed Mac feed and the iPhone notice in `dist/web/updates/` as described in [Updates.md](Updates.md). When rebuilding a published release without that directory, `Deploy/prepare.mjs` retrieves both feeds from that exact GitHub release and verifies them. Keep signing keys outside the site.

```sh
npm ci --prefix Deploy
node Deploy/prepare.mjs dist/web
npm run check --prefix Deploy
npm run dev --prefix Deploy
```

Check the site at `http://127.0.0.1:8741`. Upload the contents of `dist/web/descargas` and the signed feeds to the corresponding GitHub release and verify the ZIP checksums. The domain owner can run `npm run deploy --prefix Deploy` after checking the account and route in `Deploy/wrangler.jsonc`. In a fork, replace the domain, repository, creator and funding file with your own first.

If `NEKO_CAFE` is empty on the official site, the Worker checks the configured creator's public GitHub Sponsors page. A redirect to the profile or a failed request keeps the option to contribute on GitHub. The response stays cached for ten minutes. The external platform handles payments. The account holder must activate payouts.
