// SPDX-License-Identifier: GPL-3.0-or-later
// DSP regression test. The standard demo and factory bank live inside the HTML.
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict');
const makeEngine=require('./engine.js');
const html=fs.readFileSync(process.argv[2]||path.join(__dirname,'../build/web/Helm-Bass-Web.html'),'utf8');
const {wasm,ports,live,demos,presets}=JSON.parse(html.match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/)[1]);
const engine=makeEngine(new WebAssembly.Module(Buffer.from(wasm,'base64')));
const observed=makeEngine(new WebAssembly.Module(Buffer.from(wasm,'base64')));
const display=new Float32Array(observed.frameSize);
const samples=Buffer.from(demos[0][1],'base64');
const input=Float32Array.from(new Int16Array(samples.buffer,samples.byteOffset,samples.length/2),x=>x/32768);
const numeric=parameters=>Object.fromEntries(Object.entries(parameters).map(([k,v])=>[ports[k][0],v]));
let peaks=[],clipped=0;
for(const [name,,patch] of [['Live Blend','',{}],...presets]){
 const params=numeric({...live,...patch});
 engine.start(params);
 observed.start(params,true);
 let peak=0,power=0,hits=0,high=false;
 for(let i=0;i<input.length;i+=256){
   const n=Math.min(input.length-i,256);
   const v=engine.run(input,i,n);
   const other=observed.run(input,i,n);
   observed.observe(display,0);
   for(const value of display)if(!Number.isFinite(value))assert.fail(name+' invalid display sample');
   for(let j=0;j<n;j++){
     for(let ch=1;ch<=5;ch++){
       if(v[ch][j]!==other[ch][j])assert.fail(name+' display affected audio or CV');
     }
     const l=v[1][j],r=v[2][j];
     peak=Math.max(peak,Math.abs(l),Math.abs(r));power+=l*l+r*r;
     if(!high&&v[4][j]>1)hits++;
     high=v[4][j]>1;
   }
 }
 assert.equal(hits,9,name);
 assert(peak>.0001&&Number.isFinite(power),name+' has silent or invalid samples');
 if(peak>1){console.log('Over 0 dBFS',name,peak);clipped++}
 peaks.push(peak);
}
console.log(peaks.length,'programs, matching stereo and CV with display on/off. Peak range',Math.min(...peaks),Math.max(...peaks),'above full scale',clipped);

// Exercise the optional control all the way through the browser host.
// Reuse two low E attacks and a G from the bundled CC0 demo.
function triggerCount(buffer,tie){
 engine.start(numeric({...live,'jt.tie':tie,'jt.sensitivity':-59.39,'jt.repluck':55,'jt.crossfade':1}));
 let hits=0,high=false;
 for(let i=0;i<buffer.length;i+=256){
   const n=Math.min(buffer.length-i,256),v=engine.run(buffer,i,n);
   for(let j=0;j<n;j++){
     if(!high&&v[4][j]>1)hits++;
     high=v[4][j]>1;
   }
 }
 return hits;
}
function plucks(second,gap){
 const duration=175*48,at=2400+duration+gap*48;
 const pair=new Float32Array(at+duration+24000);
 for(const [offset,start] of [[2400,24815],[at,second]]){
   pair.set(input.subarray(start,start+duration),offset);
   for(let j=0;j<384;j++)pair[offset+duration-384+j]*=.5+.5*Math.cos(Math.PI*j/383);
 }
 return pair;
}
assert.equal(triggerCount(input,1),9,'no false attacks on low strings');
assert.equal(triggerCount(plucks(120995,16),0),2);
assert.equal(triggerCount(plucks(120995,16),1),1);
assert.equal(triggerCount(plucks(36661,16),1),2);
assert.equal(triggerCount(plucks(120995,80),1),2);
console.log('PASS Tie on repeated E, E to G, long mute and full demo');

// Legato controls must reach the tracker in both the note scan and the
// renderer. Play the same E twice or change to G in between arp steps.
function phrase(second,gap,options={},trackOnly=false){
 const pair=plucks(second,gap),dry=new Float32Array(pair.length+48000);
 dry.set(pair);
 const audio=new Float32Array(dry.length),pitch=new Float32Array(dry.length);
 engine.start(numeric({...live,'jt.legato':1,'helm.arp_on':1,'helm.arp_sync':0,
   'helm.arp_frequency':8,'helm.arp_gate':.55,'helm.arp_octaves':2,'helm.release':10,
   'helm.direct':0,'helm.blend':0,'helm.morph_mode':0,'helm.env_amp':0,'helm.env_cut':0,...options}));
 let strikes=0,high=false,end=0;
 for(let i=0;i<dry.length;i+=256){
   const n=Math.min(dry.length-i,256),v=engine.run(dry,i,n,trackOnly);
   for(let j=0;j<n;j++){
     if(!high && v[4][j]>1)strikes++;
     high=v[4][j]>1;
     pitch[i+j]=v[3][j]*12;
     if(pitch[i+j]>1.2)end=i+j+1;
     audio[i+j]=v[1][j];
   }
 }
 function level(start,stop){
   let sum=0;
   for(let i=start*48;i<stop*48;i++)sum+=audio[i]**2;
   return Math.sqrt(sum/((stop-start)*48));
 }
 return {strikes,end,level,pitch};
}
const same=phrase(24815,125),legato=phrase(36661,125),tied=phrase(36661,125,{'jt.legato':0,'jt.tie':1});
assert.equal(tied.strikes,2);
assert.equal(same.strikes,1);
assert.equal(legato.strikes,1);
assert.equal(Math.round(legato.pitch[205*48]),28);
assert.equal(Math.round(legato.pitch[490*48]),31);
for(const line of [same,legato]){
 assert(line.level(305,345)>.005 && line.level(435,470)>.005,'continuous arp');
 assert(line.level(1260,1400)<.00001,'release to silence');
}
assert(tied.level(305,345)<.001,'old Tie gap');
assert.equal(phrase(36661,250).strikes,1,'return while fading');
assert.equal(phrase(36661,420).strikes,2,'fresh attack after fade');
const sync={'jt.legato_sync':2,'jt.legato_fade':0,'helm.clock_source':1,
            'helm.host_bpm':100,'helm.beats_per_minute':150};
const host=phrase(36661,240,sync,true);
const local=phrase(36661,240,{...sync,'helm.clock_source':0},true);
const fallback=phrase(36661,240,{...sync,'helm.host_bpm':0},true);
assert.equal(host.strikes,1);
assert.equal(local.strikes,2);
assert.deepEqual([fallback.strikes,fallback.end],[local.strikes,local.end]);
assert.equal(host.end-local.end,4800);
assert.equal(phrase(36661,240,sync).end,host.end,'scan and render clock');
console.log('PASS Legato E to E/G, uninterrupted arp, re-entry, silence and shared host/local clock');

// Exercise the final control indices as well as the dry and wet audio buses.
function stereoEnergy(patch) {
 const base={'helm.osc_1_volume':.55,'helm.osc2':0,'helm.sub':0,'helm.direct':0,
   'helm.wave1':0,'helm.noise_volume':0,'helm.filter_on':0,'helm.morph_mode':0,
   'helm.arp_on':0,'helm.distortion_on':0,'helm.delay_on':0,'helm.space':0,'helm.blend':0};
 engine.start(numeric({...live,...base,...patch}));
 let l=0,r=0,d=0;
 for(let i=0;i<input.length;i+=256) {
   const n=Math.min(input.length-i,256),v=engine.run(input,i,n);
   for(let j=0;j<n;j++){
     const a=v[1][j],b=v[2][j];
     l+=a*a;r+=b*b;d+=(a-b)**2;
   }
 }
 return [l,r,d];
}
const [leftOnly,rightLeak]=stereoEnergy({'helm.osc_1_pan':-100});
assert(leftOnly>.1&&rightLeak<1e-8);
const [leftLeak,rightOnly]=stereoEnergy({'helm.osc_1_pan':100});
assert(rightOnly>.1&&leftLeak<1e-8);
assert.equal(stereoEnergy({'helm.osc_1_pan':100,'helm.space':.25,'helm.stereo_width':0})[2],0);
assert(stereoEnergy({'helm.osc_1_pan':100,'helm.mono_bass':300})[2]<rightOnly*.25);
const bassInput={'jt.crossfade':0,'helm.osc_1_volume':0,'helm.direct':1,'helm.blend':1,'helm.bass_pan':100};
assert(stereoEnergy(bassInput)[1]>.1);
assert.deepEqual(stereoEnergy({...bassInput,'helm.bass_level':0}),[0,0,0]);
assert(stereoEnergy({'helm.route_1_source':1,'helm.route_1_target':50,'helm.route_1_depth':85})[2]>.01);
console.log('PASS WebAssembly hard pan, LFO, reverb to mono, mono bass and JT Live trim');
