# Package the iPhone downloads

From a clean Git checkout on macOS with Node.js 22, Xcode and the iOS Simulator SDK installed, run

```sh
node Tools/package-phone.mjs artifacts
```

The directory defaults to `artifacts/`. Choose a fresh directory for each release. An existing Mac ZIP can stay alongside the phone downloads. The command refuses to overwrite either phone ZIP.

- **Neko-iPhone.zip** includes the Xcode project, shared source files, resources, widget, UI tests and build instructions. The script extracts this archive and builds the Release configuration with `build-for-testing`.
- **Neko-Simulador-arm64.zip** contains only `Neko.app` and its embedded resources and widget. The script extracts it, verifies its local signature and checks both targets for the matching version, build number and arm64 Simulator platform.

The command compiles the tests without starting a simulator. Run them separately with **⌘U** in Xcode. For a physical device, follow the [signing instructions](../iPhone/README.md#build-and-install). To package the website, use these two files with the corresponding Mac ZIP in the [site build](../Web-guide.md).
