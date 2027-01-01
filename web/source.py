#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Build a corresponding-source archive from an explicit list. Never embed personal takes."""
from pathlib import Path
from sys import argv
from zipfile import ZipFile, ZIP_DEFLATED

root=Path(__file__).resolve().parents[1]
headers=Path(argv[1]).resolve()
out=root/'build/web/Helm-Bass-Web-Source.zip'
files=[
 'NOTICE.md','FACTORY.txt','COPYING','docs/CANDIDATE.md','docs/audio/01-input.wav','docs/audio/CC0.txt',
 'jt/tracker.c','jt/fuzz.h','helm/dwarf/plugin.cpp','helm/dwarf/ports.hpp','helm/dwarf/routes.hpp',
 'helm/dwarf/metadata/presets.ttl','helm/dwarf/metadata/default.ttl','web/hints.js','web/panels.js','web/bridge.cpp','web/build.sh','web/wasm.mk',
 'web/engine.js','web/worker.js','web/graphs.js','web/app.js','web/style.css','web/index.html',
 'web/extension.json','web/pack.py','web/source.py','web/live.json','web/ports.json','web/CREDITS.txt',
 'web/test.cjs','web/test-engine.cjs','web/test-graphs.cjs','web/test-routing.cjs','web/README.md'
]
files.extend('helm/dwarf/metadata/'+p.name for p in sorted((root/'helm/dwarf/metadata').glob('original-*.ttl')))
# Study files are build inputs. Exclude all local exports, presets and browser runs.
study=root/'web/study'
for p in sorted(study.iterdir()):
    if p.is_file() and (p.suffix in {'.py','.js','.cjs','.css','.md'} or
        p.name in {'arm-bank.json','wt-preview.json','port-inventory.json','practice.json',
                   'program.html','library.html','preset-form.html','wt-dialog.html'}):
        files.append(str(p.relative_to(root)))
files.extend('web/study/banks/'+name for name in ['README.md','SINE2SAW.WAV','SAW_BEND.WAV','RESO_SQU.WAV','VOCAL_FO.WAV'])
prefix='Helm-Bass-Web/'
with ZipFile(out,'w',compression=ZIP_DEFLATED,compresslevel=9) as bundle:
    for folder,parts in [('web/classic',['icon.html','base.js','base.css','routing.js','hints.js','graphs.js']),
                         ('jt/JTBassMIDICVFast.lv2/modgui',['panel.js','style.css','icon.html'])]:
        files.extend(folder+'/'+part for part in parts)
    for name in files:
        bundle.write(root/name,prefix+name)
    for folder,suffixes in [('helm/mopo',{'.cpp','.h','.hpp'}),
                             ('helm/src',{'.cpp','.h','.hpp'}),('helm/patches',{'.helm'})]:
        for p in sorted((root/folder).rglob('*')):
            if p.is_file() and (p.suffix in suffixes or p.name in ['COPYING','LICENSE']):
                bundle.write(p,prefix+str(p.relative_to(root)))
    for p in [headers/'COPYING',*sorted((headers/'lv2').rglob('*.h'))]:
        bundle.write(p,prefix+'vendor/lv2/'+str(p.relative_to(headers)))
print(out,out.stat().st_size,'bytes')
