# Neko website

**Web/** contains the HTML, stylesheets, JavaScript and local assets. The production site needs no package manager. Serve it as static files, including under a subdirectory.

The language switcher updates the home page, gallery and project page. Use **?lang=en** or **?lang=es** for a direct link. An explicit language in the URL takes precedence over the saved browser preference, then the browser language. The gallery changes the screenshot along with the caption. Use **?lang=en&view=profiles&device=iphone#galeria** to open a specific view. The other device value is **mac**.

## Product screenshots

Keep matching captures in **Web/assets/screens/** under the release number and locale. Each feature has a Mac file and an iPhone file prefixed with **ios-**. Use the actual interface, test profiles and sample content. Check the text, controls and image boundaries at both phone and desktop sizes. When refreshing the gallery, update the image path in **Web/neko.js**, the fallback in **Web/index.html** and the credits in **Web/proyecto.html**. Test the tour, language switching and full-size images with the same Playwright setup as the Mac guide.

```sh
node Tests/Web/Gallery.cjs http://127.0.0.1:8741/
```

## Mac installation guide

All Mac download links keep their normal browser behavior and open a guide in the same page. Link directly to **#instalar-mac** for verification or **#aviso-mac** for the unverified application alert. With a matching file selected, the guide reports a byte-for-byte match with the published archive. A different file or a read error blocks the installation steps. An alert about malware or damage has its own stop screen.

The [silent video](https://neko.akadoshingames.co/?lang=en#video-mac) uses illustrated examples with on-screen instructions. Select **Watch video** on a step to start there, or **Steps** to return at the current chapter. Both translations use [one timeline](Web/assets/mac-steps.js). [Regenerate the media](Tools/MacTour/README.md) when changing the instructions, ZIP name or timing. Serve MP4 files with byte ranges so Safari can load and seek. The site Worker handles ranges for the two movies when the static host returns the entire file.

The site builder derives the expected size and SHA-256 digest from the Mac ZIP and embeds them in config.js. Serve the generated site over HTTPS or localhost to enable Web Crypto. The browser reads the selected file locally. On browsers without Web Crypto the published checksums remain available. The digest checks release consistency only. It cannot establish publisher identity, detect malware or grant permission to open the app.

For a notarized release, run [the Mac distribution workflow](MAC.md#distribute-a-notarized-mac-zip) and update the local-signature warnings in the guide before publishing. Check both languages using `playwright-core` with its Chromium and WebKit browsers installed. Put the actual release ZIP and SHA256SUMS.txt in the same directory.

```sh
node Tests/Web/MacGuide.cjs http://127.0.0.1:8741/ dist/web/descargas/Neko-10.9.3-Mac.zip
```

## Configure the coffee link

In the distributed site's **config.js**, set **coffee** to your own donation page, such as the public URL of a verified Ko-fi or Buy Me a Coffee profile. The header and support buttons open the same external page. Only HTTPS URLs without credentials are accepted. Keep API keys out of this file.

An empty value tells visitors that payments are unavailable and offers other ways to help. To preserve the setting across releases, edit **Web/config.js** in the source tree or set **NEKO_CAFE** in the environment.

## Build a release

Preparing all ZIP files requires Git, Node 22 or later and unzip. If you downloaded a source archive without history, initialize a repository in the project folder, review the files and commit the changes before building the site.

Place **Neko-10.9.3-Mac.zip**, **Neko-iPhone.zip** and **Neko-Simulador-arm64.zip** in an `artifacts/` working directory. Run these commands from the repository root.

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

The script writes local files. It leaves accounts, GitHub Pages settings and payment processing untouched.

## Publish to Neko's domain

The public site uses Workers Static Assets for the site and GitHub Releases for ZIP files. The deployment directory holds only the website, licenses and public configuration. Build and test the app separately.

Start at the repository root with three release archives in `artifacts/` and a new output path at `dist/web`.

```sh
NEKO_REPO=https://github.com/akadoshin/neko \
NEKO_SITE=https://neko.akadoshingames.co/ \
NEKO_RELEASE=https://github.com/akadoshin/neko/releases/download/v10.9.3 \
node Tools/site.mjs artifacts dist/web
node Deploy/prepare.mjs dist/web
npm ci --prefix Deploy
npm run check --prefix Deploy
npm run dev --prefix Deploy
```

Check the site at `http://127.0.0.1:8741`. Upload the contents of `dist/web/descargas` to the corresponding GitHub release and verify the ZIP checksums. The domain owner can run `npm run deploy --prefix Deploy` after checking the account and route in `Deploy/wrangler.jsonc`. In a fork, replace the domain, repository, creator and funding file with your own first.

If `NEKO_CAFE` is empty on the official site, the Worker checks the configured creator's public GitHub Sponsors page. A redirect to the profile or a failed request keeps the option to contribute on GitHub. The response stays cached for ten minutes. The external platform handles payments. The account holder must activate payouts.
