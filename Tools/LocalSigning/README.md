# Local Mac release identity

This is a maintainer tool for the locally signed distribution of Neko on Apple silicon. The release certificate gives macOS a stable identity across builds. The corresponding requirement includes the bundle identifier and the signing certificate. The first change from an ad hoc release can still require Keychain approval. This signature neither provides Apple notarization nor replaces Sparkle's independent update signatures.

## Release workstation

- Set up the original identity once with `Tools/LocalSigning/setup.sh`. This creates a separate random private key and a self-signed certificate with a ten-year lifetime. It refuses to replace an existing item or public certificate. There is no setup step for people installing Neko.
- The private credential lives in a non-syncing macOS Keychain item named **Neko local release signing**. It is never passed as a command-line argument or written to a plain file. The Swift helper sends it to the verified signer through a private pipe. A changed helper or toolchain may prompt the release operator for access.
- Commit only the public `Neko.crt` file alongside the source. If the public file is missing but the original Keychain item remains, restore it with `Tools/LocalSigning/setup.sh --restore-public`. Losing the private credential requires an explicit identity transition. Never rotate it automatically or substitute an ad hoc signature for a failed release.
- Run `Tools/LocalSigning/sign.sh /path/to/Neko.app` on the completed bundle. It signs the service, the Keychain XPC service if present, then the outer app. Sparkle keeps its original signature. The regular development build does not need the release credential.
- Run `Tools/LocalSigning/verify.sh /path/to/Neko.app` to verify signatures, designated requirements and exact public certificate bytes. Verification does not read the signing credential or contact a server.

The command-line helper and Keychain service use the hardened runtime. The local main app lacks an Apple Team ID, so enabling the hardened runtime on the host would prevent the bundled Sparkle framework from loading under library validation. This signing path does not add a library-validation exception. Developer ID releases use their own signing procedure.

The signing tool is [apple-codesign 0.29.0](https://github.com/indygreg/apple-platform-rs/releases/tag/apple-codesign/0.29.0). Its arm64 archive is cached in `dist/local-signing`. The archive and executable have separate SHA-256 pins. Updating the tool requires reviewing both digests and running the identity tests before signing a release. The certificate fingerprint in a macOS designated requirement uses Apple's SHA-1 syntax. Verification additionally compares the entire DER certificate.

## Keychain reader

The local release compiles the certificate fingerprint into the host and its small XPC service. Each endpoint requires the other endpoint's exact identifier and signing leaf. The service joins the calling app's security session, serializes file-Keychain access and disables user interaction for automatic reads, writes and rollback. Only the account namespace, canonical UUIDs and 32-byte keys are accepted. The app never falls back to an unverified reader. The XPC service and NekoService use hardened runtime. The main app loads the separately signed Sparkle framework and cannot use the same library validation policy with this local certificate.

The release tool verifies the extracted app, every Neko leaf certificate, the designated requirements and the reader's full code directory hash. Keep the helper version independent of the app version. If a compiler or source change alters the hash, stop and inspect the change. Rebuild twice, test an upgrade and a denied legacy item, then review the new `CandidateCDHashFull sha256` from `codesign -dvvv` before updating `Tools/KeychainService/CodeDirectory.sha256`. Never regenerate the pin during packaging. A changed reader can require fresh user approval.

## Test

Run `Tests/KeychainService/run.sh` in a logged-in session with an unlocked Keychain. It creates and removes disposable items with fresh random identifiers, checks access across two separately compiled apps, checks a legacy permission failure with interaction disabled, and rejects unexpected callers and services. `Tests/VaultAccess/run.sh` exercises cancellation, expiry, mismatched profiles, guest keys and stale operations with an in-memory implementation. `Tests/Library/run.sh` checks the account controls in WebKit.

Run `Tests/LocalSigning/run.sh` on an Apple silicon Mac with the Xcode command-line tools. The test uses temporary bundles and ephemeral credentials in memory. It exercises cross-build recognition and rejects another signer with the same certificate name, an ad hoc replacement, a mismatched certificate file and a modified signing tool. It does not create Keychain entries or change system trust.
