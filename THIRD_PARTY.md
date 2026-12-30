# Third-party data, models and assets

The license for original code applies only to project code for which the contributors can grant those rights. Keep third-party notices and terms separate. The Neko name and symbols identify this project. Other services' trademarks belong to their respective owners.

## App typography

The Mac and iPhone apps bundle [Barlow Condensed](Web/assets/Barlow-LICENSE.txt) under the SIL Open Font License 1.1. The font and its license are included with each app for offline use.

## Indexes

- [NekoIndex.LICENSE](Resources/NekoIndex.LICENSE) includes credits, the Open Database License 1.0 and the Database Contents License 1.0 for the datasets it describes. Data from anime-offline-database and Anime Dataset 2023 was transformed into lookup tables, vocabulary and tags. Tools documents the transformations and inputs.
- [NekoMulti.LICENSE](Resources/NekoMulti.LICENSE) separately identifies the reduced Model2Vec weights and tokenizer under MIT, the Spanish subword selection under CC BY-SA 4.0 and the document vectors with ODbL and DbCL attribution. Keep both license files when redistributing the corresponding resources.
- The [Explore selection](Tools/ExploreIndex.md), initial title cards, [terms](Tools/plot_words.py) and [Spanish projections](Tools/PlotVectors.md) also use JKAnime directory data. Catalog references and external service terms have a separate origin from the code. Before redistribution or self-hosting, check the rights for each source, replace sources where necessary and retain their notices. The generators accept local inputs.

## Services and visual identity

- Catalog titles, IDs, links, cover art, images and videos belong to their respective owners. Video providers do not necessarily endorse this client. Each service's terms and availability can change.
- The optional TMDB integration displays its attribution badge in the regional availability view. This product uses the TMDB API but is not endorsed or certified by TMDB.
- The optional invitation service uses [@block65/webcrypto-web-push](https://github.com/block65/webcrypto-web-push) and [uint8array-extras](https://github.com/sindresorhus/uint8array-extras), both MIT licensed. Versions and checksums are in [the Worker lockfile](Deploy/package-lock.json).
- The optional Watch Together relay lists the MIT-licensed ws dependency in [its lockfile](Relay/package-lock.json). Its source is obtained separately.
- The apps use Apple system libraries and tools. This source tree excludes Apple SDKs.

Keep binary indexes and weights intact during packaging to preserve their checksums. Avoid normalization or substitution with download pointers.

## Promotional site

[Lilita One](Web/assets/Lilita-LICENSE.txt), [Barlow Condensed](Web/assets/Barlow-LICENSE.txt) and [Inter](Web/assets/Inter-LICENSE.txt) are distributed under the SIL Open Font License 1.1. Neko screenshots show titles, cover art and stills belonging to their respective owners. The header is an original illustration generated for the project. Neko's logo identifies the app. Apple and GitHub trademarks identify the supported platforms. Third-party catalogs and content remain outside the code's MIT license.

## Materials in the interface

`Resources/explore-index.js`, `Resources/data.js`, `Resources/plot-words.js` and `Resources/NekoPlots.bin` use directory references from [JKAnime](https://jkanime.net/) alongside the inputs described in the tools. The image embedded in `Resources/roof.css` and screenshots in `Web/assets/` present the application. The covers and stills shown belong to their owners and fall outside the code's MIT license.

## Mac updates

Distribution builds embed [Sparkle 2.11.1](https://github.com/sparkle-project/Sparkle/releases/tag/2.11.1) from its official distribution. The build copies the full upstream license and dependency notices to `Neko.app/Contents/Resources/Sparkle.LICENSE`. Retain those notices in redistributions.

## Mac installer build tools

The [disk image scripts](Tools/MacDisk/README.md) use [ds-store 1.3.1](https://pypi.org/project/ds-store/1.3.1/) and [mac-alias 2.2.2](https://pypi.org/project/mac-alias/2.2.2/), both © 2014 Alastair Houghton under the MIT License. These Python packages run in a temporary build environment and stay outside the distributed application and installer. Retain their upstream licenses if redistributing the tools themselves.
