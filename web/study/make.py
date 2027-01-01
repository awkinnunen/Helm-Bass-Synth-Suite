# SPDX-License-Identifier: GPL-3.0-or-later
from pathlib import Path
from lfo3 import add_lfo3
from waves import add_waves
import json,re,sys,hashlib
D=Path(__file__).resolve().parent
root=D.parents[1]
base=root/'build/web/Helm-Bass-Web.html'
# An optional local bank stays outside the source and release archives.
extra=Path(sys.argv[1]) if len(sys.argv)>1 else None
ht=base.read_text()
def repl(a,b):
 global ht
 assert ht.count(a)==1,(a[:72],ht.count(a))
 ht=ht.replace(a,b)
# The original phone-only layout stacks divisions instead of showing the pedalboard.
a=ht.index('/* Retain the MOD panels')
b=ht.index('/* SPDX-License-Identifier',a)
ht=ht[:a]+ht[b:]
match=re.search(r'<script id="data" type="application/json">(.*?)</script>',ht,re.S)
d=json.loads(match[1])
assets=D/'practice.json'
a=json.loads(assets.read_text());d.update(a)
# Keep the program-change selector as a device setting. Hardware MIDI is not sent by the demo.
pc=(D/'program.html').read_text()
pc=re.sub(r'title=".*?"','title="Program Change channel for Dwarf. No external MIDI input in this browser study."',pc)
search=re.search(r'<input type="search" class="hb-search"[^>]+>',ht)[0]
repl(search,search+pc)
d['ports']['helm.pc_channel']=[224,'Program Change Channel',0,17,0,[[i, 'Omni' if i==0 else 'Off' if i==17 else str(i)]for i in range(18)],True,'',False,'']
d['live']['helm.pc_channel']=0
repl("const optional=k==='jt.tie'","const optional=k==='helm.pc_channel'||k==='jt.tie'")
d['credits']='Layout study · Static/Follow · Step scales · LFO 3 · Wavetable · 2027-01-01\nBass test inputs adapted from Karoryfer Black and Blue Basses (CC0).\nThis experimental offline panel is based on Helm Bass 8.0 and JT Bass MIDI CV 6.0.\n\n'+d['credits']
d['credits']=d['credits'].replace('Helm-Bass-Web-Source.zip','Helm-Bass-Study-source.zip').replace('Bass riff uses the CC0 demo from the suite.', 'Test notes use CC0 samples.').replace('The demo riff is assembled','The two test clips are assembled').replace(' The other three examples render the same riff through the two plug-ins.', '').replace('Corresponding source, including the build and installation scripts, accompanies the binaries in Source.zip. The installer targets MOD Dwarf through its USB installation endpoint.', 'The study is built from the accompanying source archive.')
ht=add_lfo3(ht,d)
ht=add_waves(ht,d)
# Use the existing LV2 identities for source credits. Factory program numbers
# and the Default entry keep their original positions in the bank.
authors={}
license_names={'https://creativecommons.org/licenses/by/4.0/':'CC BY 4.0',
               'https://www.gnu.org/licenses/gpl-3.0.html':'GPL-3.0-or-later'}
for ttl in (root/'helm/dwarf/metadata').glob('original-*.ttl'):
    m=re.search(r'<(urn:[^>]+:original-[^>]+)> a pset:Preset .*?doap:license <([^>]+)> ; rdfs:comment ".*? / (.*?) ·',ttl.read_text())
    assert m,ttl
    authors[m[1]]={'author':'' if m[3]=='Author unspecified in source' else m[3],'license':license_names[m[2]]}
assert set(authors)=={p[3] for p in d['presets'] if len(p)>3}
d['originalCredits']={k:authors[k] for k in sorted(authors)}
# A changed engine, bank or input clip needs a new measurement.
profile=json.loads((D/'arm-bank.json').read_text())
digest=hashlib.sha256(json.dumps(d,separators=(',',':'),ensure_ascii=False).replace('<','\\u003c').encode()).hexdigest()
if digest!=profile['dataHash']:profile['rows']=[]
if extra:
    for i,patch in enumerate(json.loads(extra.read_text())):
        key='local-preset-'+str(i)
        values=patch['params']
        assert values.keys()==d['ports'].keys()
        assert all(isinstance(v,(float,int)) and d['ports'][k][2]<=v<=d['ports'][k][3] for k,v in values.items())
        d['presets'].insert(-1,[patch['name'],patch['meta']['category'],values,key,patch])
        if profile['rows'] and 'profile' in patch:
            profile['rows'].append([key,*patch['profile']])
d['armBank']=profile
repl('const {ports,live,presets,demos,wasm,credits}', 'const {ports,live,presets,demos,wasm,credits,originalCredits,armBank}')
repl(match[1],json.dumps(d,separators=(',',':'),ensure_ascii=False).replace('<','\\u003c'))
repl('<title>Helm Bass · Web</title>','<title>Helm Bass · Panel study</title>')
repl('<small>WEB</small>','<small>STUDY</small>')
repl(re.search(r'<dialog id="bank">.*?</dialog>',ht,re.S)[0],(D/'wt-dialog.html').read_text()+(D/'preset-form.html').read_text())
repl('<div class="hb-page hb-presets">','<div class="hb-page hb-presets">'+(D/'library.html').read_text())
repl('</style>',(D/'layout.css').read_text()+(D/'wt-dialog.css').read_text()+(D/'library.css').read_text()+'\n</style>')
repl('</h1>','</h1>'+'''<div class="hfviews" role="group" aria-label="Panel layout">
 <button id="hfOld" aria-pressed="false" title="Original Helm Bass 8.0 layout">8.0 <span>744 × 562</span></button>
 <button id="hfNew" aria-pressed="true" title="Rearranged controls on six tabs">Study <span>950 × 680</span></button>
</div><button id="hfWire" aria-pressed="false" title="Show or hide the cable overlay. Connections stay active.">Cables</button>''')
repl('<div class="rack">','''<div class="hfstage"><div class="rack hfnowire"><svg id="hfPatches" aria-hidden="true"></svg>''')
repl('\n<footer>','''</div>\n<footer>''')
repl('<h2>Helm Bass Web</h2>','''<h2>Helm Bass · Panel study</h2><p>Switch between the original 8.0 panel and the study without changing the sound. Use Cables to show or hide the patch lines. All ports stay visible. The signal paths are fixed in the browser. Click the library button to browse patches.</p><p><b>Static/Follow</b> is an experiment in the study. Use the first preset to try it. Each S uses the pitch set by the dial. F samples JT on the step edge. All S and All F override your choices until you select Steps. Arrow keys move the dial one semitone at a time. The demo raises the bass two octaves. Choose the demo again to restore its calibrated pitch settings. The 8.0 view retains your settings while you compare layouts. The library stores the PC channel for preview. The browser does not receive external MIDI.</p>''')
repl('Arrow keys move the dial one semitone at a time.', 'Choose <b>Root</b> and <b>Scale / Mode</b> to limit the stored notes. Click the note beside an S to choose a pitch. Dragging, typing and arrow keys use the same scale. The nearest available pitch wins, with ties going down. Choose Chromatic to recover notes you have not edited. Follow always uses your bass pitch. The scale controls use the starter sound’s pitch routing.')
repl('Click the BPM display on Rhythm','Click the BPM display on Steps + Arp (Rhythm in 8.0)')
repl("const storageKey='helm-bass-web.bank.v1'", "const storageKey='helm-bass-layout-study-sf.v1'")
repl('const params={...live};','''const params={...live};
let hfMask=0xaaaaaaaa,hfSaved=hfMask,hfMode=true,hfSavedMode=true,hfUI=null;
let hfPolicy='steps',hfSavedPolicy=hfPolicy;
const hfCheckPolicy=p=>p==='allS'||p==='allF'?p:'steps';
const hfBits=()=>hfPolicy==='allS'?0:hfPolicy==='allF'?0xffffffff:hfMask;''')
repl('setupIds();','\n'.join((D/f).read_text() for f in ('scale.js','wt-codec.js','wt-library.js','preset-data.js','library.js'))+'\nsetupIds();')
repl('function values(src=params){return Object.fromEntries(Object.entries(src).map(([k,v])=>[ports[k][0],v]))}', '''function values(src=params){return {...Object.fromEntries(Object.entries(src).map(([k,v])=>[ports[k][0],v])),1001:hfMode?hfBits():-1,...hfWT.audio(src)}}''')
repl("picker.add(new Option('Live Blend · Morph','live'));","picker.add(new Option('Static/Follow · Bass Start','live'));")
repl("picker.add(new Option('Static/Follow · Bass Start','live'));","""picker.add(new Option('Static/Follow · Bass Start','live'));
 picker.add(new Option(wtExample.name,'wt'));""")
repl("try{custom=JSON.parse(localStorage.getItem(storageKey)||'[]').map(validate)}catch{}","")
repl('function rebuildPicker(){',"""const wtExample={name:'WT · LFO 3',sfOn:true,sfScale:{root:0,mode:'minor_pent'},
 params:{...live,'helm.wave1':13,'helm.wave2':14,'helm.wt_1_position':.45,'helm.wt_2_position':.48,
 'helm.mono_lfo_3_waveform':12,'helm.mono_lfo_3_sync':4,
 'helm.route_2_source':12,'helm.route_2_target':60,'helm.route_2_depth':42,
 'helm.route_3_source':12,'helm.route_3_target':61,'helm.route_3_depth':-38,
 'helm.cut':99,'helm.osc_1_volume':.58,'helm.osc2':.39}};
hfMetadata.index(armBank,live,wtExample.params,presets,programId);
try{custom=JSON.parse(localStorage.getItem(storageKey)||'[]').map(validate)}catch{}
function rebuildPicker(){""")
repl("else if(id==='imported')current=", "else if(id==='wt')current={...wtExample.params};\n   else if(id==='imported')current=")
repl('if(!revert){\n   picker.value=id;', '''let scaleState;
 const saved=id.startsWith('local-preset-')?presets[programIndex(id)][4]:id==='wt'?wtExample:id==='imported'?imported:id.startsWith('user')?custom[Number(id.slice(4))]:null;
 if(!revert){
   scaleState=saved?.sfScale;
   hfSavedPolicy=hfCheckPolicy(saved?.sfPolicy);
   hfSavedMode=id==='live'||!!saved?.sfOn;
   hfSaved=id==='live'?0xaaaaaaaa:(saved?.sfMask??0xaaaaaaaa)>>>0;
   picker.value=id;''')
repl('Object.assign(params,current);','''hfMask=hfSaved;hfMode=hfSavedMode;hfPolicy=hfSavedPolicy;
 hfWT.recall(current,saved);Object.assign(params,current);hfWT.menus();
 hfScale.restore(scaleState,revert);
 if(!revert)current={...params};''')
repl('const changed=Object.keys(params).some(k=>params[k]!==current[k]);','''const changed=hfScale.dirty()||hfPolicy!==hfSavedPolicy||hfMask!==hfSaved||hfMode!==hfSavedMode||Object.keys(params).some(k=>params[k]!==current[k]);
 hfUI?.render();''')
repl('return {name:input.name.trim(),params:result};','''return {name:input.name.trim(),params:result,...hfLibrary.validate(input,result),...hfWT.validate(input),sfScale:hfScale.parse(input.sfScale),sfOn:!!input.sfOn,sfPolicy:hfCheckPolicy(input.sfPolicy),sfMask:Number.isInteger(input.sfMask)?input.sfMask>>>0:0xaaaaaaaa};''')
repl('next[index]={name,params:{...params}};', 'next[index]=hfLibrary.snapshot(name);')
repl("{format:'helm-bass-web-1',name,params}","{format:'helm-bass-web-1',...hfLibrary.snapshot(name)}")
repl('inBank();$(\'bank\').showModal();nameBox.select();',"hfLibrary.edit();inBank();$('bank').showModal();nameBox.select();")
repl('function rebuildPicker(){','function rebuildPicker(){\n hfLibrary.invalidate();')
repl("followPicker();$('bank').close();notify('Preset deleted');","hfLibrary.refresh();followPicker();$('bank').close();notify('Preset deleted');")
repl("if(!revert)current={...params};","if(!revert)current={...params};\n hfLibrary.select();")
repl("Open <b>Presets</b> in Helm for Factory, Original and My presets.", "Open <b>Library</b> in Study or <b>Presets</b> in 8.0. The Study library searches names, tags, authors and playing notes. Combine CPU classes to include any of them. A preset must have all the selected features. The information button shows details without loading the sound. The ARM profile counts application instructions per stereo frame under QEMU Cortex-A35. The higher average of two four-second bass tests sets the class. P99 shows the 99th percentile over both tests in blocks of 256 frames. Other settings show an estimate. The classes are relative. They do not measure Dwarf headroom. Click CPU to sort by workload.")
repl("result[k]=k==='jt.release'?0:clean(k,v);","result[k]=k==='jt.release'?0:((k==='helm.wave1'||k==='helm.wave2')&&v>=15?15:clean(k,v));")
repl("const wave=ports['helm.wave1'][5][patch['helm.wave1']]?.[1];","""const wave=patch['helm.wave1']>=15?'user table':ports['helm.wave1'][5][patch['helm.wave1']]?.[1];""")
repl("const patch=id==='live'?live:id==='imported'?", "const patch=id==='live'?live:id==='wt'?wtExample.params:id==='imported'?")
repl('waveSelect.options[Math.round(values.wave1)]','Array.from(waveSelect.options).find(o=>+o.value===Math.round(values.wave1))')
repl('tips[root.dataset.view] || guidance[mode];', """tips[root.dataset.view] || guidance[mode];
        if(root.classList.contains("hfwide") && root.dataset.view==="live")
          hint.textContent=mode!==3 ? "Choose JT Live to capture a bass cycle for Morph." :
          !method ? "Click Waveform or Harmonic to blend a bass cycle with oscillator 1." :
          tips.morph;""")
ht=ht.replace("Pulse on Live + FX.","Pulse on Input + Morph.")
ht=ht.replace("Oct on the Morph tab","Oct on Input + Morph")
repl("// Only named settings are stored. No file names or input samples go into storage.","// Only explicitly imported oscillator cycles and named presets are saved.")
repl('const v=clean(key,value);','const v=clean(key,hfScale.adjust(key,value));')
repl('params[key]=v;paintControl(key);sendChanges({[key]:v});','params[key]=v;paintControl(key);sendChanges({[key]:v,...hfScale.edit(key,v)});')
repl('</body></html>','<script>\n'+(D/'layout.js').read_text()+'\n</script></body></html>')
# Draw moving graphs also after their controls have moved between panels.
repl("for(const canvas of pages.get(page)||[])plots.get(canvas).redraw();","for(const [canvas,plot] of plots)if(canvas.closest('.hb-page')?.classList.contains('hb-'+page))plot.redraw();")
ht=ht.replace('Beat divisions follow Rhythm.', 'Beat divisions use the shared clock.').replace('Tempo follows Rhythm.', 'The clock sets the tempo.')
# Keep contextual help, live monitors and modulation links on the active page.
repl("const delta=integer?1:(hi-lo)/(e.shiftKey?1000:100);","""if(hfScale.isStep(key)&&hfScale.enabled()&&/^Arrow(Up|Down|Left|Right)$/.test(e.key)){
       e.preventDefault();e.stopPropagation();
       const dir=e.key==='ArrowUp'||e.key==='ArrowRight'?1:-1;
       change(key,hfScale.toValue(hfScale.arrow(key,dir)));return;
     }
     const delta=hfMode&&hfScale.isStep(key)?1/24:integer?1:(hi-lo)/(e.shiftKey?1000:100);""")
repl('root.dataset.view!=="morph"', '!root.querySelector(".hb-capture").closest(".hb-page").classList.contains("hb-"+root.dataset.view)')
repl('if (root.dataset.view==="routes") {', 'if (root.dataset.view==="routes" || root.classList.contains("hfwide")) {')
repl('t.pages=tabs.filter(', 'Object.defineProperty(t,"pages",{get:()=>tabs.filter(')
end="""page?.querySelector('[data-level="'+key+'"]'));"""
repl(end,end[:-1]+'});')
repl('let inspecting=false;', 'let inspecting=false,studyHint;')
repl('const liveHints={','studyHint=describe;\n const liveHints={')
repl('tips[root.dataset.view] || guidance[mode];', 'tips[root.dataset.view] || guidance[mode];\n        if(root.classList.contains("hfwide") && root.dataset.view==="steps" && hfMode)hint.textContent="Choose a note beside S. F follows your bass, even outside the scale.";')
repl('<b>Routes</b> shows all eight slots.', '<b>Matrix + Routes</b> (Routes in 8.0) shows all eight slots.')
ht=ht.replace('Open the Presets tab in Helm','Open Library (Presets in 8.0) in Helm')
repl("pc_channel:'Receive factory programs 0–47 from all channels (Omni) or one MIDI channel. Off ignores program changes. The selected input stays active.',","pc_channel:'Saved with the study preset as a Dwarf setting. The player has no external MIDI input.',")
ht=ht.replace('Live Blend · Morph','Static/Follow · Bass Start').replace('the Rhythm clock','the shared clock').replace('on the Rhythm tab','on Steps + Arp (Rhythm in 8.0)').replace('on Rhythm first','on Steps + Arp (Rhythm in 8.0) first')
out=base.with_name('Helm-Bass-Local.html' if extra else 'Helm-Bass-Study.html')
out.write_text(ht)
print(out.name,out.stat().st_size)
