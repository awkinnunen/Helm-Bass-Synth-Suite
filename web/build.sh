#!/bin/bash
# SPDX-License-Identifier: GPL-3.0-or-later
set -euo pipefail
cd "$(dirname "$0")"/..
root=$PWD
out="$root/build/web"
sdk="${WASI_SDK_PATH:-$out/wasi-sdk-25.0-x86_64-linux}"
lv="$root/vendor/lv2"
lv="${LV2_INCLUDE_DIR:-$lv}"
test -x "$sdk/bin/clang++" && test -f "$lv/lv2/core/lv2.h" || { echo "Set WASI_SDK_PATH and LV2_INCLUDE_DIR"; exit 1; }
mkdir -p "$out"/{engine,objects}
src="$out/engine"
stage=$(mktemp -d "$out/tmp.XXXXXXXX")
trap 'rm -rf "$stage"' EXIT
mkdir -p "$stage"/{jt,helm/dwarf}
cp -R helm/mopo helm/src "$stage/helm/"
cp helm/dwarf/{plugin.cpp,ports.hpp} "$stage/helm/dwarf/"
cp jt/{tracker.c,fuzz.h} "$stage/jt/"
# No C++ exception support needed for the reactor. Initialization failures trap in its worker.
sed -i 's/try { return new Synth(hz,\*map); }/return new Synth(hz,*map);/; /catch (\.\.\.) { return nullptr; }/d' "$stage/helm/dwarf/plugin.cpp"
(cd "$stage"; find . -type f | while read -r path; do
  if ! cmp -s "$path" "$src/$path"; then mkdir -p "$src/$(dirname "$path")"; cp "$path" "$src/$path"; fi
done)
make -C "$src" -f "$root/web/wasm.mk" -j"${JOBS:-3}" ROOT="$root" SDK="$sdk" LV2="$lv" OUT="$out" "${1:-all}"
if [[ "${1:-all}" = all ]]; then
  python3 web/pack.py
  python3 web/source.py "$lv"
fi
