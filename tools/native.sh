#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
set -euo pipefail
cd "$(dirname "$0")/.."
cxx="${CXX:-g++}"
flags=(-std=c++14 -O2 -Ihelm/dwarf)
if [[ -n "${LV2_INCLUDE:-}" ]]; then flags+=("-I$LV2_INCLUDE"); fi
mkdir -p build
lib=build/HelmBassLiveFast.lv2/helm_bass.so
for test in helm/dwarf/test.cpp tests/{clock,stereo,motion,rhythm,morph,tracking,render,pair,program_change}.cpp; do
    out="build/$(basename "$test" .cpp)"
    "$cxx" "${flags[@]}" "$test" -o "$out" -ldl
    case "$out" in
      build/render|build/pair|build/program_change) ;;
      build/tracking) "$out" build/JTBassMIDICVFast.lv2/JTBassMIDI.so ;;
      *) "$out" "$lib" ;;
    esac
done
if python3 -c "import rdflib" 2>/dev/null; then
    python3 -B tests/check_bank.py > build/values.txt
else
    echo "No rdflib. Using generated TTL text only. Skipping RDF bank and range validation."
    python3 -B tests/values.py > build/values.txt
fi
build/program_change "$lib" < build/values.txt
for mode in '' --sustain; do
    build/render "$lib" $mode < build/values.txt > "build/levels$mode.txt"
    grep -q '^PASS 48$' "build/levels$mode.txt"
    if grep -Eq 'clips=[1-9]' "build/levels$mode.txt"; then exit 1; fi
done
echo 'PASS 48 presets at two gate lengths'
python3 -B tools/demos.py --smoke
if [[ "${FULL_BANK:-0}" == 1 ]]; then
    python3 -B tests/import_helm.py
    python3 -B tests/original_bank.py > build/original.values
    "$cxx" "${flags[@]}" tests/routes.cpp -o build/routes -ldl
    build/routes "$lib" < build/original.values
    for mode in --original --original-midi; do
        build/render "$lib" "$mode" < build/original.values > "build/levels$mode.txt"
        grep -q '^PASS 274$' "build/levels$mode.txt"
        if grep -Eq 'clips=[1-9]' "build/levels$mode.txt"; then exit 1; fi
    done
    echo 'PASS 274 Original presets in JT Live and MIDI'
fi
