# Neko for Mac disk image

Use the exact signed, update-enabled `Neko.app` from the release ZIP. The DMG is the drag-to-Applications download. Keep the signed ZIP and its matching appcast for Sparkle. These scripts need no publisher account, signing identity, Keychain access or Finder automation. They leave the original app, Mac security settings and installed copy alone. A local signature can still trigger a macOS warning on first launch.

## Build and check

Run from the repository root on a Mac with Xcode and its command-line tools. This example unpacks a ZIP in a private directory and keeps the completed image beside the extracted app. Change the ZIP path for a different release.

```sh
set -e
version=$(plutil -extract CFBundleShortVersionString raw Info.plist)
zip="$PWD/dist/releases/v$version/assets/Neko-$version-Mac.zip"
stage=$(mktemp -d)
ditto -xk "$zip" "$stage"
image="$stage/Neko-$version-Mac.dmg"
Tools/MacDisk/build.sh "$stage/Neko.app" "$image"
shasum -a 256 "$image"
```

The output must be an unused absolute path in an existing directory. The build checks the source signature, prepares a private writable HFS+ volume, copies the app with `ditto`, adds the Applications symlink and sets a custom volume icon. AppKit draws the logo and original night skyline at 1× and 2×. The two representations share a TIFF file. Finder gets its own background alias, icon positions, window dimensions and icon view settings.

After converting the volume to compressed, read-only UDZO, the build runs the same test available separately below. It checks the disk image checksum, mounts it read-only, validates the app, helper and Sparkle signatures, and compares the original file bytes, executable bits and links. It also checks the Applications destination, Finder view, alias file IDs, icon positions and both image resolutions. It detaches the private mount before publishing the verified file. Keep that exact file and its digest together. A new build can change the disk image digest because volume IDs and creation dates vary.

```sh
Tools/MacDisk/test.sh "$stage/Neko.app" "$image"
```

For a visual check, double-click the DMG in Finder. Expect Neko at left and Applications at right, with the arrow between them. Eject the volume when finished. To preview just the art, run `xcrun swift Tools/MacDisk/Background.swift Resources/lockup.svg "$stage"`.

## Build dependencies

Each command uses a temporary Python virtual environment with hash-pinned wheels for [ds-store](https://pypi.org/project/ds-store/) and [mac-alias](https://pypi.org/project/mac-alias/). Both are build tools only. For offline runs, cache the two wheels once while online and point pip at that directory.

```sh
mkdir -p "$PWD/dist/disk-wheels"
/usr/bin/python3 -m pip download --only-binary :all: --require-hashes \
  -r Tools/MacDisk/requirements.txt -d "$PWD/dist/disk-wheels"
export PIP_NO_INDEX=1 PIP_FIND_LINKS="$PWD/dist/disk-wheels"
```
