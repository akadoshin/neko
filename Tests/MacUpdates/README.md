# Sparkle install-on-quit integration test

Use a logged-in macOS 14 or later desktop session on Apple silicon with Xcode command line tools and Node.js 22. Prepare the pinned SDK with `Tools/sparkle.sh` or set `NEKO_SPARKLE_SDK` to an unpacked Sparkle 2.11.1 directory. The harness uses `Tools/LocalSigning/tool.sh` to extract a verified copy of rcodesign from the cached archive. The first run needs network access if the archive is missing. No release signing setup is needed.

```sh
node Tests/MacUpdates/run.mjs
node Tests/MacUpdates/run.mjs --tamper
```

Each command runs three independent upgrades of a disposable app.

| Build 1 | Build 2 | Purpose |
| --- | --- | --- |
| Ad hoc | Ad hoc | Original update path |
| Ad hoc | Local certificate | First upgrade to the stable signing identity |
| Local certificate | Same local certificate | Subsequent upgrades with the same designated requirement |

Each pair gets a random test bundle ID, a fresh Ed25519 feed key, its own temporary home and a loopback server. The test generates a disposable self-signed code-signing identity in memory. It sends private keys to the signing tools through standard input. It never runs Neko, reads release credentials or changes trust settings.

The first command starts a background check and waits for Sparkle to schedule installation on normal quit. Allow up to 90 seconds per pair for the installer. The harness checks the executable bytes, bundle ID, build number and strict code signature. For locally signed builds it also verifies the exact leaf certificate and the identifier-bound designated requirement. A second launch must report the latest version without downloading the archive again.

The second command changes one byte of each signed ZIP in transit. It requires a Sparkle signature or validation error and checks that the installed executable, build number, bundle ID and original signature remain intact.

The harness removes the temporary bundles and feeds after each run. Sparkle's installer may use the system cache under a temporary bundle ID. These checks cover Sparkle's update path. Neko's menus, scheduled interval, public hosting, Keychain access and Gatekeeper assessment require separate checks.
