#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Assemble the offline instrument."""
import base64, json, re, wave
from pathlib import Path
from array import array
web=Path(__file__).resolve().parent
root=web.parent
out=root/'build/web'
def b64(data):return base64.b64encode(data).decode('ascii')
def packed(v):return json.dumps(v,separators=(',',':'),ensure_ascii=False).replace('<','\\u003c')
def bank():
    text=(root/'helm/dwarf/metadata/presets.ttl').read_text()
    groups=dict(re.findall(r':bank-([\w-]+)> a pset:Bank ; rdfs:label "([^"]+)"',text))
    entries=[]
    for p in re.split(r'(?m)^<urn:helm-bass:mod-dwarf:live-fast:preset-',text)[1:]:
        name=re.search(r'rdfs:label "([^"]+)"',p)[1]
        group=groups[re.search(r'pset:bank <[^>]+:bank-([\w-]+)>',p)[1]]
        values={'helm.'+k:float(v) for k,v in re.findall(r'lv2:symbol "(\w+)" ; pset:value ([-+eE0-9.]+)',p)}
        assert len(values)==179 and values.keys()<=ports.keys(),(name,len(values))
        entries.append([name,group,values])
    assert len(entries)==48
    # MOD exposes a separate Default patch in addition to the 48 bank entries.
    default=(root/'helm/dwarf/metadata/default.ttl').read_text()
    values={'helm.'+k:float(v) for k,v in re.findall(r'lv2:symbol "(\w+)" ; pset:value ([-+eE0-9.]+)',default)}
    assert len(values)==181 and values.keys()<=ports.keys()
    entries.append(['Default',groups['live'],values])
    return entries
def original():
    with wave.open(str(root/'docs/audio/01-input.wav'),'rb') as w:
        assert w.getsampwidth()==2 and w.getframerate()==48000
        a=array('h',w.readframes(w.getnframes()))[::w.getnchannels()]
    return ['Bass riff',b64(a.tobytes())]
if __name__=='__main__':
    ports=json.loads((web/'ports.json').read_text())
    live=json.loads((web/'live.json').read_text())
    presets=bank()
    demos=[original()]
    data=dict(ports=ports,live=live,presets=presets,demos=demos,wasm=b64((out/'bass.wasm').read_bytes()),
              credits='\n\n'.join((root/k).read_text() for k in ['web/CREDITS.txt','NOTICE.md','FACTORY.txt','COPYING']))
    template=(web/'index.html').read_text()
    # Embed the hardware panels without a MOD installation or JS dependencies.
    jt=root/'jt/JTBassMIDICVFast.lv2/modgui'
    helm=root/'helm/ui/generated'
    tracker=(jt/'icon.html').read_text().replace(' jtf9{{{cns}}}', '')
    synth=(helm/'icon.html').read_text()
    synth=re.sub(r' *<option value="" disabled selected>Choose preset</option>.*?{{/effect.presets}}','',synth)
    for key,markup in [('jt',tracker),('helm',synth)]:
        assert '{{' not in markup
        template=template.replace('@@'+key+'@@',markup)
    css=(jt/'style.css').read_text()+'\n'+(helm.parent/'base.css').read_text()
    # Each script is the original, anonymous MOD GUI callback.
    scripts='const startJT='+ (jt/'panel.js').read_text()+';\nconst startHelm='+(helm.parent/'base.js').read_text()+';'
    assert '</script' not in scripts
    template=template.replace('@@mod.css@@',css).replace('@@mod.js@@',scripts)
    for name in ['style.css','worker.js','hints.js','panels.js','graphs.js','app.js']:
        text=(web/name).read_text()
        if name=='worker.js':text=(web/'engine.js').read_text()+'\n'+text
        assert '</script' not in text
        template=template.replace('@@'+name+'@@',text)
    path=out/'Helm-Bass-Web.html'
    path.write_text(template.replace('@@data@@',packed(data)))
    print(path, path.stat().st_size, 'bytes',len(demos),'clips',len(presets),'presets',len(ports),'parameters')
