"""Package an existing signed Neko release without launching it or Finder."""
from contextlib import contextmanager
import hashlib
import os
from pathlib import Path
import plistlib
import shutil
import stat
import subprocess
import sys
import tempfile
import unicodedata

from ds_store import DSStore
from mac_alias import Alias

TOOLS = Path(__file__).resolve().parent
BACKGROUND = ".background/Neko.tiff"
ICON = "Contents/Resources/Neko.icns"
POSITIONS = {"Neko.app": (173, 209), "Applications": (491, 209)}
WINDOW = {
    "WindowBounds": "{{196, 158}, {664, 390}}",
    "ContainerShowSidebar": False, "ShowSidebar": False, "ShowToolbar": False,
    "ShowStatusBar": False, "ShowPathbar": False, "ShowTabView": False,
    "PreviewPaneVisibility": False, "SidebarWidth": 0,
}
VIEW = {
    "viewOptionsVersion": 1, "backgroundType": 2,
    "backgroundColorRed": 0.09, "backgroundColorGreen": 0.10, "backgroundColorBlue": 0.17,
    "gridOffsetX": 0.0, "gridOffsetY": 0.0, "gridSpacing": 100.0,
    "scrollPositionX": 0.0, "scrollPositionY": 0.0,
    "arrangeBy": "none", "showIconPreview": False, "showItemInfo": False,
    "labelOnBottom": True, "textSize": 14.0, "iconSize": 112.0,
}


def require(ok, message):
    if not ok:
        raise SystemExit(f"Mac disk check failed. {message}")


def run(*args, cwd=None):
    result = subprocess.run(args, cwd=cwd, capture_output=True, stdin=subprocess.DEVNULL)
    if result.returncode:
        sys.stderr.buffer.write(result.stdout + result.stderr)
        raise SystemExit(f"{args[0]} failed with exit code {result.returncode}")
    return result.stdout


@contextmanager
def mounted(image, root, readonly):
    mode = "-readonly" if readonly else "-readwrite"
    run("hdiutil", "attach", "-nobrowse", "-noautoopen", mode, "-mountpoint", root, image)
    try:
        require(os.path.ismount(root), "No private mount point")
        require(bool(os.statvfs(root).f_flag & os.ST_RDONLY) == readonly, "Wrong mount mode")
        yield
    finally:
        if os.path.ismount(root):
            run("hdiutil", "detach", root)


def check_app(app):
    info = plistlib.loads((app / "Contents/Info.plist").read_bytes())
    require(info["CFBundleIdentifier"] == "local.neko.jkanime", "Unexpected bundle identifier")
    require(info.get("SUFeedURL", "").startswith("https://") and info.get("SUPublicEDKey")
            and info.get("SURequireSignedFeed"), "Expected an update-enabled release")
    sparkle = app / "Contents/Frameworks/Sparkle.framework"
    require((sparkle / "Sparkle").is_file() and (sparkle / "Versions/Current").is_symlink(),
            "Missing Sparkle framework or symbolic links")
    for item in [sparkle, app / "Contents/Helpers/NekoService", app]:
        run("codesign", "--verify", "--deep", "--strict", item)
    return info["CFBundleShortVersionString"]


def contents(app):
    """Hash regular files, preserve executable bits, and compare symlinks without following."""
    entries = {}
    for path in app.rglob("*"):
        name = unicodedata.normalize("NFC", str(path.relative_to(app)))
        mode = path.lstat().st_mode
        if stat.S_ISLNK(mode):
            entries[name] = ("link", os.readlink(path))
        elif stat.S_ISDIR(mode):
            entries[name] = ("directory",)
        else:
            require(stat.S_ISREG(mode), f"Unexpected file type in {name}")
            entries[name] = ("file", mode & 0o111, hashlib.sha256(path.read_bytes()).digest())
    return entries


def set_layout(root):
    # Generate the alias after copying so the file and parent IDs belong to the image.
    alias = Alias.for_file(str(root / BACKGROUND))
    alias.volume.posix_path = b"/Volumes/Neko"
    with DSStore.open(str(root / ".DS_Store"), "w+") as store:
        store["."]["vSrn"] = ("long", 1)
        store["."]["icvl"] = (b"type", "icnv")
        store["."]["bwsp"] = WINDOW
        store["."]["icvp"] = dict(VIEW, backgroundImageAlias=alias.to_bytes())
        for name, position in POSITIONS.items():
            store[name]["Iloc"] = position


def build(app, work, image):
    run("xcrun", "swift", TOOLS / "Background.swift", TOOLS.parents[1] / "Resources/lockup.svg", work)
    # Relative inputs keep the builder's local paths out of TIFF captions.
    run("tiffutil", "-cathidpicheck", "Neko.png", "Neko@2x.png", "-out", "Neko.tiff", cwd=work)
    size = sum(p.lstat().st_size for p in app.rglob("*")) // (1024*1024) + 80
    raw, root = work / "writable.dmg", work / "Neko"
    run("hdiutil", "create", "-size", f"{size}m", "-fs", "HFS+", "-volname", "Neko", raw)
    with mounted(raw, root, False):
        run("ditto", app, root / "Neko.app")
        (root / "Applications").symlink_to("/Applications")
        (root / ".background").mkdir()
        shutil.copyfile(work / "Neko.tiff", root / BACKGROUND)
        shutil.copyfile(app / ICON, root / ".VolumeIcon.icns")
        run("SetFile", "-a", "C", root)
        set_layout(root)
    run("hdiutil", "convert", raw, "-format", "UDZO", "-o", image)


def verify(app, work, image):
    metadata = plistlib.loads(run("hdiutil", "imageinfo", "-plist", image))
    require(metadata["Format"] == "UDZO", "Expected UDZO compression")
    run("hdiutil", "verify", image)
    root = work / "Neko"
    with mounted(image, root, True):
        visible = {p.name for p in root.iterdir() if not p.name.startswith(".")}
        require(visible == set(POSITIONS), "Expected only Neko.app and Applications")
        require(os.readlink(root / "Applications") == "/Applications", "Wrong Applications link")
        copy = root / "Neko.app"
        require(copy.is_dir() and not copy.is_symlink(), "No standalone copy of Neko")
        check_app(copy)
        require(contents(app) == contents(copy), "App files, executable bits or symlinks changed")
        require(run("GetFileInfo", "-aC", root).strip() == b"1"
                and (root / ".VolumeIcon.icns").read_bytes() == (app / ICON).read_bytes(),
                "Missing custom volume icon")
        with DSStore.open(str(root / ".DS_Store"), "r") as store:
            require(store["."]["icvl"] == (b"type", b"icnv") and store["."]["bwsp"] == WINDOW,
                    "Wrong Finder window or view mode")
            for name, center in POSITIONS.items():
                require(store[name]["Iloc"] == center, f"Unexpected position for {name}")
            options = store["."]["icvp"]
            alias = Alias.from_bytes(options.pop("backgroundImageAlias"))
            require(options == VIEW, "Unexpected icon size, alignment or background mode")
            background = root / BACKGROUND
            require(alias.volume.name == "Neko" and alias.volume.posix_path == "/Volumes/Neko"
                    and alias.target.posix_path == "/" + BACKGROUND
                    and alias.target.cnid == background.stat().st_ino
                    and alias.target.folder_cnid == background.parent.stat().st_ino,
                    "Finder alias does not identify the background in this volume")
            run("xcrun", "swift", TOOLS / "CheckBackground.swift", background)


def main(action, source, path):
    app, destination = Path(source).resolve(strict=True), Path(path)
    require(app not in destination.parent.resolve().parents and destination.parent.resolve() != app,
            "Output cannot be inside the app")
    version = check_app(app)
    creating = action == "build"
    print(f"Checking Neko {version} and its Mac disk image…", flush=True)
    work = Path(tempfile.mkdtemp(prefix=".MacDisk-", dir=destination.parent if creating else None)).resolve()
    try:
        image = work / "Neko.dmg" if creating else destination
        if creating:
            build(app, work, image)
        verify(app, work, image)
        if creating:
            # Publish only after verification. Linking fails if a competing release won the name.
            os.link(image, destination)
        print(f"Verified UDZO, Neko.app, Sparkle, Applications and Finder layout. {destination}")
    finally:
        if os.path.ismount(work / "Neko"):
            print(f"Volume still mounted. Kept temporary files in {work}", file=sys.stderr)
        else:
            shutil.rmtree(work)


if __name__ == "__main__":
    main(*sys.argv[1:])
