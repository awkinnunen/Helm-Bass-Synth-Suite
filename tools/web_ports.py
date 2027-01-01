# SPDX-License-Identifier: GPL-3.0-or-later
"""Synchronize Helm web controls from panel.py output, preserving JT and the Live preset."""
import json,sys
from pathlib import Path
web=Path(__file__).resolve().parents[1]/'web'
controls=json.loads(Path(sys.argv[1]).read_text())['ports']
ports=json.loads((web/'ports.json').read_text())
live=json.loads((web/'live.json').read_text())
for p in sorted(controls,key=lambda x:x['index']):
    if p['symbol']=='pc_channel' or p['index']>=232: continue
    key='helm.'+p['symbol']
    lo,hi,default=[p['ranges'][k] for k in ('minimum','maximum','default')]
    labels=[[float(o['value']),o['label']] for o in p['scalePoints']]
    extra=ports[key][7:] if key in ports else ['',False,'']
    ports[key]=[32+p['index'],p['name'],lo,hi,default,labels,'integer' in p['properties'],*extra]
    live.setdefault(key,default)
assert ports.keys()==live.keys() and len(ports)==246 and len({p[0] for p in ports.values()})==len(ports)
for name,data in [('ports',ports),('live',live)]:
    (web/(name+'.json')).write_text(json.dumps(data,indent=1,ensure_ascii=False)+'\n')
