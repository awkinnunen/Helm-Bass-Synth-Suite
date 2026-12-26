#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
set -euo pipefail
cd "$(dirname "$0")/.."
dest=$PWD/build
mkdir -p "$dest"
jt="$dest/JTBassMIDICVFast.lv2"
helm="$dest/HelmBassLiveFast.lv2"
mkdir -p "$jt" "$helm"
cp -R jt/JTBassMIDICVFast.lv2/. "$jt/"
flags=()
if [[ -n "${LV2_INCLUDE:-}" ]]; then flags+=("-I$LV2_INCLUDE"); fi
cc="${CC:-gcc}"
cxx="${CXX:-g++}"
"$cc" -std=c11 -DNDEBUG -O3 -ffp-contract=off -fPIC -shared -fvisibility=hidden -Wall "${flags[@]}" jt/tracker.c -o "$jt/JTBassMIDI.so" -lm
if [[ "${PREGENERATED:-0}" != 1 ]]; then (cd helm/dwarf && python3 -B generate.py); fi
obj="build/suite-$("$cxx" -dumpmachine)"
make -C helm/dwarf -s -j"${JOBS:-4}" all BUILD="$obj" CXX="$cxx" LV2FLAGS="${flags[*]}" \
    CXXFLAGS="-O3 -ffp-contract=off -flto=4 -fno-semantic-interposition" LDFLAGS="-flto=4 -static-libstdc++ -static-libgcc"
cp helm/dwarf/"$obj"/HelmBassLive.lv2/helm_bass.so "$helm/"
cp helm/dwarf/metadata/* "$helm/"
mkdir -p "$helm/modgui"
cp -R helm/ui/generated/. "$helm/modgui/"
cp helm/ui/panel.{css,js} "$helm/modgui/"
cp helm/ui/modgui.ttl "$helm/"
cp COPYING NOTICE.md "$jt/"
cp COPYING NOTICE.md "$helm/"
printf '\n<urn:helm-bass:mod-dwarf:live-fast> rdfs:seeAlso <modgui.ttl> .\n' >> "$helm/manifest.ttl"
if [[ -n "${STRIP:-}" ]]; then "$STRIP" --strip-unneeded "$jt/JTBassMIDI.so" "$helm/helm_bass.so"; fi
echo "LV2 bundles built in $dest"
