# SPDX-License-Identifier: GPL-3.0-or-later
"""Check all original preset files, including every modulation amount, from a staged bundle."""
from pathlib import Path
import math, os, re, sys

root=Path(__file__).resolve().parents[1]
folder=Path(sys.argv[1] if len(sys.argv)>1 else 'build/HelmBassLiveFast.lv2').resolve()
manifest=(folder/'manifest.ttl').read_text()
ports=(folder/'helm.ttl').read_text()
bounds={sym:(int(i),float(lo),float(hi)) for i,sym,lo,hi in
        re.findall(r'lv2:index (\d+) ; lv2:symbol "(\w+)" ; lv2:name "[^"]+"[^\n]*\n    lv2:minimum ([-0-9.e+]+) ; lv2:maximum ([-0-9.e+]+)',ports)}
indices={i for i in range(7,246)}-{70,171,172,173,190,191,192,193}
os.chdir(root/'helm/dwarf')
sys.path.insert(0,str(Path.cwd()))
import original
files=sorted(folder.glob('original-*.ttl'))
assert len(files)==274
seen=set()
routes=hits=0
for path in files:
    text=path.read_text()
    ref,name,category=re.search(r'<(urn:[^>]+:original-[^>]+)> a pset:Preset .*?rdfs:label "Original · (.*?)" ; doap:license .*?rdfs:comment "(.*?) /',text).groups()
    assert '<'+ref+'>' in manifest and f'rdfs:seeAlso <{path.name}>' in manifest
    assert ref not in seen and 'pset:bank <urn:helm-bass:mod-dwarf:live-fast:bank-original>' in text
    seen.add(ref)
    raw=original.migrate(Path('../patches/Factory Presets')/category/(name+'.helm'))
    row={k:float(v) for k,v in re.findall(r'lv2:symbol "(\w+)" ; pset:value ([-+\d.eE]+)',text)}
    assert len(row)==231 and {bounds[k][0] for k in row}==indices
    for k,v in row.items():
        i,lo,hi=bounds[k]
        assert lo<=v<=hi,(name,k,v)
    assert row['formant_on']==raw['settings']['formant_on'] and row['morph_mode']==0
    hits+=int(row['filter_lock']==2)
    assert row['voices']==raw['settings']['polyphony']
    for i,r in enumerate(raw['routes'],1):
        src=original.SOURCES[int(row[f'route_{i}_source'])-1][0]
        dest,_,scale=original.TARGETS[int(row[f'route_{i}_target'])-1]
        assert src==r['source'] and dest==r['destination']
        assert math.isclose(r['amount'],row[f'route_{i}_depth']*scale*.01,abs_tol=1e-8)
        routes+=1
    print(path.stem.removeprefix('original-'), *(row[k] for k in sorted(row,key=bounds.get)))
assert routes==482 and hits==7
