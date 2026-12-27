# Package the iPhone downloads

From a clean Git checkout on macOS with Node.js 22, Xcode and both the iOS device and Simulator SDKs installed, run

```sh
node Tools/package-phone.mjs artifacts
```

The directory defaults to `artifacts/`. Choose a fresh directory for each release. The matching Mac DMG and ZIP can stay alongside the phone downloads. The command refuses to overwrite an existing phone download.

- **Neko-iPhone.zip** includes the Xcode project, shared source files, resources, widget, UI tests and build instructions. The script extracts this archive and builds the Release configuration with `build-for-testing`.
- **`Neko-<version>-iPhone.ipa`** contains `Payload/Neko.app` with the widget, compiled for physical arm64 devices. The script applies local ad hoc signatures and verifies the extracted package, both bundle identifiers, platform, architecture, version and build number. It rejects embedded provisioning profiles. Each user must sign the package for their device.
- **Neko-Simulador-arm64.zip** contains only `Neko.app` and its embedded resources and widget. The script extracts it, verifies its local signature and checks both targets for the matching version, build number and arm64 Simulator platform.

The command compiles the tests without starting a simulator. Run them separately with **⌘U** in Xcode. For a physical device, use the [AltStore Classic guide](https://neko.akadoshingames.co/en/#iphone) or [sign the project in Xcode](../iPhone/README.md#build-and-install). A free Apple Account requires a signing refresh every seven days. Keep personal provisioning profiles and credentials out of the published archives.

Use all three files with the matching Mac DMG and ZIP in the [site build](../Web-guide.md). The [release workflow](../Updates.md) generates the AltStore Classic source from the device IPA, app permissions and version metadata. Publish the same IPA used to calculate the source’s size and digest.
