#!/bin/zsh
set -eu
cd "${0:A:h}/../.."
tmp=$(mktemp -d "${TMPDIR:-/tmp}/neko-dialog.XXXXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
flags=(-parse-as-library -swift-version 5 -target arm64-apple-macos14.0 -warnings-as-errors -D OPINION_TESTS)
xcrun swiftc "${flags[@]}" Tests/Panel/Panel.swift Sources/{CloudPanel,Editorial,SecondOpinion}.swift -o "$tmp/panel"
{ cat Sources/CloudPanel.swift; echo; cat Tests/Panel/Files.swift; } > "$tmp/FilesAndPanel.swift"
xcrun swiftc "${flags[@]}" "$tmp/FilesAndPanel.swift" Sources/{Editorial,SecondOpinion}.swift -o "$tmp/files"
cd "$tmp"
mkdir -p sandbox/tmp
for check in panel files; do
  env -i PATH=/bin:/usr/bin HOME="$tmp/sandbox" CFFIXED_USER_HOME="$tmp/sandbox" TMPDIR="$tmp/sandbox/tmp" "./$check"
done
