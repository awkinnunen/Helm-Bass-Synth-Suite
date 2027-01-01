# SPDX-License-Identifier: GPL-3.0-or-later
"""Read the Fast generator's exact text format when rdflib is unavailable."""
from pathlib import Path
import re

folder = Path("build/HelmBassLiveFast.lv2")
ports = re.findall(r'lv2:index (\d+) ; lv2:symbol "([^"]+)"', (folder/"helm.ttl").read_text())
assert len(ports) == 246
ports.sort(key=lambda port: int(port[0]))
patches = re.split(r'(?m)^<urn:helm-bass:mod-dwarf:live-fast:preset-', (folder/"presets.ttl").read_text())[1:]
assert len(patches) == 48
for pc,patch in enumerate(patches):
    assert patch.startswith(f"{pc}> a pset:Preset ;")
    name = re.search(r'rdfs:label "(.*?)"', patch)[1]
    values = dict(re.findall(r'lv2:symbol "([^"]+)" ; pset:value ([-+\d.eE]+)', patch))
    assert len(values) == 231
    assert not values.keys() & {"clock_source", "host_bpm", "clock_monitor", "morph_monitor"}
    controls = [values[symbol] for index, symbol in ports if symbol in values and int(index)<194]
    assert len(controls) == 179
    print(name.replace(" ", "_"), *controls)
