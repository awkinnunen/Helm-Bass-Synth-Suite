# SPDX-License-Identifier: GPL-3.0-or-later
"""Assemble the standalone MOD callback from the shared panel and graph sources."""
from pathlib import Path
import sys
root=Path(__file__).resolve().parents[1]
ui=root/'helm/ui'
web=root/'web'
js=(ui/'base.js').read_text().replace('/* @routing */',(ui/'routing.js').read_text())
js=js.replace('if (state.update && event.symbol)', '''if (event.uri==="urn:helm-bass:mod-dwarf:live-fast#graphs" && state.receive) state.receive(event.value);
        if (state.update && event.symbol)''')
js=js.replace('    var values = {};', '\n'.join([(web/'graphs.js').read_text(),(ui/'meter.js').read_text(),
    '    attachMeter(root,state);','    var values = {};']))
shared=(web/'style.css').read_text().split('/* Keep the playback monitor')[1].split('*/',1)[1].split('#toast{')[0]
shared='\n'.join(s for s in shared.splitlines() if not s.startswith('@media'))
for a,b in [('#helm ','.hb-fast '),('#outputPanel','.hb-fast .hbm-panel'),
            ('.monitorHead','.hb-fast .hbm-head'),('#monitorSource','.hb-fast .hbm-toggle'),
            ('#monitorPeak','.hb-fast .hbm-peak'),('#scope','.hb-fast .hbm-scope'),
            ('#meter','.hb-fast .hbm-meter'),('var(--mint)','var(--ice)'),
            ('var(--mono)','"DejaVu Sans Mono",monospace')]:
    shared=shared.replace(a,b)
css=(ui/'base.css').read_text()+shared+'''
.hb-fast .hbm-toggle{color:var(--ice);border:0;background:transparent;cursor:pointer;padding:0;margin:0}
.hb-fast .hbm-toggle[aria-pressed=false]{color:#a7b3c1}
.hb-fast .hbm-toggle:hover{text-decoration:underline}
.hb-fast .hbm-meter i{display:block;width:0}
'''
for name,data in [('panel.css',css),('panel.js',js)]:
    for dest in [ui,ui/'generated']:
        target=dest/name
        if '--check' in sys.argv:
            assert target.read_text()==data,f'Regenerate {target} with python3 tools/live_panel.py'
        else:
            target.write_text(data)
