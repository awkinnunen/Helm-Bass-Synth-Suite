// SPDX-License-Identifier: GPL-3.0-or-later
// Offline calibration only. This file is never executed in the player.
const fs=require('node:fs'), makeEngine=require('../engine.js');
const html=fs.readFileSync(process.argv[2]||'Helm-Bass-Study.html','utf8');
const {wasm,ports,live,demos,presets}=JSON.parse(html.match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/)[1]);
const engine=makeEngine(new WebAssembly.Module(Buffer.from(wasm,'base64')));
const samples=Buffer.from(demos[0][1],'base64');
const input=Float32Array.from(new Int16Array(samples.buffer,samples.byteOffset,samples.length/2),x=>x/32768);
const cases=presets.map(([name,group,p])=>[name,p,false]);
const plain={...live,'helm.osc_1_pan':0,'helm.osc_2_pan':0,'helm.stereo_width':100,'helm.space':0};
for(const [name,settings] of Object.entries({
 clean:{}, reverb:{space:.3}, spread:{osc_1_pan:-20,osc_2_pan:20}, wide:{unison_width:80},
 formant:{formant_on:1}, delay:{delay_on:1}, stutter:{stutter_on:1}, arp:{arp_on:1}, distortion:{distortion_on:1},
 waveform:{morph_mode:1}, harmonic:{morph_mode:2}, wavebanks:{wave1:13,wave2:14}, nofilter:{filter_on:0},
 unison:{osc_1_unison_voices:15,osc_2_unison_voices:15}, unisonwide:{osc_1_unison_voices:15,osc_2_unison_voices:15,unison_width:80},
 midi:{mode:0,voices:1},poly:{mode:0,voices:8,release:850},polyheavy:{mode:0,voices:8,release:850,osc_1_unison_voices:15,osc_2_unison_voices:15}
}))cases.push([name,{...plain,...Object.fromEntries(Object.entries(settings).map(([k,v])=>['helm.'+k,v]))},false]);
cases.push(['Starter',live,true],['WT + LFO',{...live,'helm.wave1':13,'helm.wave2':14,'helm.mono_lfo_3_waveform':12,'helm.mono_lfo_3_sync':4,'helm.route_2_source':12,'helm.route_2_target':60,'helm.route_2_depth':42,'helm.route_3_source':12,'helm.route_3_target':61,'helm.route_3_depth':-38,'helm.cut':99,'helm.osc_1_volume':.58,'helm.osc2':.39},true]);
const series=cases.map(([name,patch,sf])=>({name,values:{...Object.fromEntries(Object.entries({...live,...patch}).map(([k,v])=>[ports[k][0],v])),1001:sf?0xaaaaaaaa:-1},ms:[]}));
function render(test){
 engine.start(test.values);
 const start=process.hrtime.bigint();
 for(let i=0;i<input.length;i+=256)engine.run(input,i,Math.min(256,input.length-i));
 return Number(process.hrtime.bigint()-start)/1e6;
}
for(let i=0;i<9;i++)render(series[i]);
let seed=123456;
const order=series.slice();
const median=list=>[...list].sort((a,b)=>a-b)[list.length>>1];
for(let r=1;r<=5;++r){
 for(let i=order.length-1;i>0;i--){
  seed=seed*16807%2147483647;
  const j=seed%(i+1);
  [order[j],order[i]]=[order[i],order[j]];
 }
 for(const test of order)test.ms.push(+render(test).toFixed(3));
 const rows=series.map(({name,ms})=>({name,ms,median:median(ms)}));
 console.log('Round',r,'of 5. Median across',presets.length,'presets in ms for',input.length/48000,'s of input:',median(rows.slice(0,presets.length).map(x=>x.median)));
 fs.writeFileSync('cpu-profile.json',JSON.stringify({platform:require('os').cpus()[0].model,version:process.version,frames:input.length,rows},null,1));
}
