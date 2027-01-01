// SPDX-License-Identifier: GPL-3.0-or-later
const fs=require('node:fs'),assert=require('node:assert/strict'),engineFactory=require('../engine.js');
const web=fs.readFileSync(process.argv[2]||'Helm-Bass-Study.html','utf8');
const {wasm,ports,live,demos}=JSON.parse(web.match(/<script id="data" type="application\/json">(.*?)<\/script>/s)[1]);
const moduleBytes=new WebAssembly.Module(Buffer.from(wasm,'base64'));
const samples=Buffer.from(demos[0][1],'base64');
const input=Float32Array.from(new Int16Array(samples.buffer,samples.byteOffset,samples.length/2),x=>x/32768);
const numeric=p=>Object.fromEntries(Object.entries(p).map(([k,v])=>[ports[k][0],v]));
const base={...numeric(live),1001:0xaaaaaaaa};
// Compare the full offline pair at 48 kHz, excluding compilation, start-up and metering.
// Interleave the same input and settings, varying only the two WT choices and routes.
const normal=engineFactory(moduleBytes),scan=engineFactory(moduleBytes);
normal.start(base);scan.start({...base,...numeric({'helm.wave1':13,'helm.wave2':14,
 'helm.mono_lfo_3_waveform':12,'helm.mono_lfo_3_sync':4,
 'helm.route_2_source':12,'helm.route_2_target':60,'helm.route_2_depth':42,
 'helm.route_3_source':12,'helm.route_3_target':61,'helm.route_3_depth':-38})});
const clock=engine=>{
 const begin=process.hrtime.bigint();
 for(let i=0;i<input.length;i+=256)engine.run(input,i,Math.min(256,input.length-i));
 return Number(process.hrtime.bigint()-begin)/1e6;
};
const med=a=>[...a].sort((a,b)=>a-b)[Math.floor(a.length/2)];
for(let i=0;i<5;i++){clock(normal);clock(scan)}
const norms=[],scans=[];
for(let i=0;i<21;i++){
 if(i%2){norms.push(clock(normal));scans.push(clock(scan))}
 else {scans.push(clock(scan));norms.push(clock(normal))}
}
console.log('Full JT + Helm, 48 kHz, 256 frames, median ms per',input.length/48000,'seconds, classic vs two WT with Glide');
console.log(+med(norms).toFixed(3),+med(scans).toFixed(3),'ratio',+(med(scans)/med(norms)).toFixed(3),'Node',process.version,require('os').cpus()[0].model);
