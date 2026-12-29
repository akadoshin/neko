# Neko updates

## What reaches a device

A commit or a push leaves installations untouched. Publish a numbered release after review. The website and the three update feeds move together after GitHub serves the matching files. Desktop and phone builds contain their own interface, so changing a website asset does not change installed code.

- **Mac 10.9.3 and earlier** lack an updater. Quit Neko, download the new DMG or ZIP, verify it with the [illustrated guide](https://neko.akadoshingames.co/en/#instalar-mac), and replace the copy in Applications once. Keep the same bundle ID, profile data and Keychain items. Do not clear the library. Apple's first-open verification remains separate from update signing.
- **Mac release builds from 10.10.0** use [Sparkle](https://sparkle-project.org/documentation/). With automatic checks enabled, Sparkle checks about once an hour while Neko is running as of 10.22.0. Previous releases check every six hours. If an update has been ready for two hours and the app is still open, Sparkle can offer to install it. Eligible updates download in the background and normally install on quit. macOS may require authorization. Scheduled prompts wait during playback, casting or an active Watch Together session. **Neko → Check for Updates…** runs a manual check. **Neko → Automatic Updates** offers independent switches for checks and background installation. Update timing depends on the device, connection, available space and user settings.
- **Mac development builds** from `./build.command` and test builds do not load Sparkle. They never replace local changes with public binaries.
- **iPhone** checks on foreground when eligible, reusing successful results for one hour as of 10.22.0. It shows an optional notice outside playback and supports manual checks, reminders and skipping a version. The current personal signing channel links to installation instructions. Keep the same signing team and app identifier on subsequent installs. A notice cannot renew a provisioning profile or install an IPA. [App Store](https://support.apple.com/en-us/102629) and [TestFlight](https://developer.apple.com/testflight/) handle their own updates once distribution through Apple is available.
- The three HTTPS feeds carry release metadata only. Neko does not append a profile, viewing history or account ID. Sparkle system profiling is off. Normal network requests expose connection metadata to the host and download provider.

## Publish from a Mac

Use the official checkout, macOS 14 or later, Xcode, Node 22.19 or later, Git, GitHub CLI with permission to read repository rules and Actions, create version tags and manage releases, and the domain owner's Wrangler account. Run `npm ci --prefix Deploy` once. The private update key must exist in the signing Mac's login Keychain under the Sparkle account `co.akadoshingames.neko.updates`. Never put it in a repository, logs, or a web deployment.

1. Branch from the current `main` and choose the next three-part public version. For example, after 10.20.0 run `node Tools/release.mjs bump 10.20.1` on a release branch. This advances both platform build numbers and updates the shared version. Add a new section at the top of [Release-notes.md](Release-notes.md), starting with the corresponding heading and bullet points. Review, test and commit the changes.
2. Run `Tests/PhoneUpdates/run.sh`, `node --test Deploy/tests/updates.test.mjs Deploy/tests/seo.test.mjs`, `Tools/sparkle.sh`, `node Tests/MacUpdates/run.mjs` and `node Tests/MacUpdates/run.mjs --tamper`. The Mac tests cover three pairs of disposable app bundles, including migration to the local identity and a subsequent update. Run the [Keychain checks](Tools/LocalSigning/README.md#test) before shipping. Keep the checks for playback, account migration, phone UI and [the website](Web-guide.md) in the release review.
3. Merge the reviewed pull request, then run `git switch main` and `git pull --ff-only origin main`. Confirm the merged revision and wait for **Neko CI** to pass on the push to `main`. Prepare the release from that exact commit using one of the following commands. Developer ID distribution requires [notarization setup](MAC.md#distribute-a-notarized-mac-zip). The current public build uses a [persistent self-signed certificate](Tools/LocalSigning/README.md). Sparkle independently signs the update in either case.

```sh
NEKO_DEVELOPER_ID='<fingerprint>' NEKO_NOTARY_PROFILE='<profile>' node Tools/release.mjs prepare
```

```sh
NEKO_LOCAL_SIGNATURE=1 node Tools/release.mjs prepare
```

4. Approve the Keychain request from Sparkle's `generate_appcast` if needed. Preparation verifies the SDK checksum, builds and checks the Mac ZIP, signs the archive and appcast, creates a [read-only DMG](Tools/MacDisk/README.md) from that exact app, [packages iPhone](Tools/Package-phone.md), generates the site, runs tests and performs a Wrangler dry run. It writes to `dist/releases/v<version>/`. Inspect the ZIP files, update notes, both languages and the generated installation guide. A previously signed Mac ZIP plus its matching appcast.xml can be reused from the same source revision with `node Tools/release.mjs prepare <directory>`. Its signatures, version, bundle identifier and embedded settings must match.
5. Run `node Tools/release.mjs publish`. The publisher checks that GitHub requires pull requests and the **Neko CI** check on `main`, that the matching push run and job passed, and that [immutable releases](https://docs.github.com/en/code-security/concepts/supply-chain-security/immutable-releases) are enabled. It uploads the ten files to a draft, verifies all asset digests against the local receipt, checks the target and release notes, and rechecks the branch and its safeguards before publication. GitHub can create the version tag at publication. After confirming the immutable release, tag revision and public downloads, the publisher deploys the website and verifies its feeds. It never pushes commits, replaces uploaded assets or submits an iOS binary to Apple.

### Channels and verification

Run `node Tools/release.mjs verify` to recheck the latest version from a clean checkout without deploying. It compares the three public feeds to GitHub release digests, downloads the Mac DMG, ZIP and iPhone IPA, checks their hashes and validates both Sparkle signatures. Edge checks retry for about a minute during propagation.

- The signed [Mac appcast](https://neko.akadoshingames.co/updates/appcast.xml) contains a full update for the latest compatible build on Apple silicon. Devices can skip intermediate versions. Maintain backward-compatible migrations. Before increasing the minimum OS, retain the last compatible release in a separate feed or extend the validator to support multiple entries.
- The [phone notice](https://neko.akadoshingames.co/updates/iphone.json) is a small HTTPS JSON document. The app chooses fixed destinations. Only after distribution is active, build the appropriate channel with `NEKO_PHONE_CHANNEL=appstore` or `testflight` and set `NEKO_STORE_ID` or `NEKO_TESTFLIGHT_CODE` during preparation. Keep these unset for the current local release. Match the notice version to the approved build before enabling a new channel.
- The [AltStore Classic source](https://neko.akadoshingames.co/updates/altstore.json) declares adult content, local network usage, the app identifier, minimum OS, build, size, SHA-256 and version-specific IPA URL. The recipient supplies a personal signature. Signing refresh and version updates are separate operations.
- For web-only changes, [rebuild the website](Web-guide.md) using the existing release files. The preparer recovers the signed appcast, phone notice and AltStore source from that exact GitHub release. Do not modify signed XML, allow HTML transformations on the feed, or point downloads at a moving latest URL.

## Recovery and key custody

If preparation fails, move the staging folder aside and resolve the error before retrying. Keep the checkout and staging folder intact after a successful preparation.

- If the matching push check is still running, retry `publish` after it passes. If `main` changes, stop and review that change before preparing a new release.
- For an interrupted upload, inspect the unpublished draft and rerun `publish`. The publisher resumes a matching draft by adding missing files. A conflicting tag, duplicate draft, incomplete upload or mismatched asset stops publication for manual review.
- If publication succeeded but deployment failed, retry `publish` from the same revision while it is still the tip of `main`. Earlier public releases and their original receipts remain verifiable without a retroactive immutability marker. If the site has moved on, follow the web-only process above to preserve the newer site.

For a bad deployment, roll back the website and feeds together to the last verified Worker version. This cannot undo a completed install. Release a repair with higher build numbers and a higher public version.

Make an encrypted offline backup of the Sparkle signing key under the publisher's control using [Sparkle's key management guidance](https://sparkle-project.org/documentation/). Verify a restoration on a trusted Mac before replacing the signing machine. Losing the only copy can require another manual installation. New signing keys must be introduced through a carefully tested migration. Replacing a public key in source alone cannot update existing users. Never reuse this project's keys, repository or feed URLs for a fork.

## Check the release revision

Review the [CodeQL workflow](.github/workflows/codeql.yml) on the release pull request and the merged commit. The Swift job uses an Intel Mac to cross-compile the Apple silicon desktop app with Sparkle, its helper, the Keychain service, the signing tool, the iPhone app and the widget. Run `bash Tools/codeql-swift.sh` to reproduce the compilation locally without distribution credentials. Confirm that all four languages uploaded results for the intended revision before publishing. A job that timed out in the runner queue provides no coverage. If the Mac image changes, verify the selected Xcode and SDK versions in the build log before retrying.

After publishing, run `gh release verify v<version>` and `gh release verify-asset v<version> <file>` on the downloaded assets to check GitHub's attestation. The checksums in `SHA256SUMS.txt` cover the six packaged downloads. Sparkle verifies the Mac update independently.

## Monitor published releases

Run `node Tools/release-history.mjs` with an authenticated GitHub CLI to compare public releases with their tags. The [weekly check](.github/workflows/release-history.yml) also runs on demand from Actions. It uses read-only permissions.

GitHub [release immutability](https://docs.github.com/en/code-security/how-tos/secure-your-supply-chain/establish-provenance-and-integrity/prevent-release-changes) applies to future publications. The [historical baseline](Tools/release-history.json) covers the 29 older releases through v10.20.0. Each entry records a fingerprint of the release ID, tagged commit and sorted asset names, IDs, sizes and SHA-256 digests reported by GitHub. The monitor compares metadata. Use `node Tools/release.mjs verify` to check the live update feeds and signed Mac download.

Investigate a changed tag, missing release or altered digest against the original build receipt before distributing it. Preserve evidence, pause affected downloads and publish corrections under a new version. Never refresh the baseline to silence a failure. New public releases must have the immutable flag.
