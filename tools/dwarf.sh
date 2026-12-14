#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
set -euo pipefail
cd "$(dirname "$0")/.."
(cd helm/dwarf && python3 -B generate.py)
mkdir -p build/headers
cp -RL "${LV2_INCLUDE:-/usr/include}"/lv2 build/headers/
docker run --rm -e BUILD_USER="$(id -u):$(id -g)" -v "$PWD:/project" -w /project ubuntu:18.04 bash -euc '
    export DEBIAN_FRONTEND=noninteractive
    apt-get -qq update
    apt-get -qq install --no-install-recommends -y make g++-aarch64-linux-gnu libc6-dev-arm64-cross
    export CC=aarch64-linux-gnu-gcc CXX=aarch64-linux-gnu-g++ STRIP=aarch64-linux-gnu-strip
    export LV2_INCLUDE=/project/build/headers PREGENERATED=1
    bash tools/build.sh
    chown -R "$BUILD_USER" build/*.lv2 helm/dwarf/build/suite-aarch64-linux-gnu
'
for name in JTBassMIDICVFast HelmBassLiveFast; do
    lib=(build/"$name".lv2/*.so)
    file "$lib" | grep -i aarch64
    readelf --version-info "$lib" | grep -oE 'GLIBC_[0-9.]+' | sort -Vu | tee "build/$name-symbols.txt"
    test -z "$(awk -F. '$1!="GLIBC_2" || $2>27' "build/$name-symbols.txt")"
    case "$name" in
        JTBassMIDICVFast) archive=JTBAssMIDI-CV ;;
        HelmBassLiveFast) archive=Helm-Synth-for-bass ;;
    esac
    tar czf "build/$archive.tar.gz" -C build "$name.lv2"
done
