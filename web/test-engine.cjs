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
