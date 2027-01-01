// SPDX-License-Identifier: GPL-3.0-or-later
const fs=require('node:fs'),assert=require('node:assert/strict'),engineFactory=require('../engine.js');
const web=fs.readFileSync(process.argv[2]||'Helm-Bass-Study.html','utf8');
const {wasm,ports,live,demos}=JSON.parse(web.match(/<script id="data" type="application\/json">(.*?)<\/script>/s)[1]);
const moduleBytes=new WebAssembly.Module(Buffer.from(wasm,'base64'));
const samples=Buffer.from(demos[0][1],'base64');
const input=Float32Array.from(new Int16Array(samples.buffer,samples.byteOffset,samples.length/2),x=>x/32768);
const numeric=p=>Object.fromEntries(Object.entries(p).map(([k,v])=>[ports[k][0],v]));
const base={...numeric(live),1001:0xaaaaaaaa};
const run=(updates,seconds=1,show=false)=>{
 const engine=engineFactory(moduleBytes),events=[],display=new Float32Array(engine.frameSize);
 const n=Math.round(48000*seconds),out=new Float32Array(n*2);
 engine.start({...base,...numeric(updates)},show);
 for(let i=0;i<n;i+=256){
    const len=Math.min(n-i,256),v=engine.run(input,i,len);
    out.set(v[1].subarray(0,len),i);out.set(v[2].subarray(0,len),i+n);
    const y=engine.lfo3Value(),x=engine.lfo3Phase();
    if(show){engine.observe(display,0);assert.equal(x,display[278]);assert.equal(y,display[279]);}
    assert(Math.abs(y)<=1.00001&&x>=0&&x<=1.00001);
    events.push([i,x,y,engine.ryIndex()]);
 }
 assert(out.every(Number.isFinite));
 return {out,events};
};
const mod=(target,amount)=>({'helm.route_2_source':12,'helm.route_2_target':target,'helm.route_2_depth':amount});
const reference=run({},2,true);
const audible=run(mod(3,14),2,true);
const noMonitor=run(mod(3,14),2);
assert.equal(Buffer.compare(Buffer.from(audible.out.buffer),Buffer.from(noMonitor.out.buffer)),0);
assert(!audible.out.every((v,i)=>v===reference.out[i]));
const edges=(events,field)=>events.filter((e,i)=>i>0&&e[field]!==events[i-1][field]).map(e=>e[0]);
const steps=edges(reference.events,3),random=edges(reference.events,2);
console.log('S&H triggers',random,'step changes',steps);
assert(steps.length>=7&&steps.every(t=>random.includes(t)));
assert(random.every(t=>t<5000||steps.includes(t)));
for(const sync of [0,1,2,3,4]){
 const p={'helm.mono_lfo_3_sync':sync,'helm.mono_lfo_3_frequency':5,'helm.mono_lfo_3_tempo':8,'helm.mono_lfo_3_retrigger':0};
 const event=run(p,2).events;
 const count=edges(event,2).length;
 console.log('Sync',sync,'changes per two seconds',count);
 const target=[10,8,5,12,8][sync];
 assert(Math.abs(count-target)<=1);
}
for(let wave=0;wave<=12;wave++){
 const {events,out}=run({...mod(50,30),'helm.mono_lfo_3_waveform':wave,'helm.mono_lfo_3_amplitude':-.7},1,true);
 assert(events.every(e=>Math.abs(e[2])<.7001));
 const vals=events.map(e=>e[2]);
 assert(Math.max(...vals)-Math.min(...vals)>.15,'silent LFO '+wave);
 if(wave===12)assert(vals.slice(1).every((v,i)=>Math.abs(v-vals[i])<.2||events[i][0]<5000));
}
console.log('PASS all 13 LFO 3 shapes, 5 clocks, sequencer sync, stereo route, filter route, display on/off');
const rms=x=>Math.sqrt(x.reduce((s,v)=>s+v*v,0)/x.length);
const changeLevel=(a,b)=>rms(a.map((x,i)=>x-b[i]));
const same=(a,b)=>Buffer.from(a.buffer).equals(Buffer.from(b.buffer));
const common={'helm.cross':0,'helm.space':0,'helm.route_1_source':0,'helm.filter_on':0};
for(let osc=1;osc<=2;osc++){
 const pos='helm.wt_'+osc+'_position',wave='helm.wave'+osc;
 const isolate={...common,'helm.osc_1_volume':osc===1?.7:0,'helm.osc2':osc===2?.7:0};
 for(let bank=11;bank<=14;bank++){
   const patch={...isolate,[wave]:bank};
   const read=p=>run({...patch,[pos]:p},.75).out;
   const a=read(0),b=read(.5),c=read(1);
   assert([a,b,c].every(x=>rms(x)>.002));
   assert(changeLevel(a,b)>.001 && changeLevel(b,c)>.001);
   const inner=read(.501);
   assert(changeLevel(inner,b)<.07*changeLevel(a,c),'frame interpolation');
   const routed=run({...patch,...mod(59+osc,45)},.75,true).out;
   const other=run({...patch,...mod(62-osc,45)},.75).out;
   const byWave=run({...patch,...mod(osc===1?14:20,45)},.75).out;
   assert(!same(b,routed));
   assert(same(b,other),'other oscillator should stay isolated');
   assert(same(routed,byWave),'route via selector');
 }
}
console.log('PASS WT 1+2, all banks and endpoints, continuous interpolation, independent routes, selector mapping');
const rich={'helm.wave1':13,'helm.wave2':14,'helm.osc_1_unison_voices':5,'helm.osc_2_unison_voices':4,'helm.unison_width':80,...mod(60,-40),'helm.route_3_source':12,'helm.route_3_target':61,'helm.route_3_depth':35};
for(const m of [0,1,2]){
 const patch={...rich,'helm.morph_mode':m,'helm.morph_amount':100,'helm.morph_split':0};
 const x=run(patch,1,true).out;
 assert(same(x,run(patch,1,false).out));
 assert(changeLevel(x,run({...patch,'helm.wave1':11},1).out)>.0002);
 assert(rms(x)>.005);
}
const e=engineFactory(moduleBytes);
e.start(base,true);
for(let n=0;n<680;n++){
 if(n%7===0)e.update(n%2?numeric({...rich,'helm.osc_1_transpose':(n%97)-48,'helm.osc_2_offset':(n%49)-24,'helm.wt_1_position':n%3/2}):base);
 const views=e.run(input,(n*256)%(input.length-256),256);
 assert(views[1].every(Number.isFinite)&&views[2].every(Number.isFinite));
}
console.log('PASS cross modulation, unison, stereo, both morph modes, monitor on/off, hot changes');
