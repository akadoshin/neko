#!/bin/bash
# The publisher builds a stand-alone LGPL executable. Neko does not link libav*.
set -euo pipefail
umask 022
home="$(cd "$(dirname "$0")" && pwd)"
destination="$1"
cache="${NEKO_MEDIA_CACHE:-$HOME/Library/Caches/Neko/Converter}"
mkdir -p "$cache" "$destination/Helpers" "$destination/Resources/Converter"
destination="$(cd "$destination" && pwd)"
cache="$(cd "$cache" && pwd)"
cd "$cache"
ff=ffmpeg-9.1.tar.xz
av=dav1d-1.6.0.tar.bz2
fetch() {
    if [[ ! -f $1 ]]; then
        curl --fail --silent --show-error --location --retry 2 --proto '=https' "$2" -o "$1.$$.download"
        echo "$3  $1.$$.download" | shasum -a 256 -c -
        mv "$1.$$.download" "$1"
    fi
    echo "$3  $1" | shasum -a 256 -c -
}
fetch "$ff" "https://ffmpeg.org/releases/$ff" 1a4d394ae63d190a526cd052eb4415c156b5c5e2df37efab41a7de0b8fde2433
fetch "$av" "https://code.videolan.org/videolan/dav1d/-/archive/1.6.0/$av" 5df52713ac44bb3465aa423ff6000974a783ff09d6b0bff4099488ea30bdc061
version=$(shasum -a 256 "$home/build.sh" | cut -c1-20)
out="$cache/$version"
if [[ ! -x "$out/NekoConverter" ]]; then
    [[ $(uname -m) == arm64 ]] || { echo "The TV converter requires an Apple silicon build host" >&2; exit 1; }
    for tool in meson ninja pkg-config; do
        command -v "$tool" >/dev/null || { echo "Install the build prerequisites with brew install meson ninja pkgconf" >&2; exit 1; }
    done
    tmp=$(mktemp -d "$cache/build.XXXXXXXX")
    trap 'rm -r -- "$tmp"' EXIT
    tar -C "$tmp" -xf "$ff"
    tar -C "$tmp" -xf "$av"
    cd "$tmp"
    export MACOSX_DEPLOYMENT_TARGET=14.0
    meson setup dav-build dav1d-1.6.0 --prefix="$tmp/static" --libdir=lib --buildtype=release \
        --default-library=static -Denable_tools=false -Denable_tests=false -Denable_examples=false
    ninja -C dav-build -j 5 install
    cd ffmpeg-9.1
    export PKG_CONFIG_LIBDIR="$tmp/static/lib/pkgconfig" PKG_CONFIG_PATH=
    ./configure --disable-autodetect --disable-everything --disable-shared --enable-static \
        --disable-doc --disable-ffplay --disable-ffprobe --disable-debug --enable-small \
        --disable-gpl --disable-nonfree --disable-version3 --enable-libdav1d --enable-videotoolbox \
        --enable-protocol=file,http,tcp,pipe --enable-demuxer=mov --enable-muxer=mpegts,mp4 \
        --enable-decoder=libdav1d,h264,hevc,aac,mp3,ac3,alac,opus,vp9,mpeg4 \
        --enable-parser=h264,hevc,av1,aac --enable-encoder=h264_videotoolbox,aac \
        --enable-bsf=h264_mp4toannexb --enable-filter=scale,format,aresample,anull,null,trim,atrim \
        --extra-cflags='-mmacosx-version-min=14.0' --extra-ldflags='-mmacosx-version-min=14.0'
    make -j 5 ffmpeg
    ./ffmpeg -version
    ./ffmpeg -L 2>&1 | grep -qi 'Lesser General Public License'
    ./ffmpeg -hide_banner -encoders 2>&1 | grep h264_videotoolbox
    ./ffmpeg -hide_banner -decoders 2>&1 | grep libdav1d
    if otool -L ffmpeg | tail -n +2 | grep -vE '^[[:space:]]+/(System/Library/|usr/lib/)'; then exit 1; fi
    mkdir -p "$out"
    cp COPYING.LGPLv2.1 "$out/FFmpeg-LGPL.txt"
    cp ../dav1d-1.6.0/COPYING "$out/dav1d-license.txt"
    install -m 755 ffmpeg "$out/NekoConverter"
fi
install -m 755 "$out/NekoConverter" "$destination/Helpers/NekoConverter"
cp "$cache/$av" "$cache/$ff" "$out/"*.txt "$home/build.sh" "$destination/Resources/Converter/"
