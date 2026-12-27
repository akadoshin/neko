# Sparkle install-on-quit integration test

Run in a logged-in macOS 14 or later desktop session with Xcode command line tools and Node.js 22. Prepare the pinned SDK with `Tools/sparkle.sh` or set `NEKO_SPARKLE_SDK` to an unpacked Sparkle 2.11.1 directory.

```sh
node Tests/MacUpdates/run.mjs
node Tests/MacUpdates/run.mjs --tamper
```

Each run creates two ad hoc signed builds of a disposable app with a unique test bundle ID. A temporary Ed25519 signing key is passed to `generate_appcast --ed-key-file -` over standard input. The feed and archive are served only on loopback. The test does not start Neko or use its release key.

The first command requests an immediate background check, waits for Sparkle to schedule installation on quit, then quits normally. It allows up to 90 seconds for the installer to replace the app. It checks the executable bytes, code signature, bundle ID and build number, then launches the updated probe to confirm it is current and the archive is fetched only once.

The second command changes one byte of the signed ZIP in transit and checks for a Sparkle signature or validation error. It verifies that build 1 remains intact. The harness removes the temporary bundles and feed after either test. Sparkle's installer may use the system cache under the temporary bundle ID.

These checks cover Sparkle's update path. Neko's menus, scheduled interval, public hosting and Gatekeeper assessment require separate checks.
