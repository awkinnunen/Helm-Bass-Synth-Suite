// SPDX-License-Identifier: GPL-3.0-or-later
// Pure preset metadata helpers, shared by the browser and the offline checks.
const hfMetadata=(()=>{
 const levels=['Light','Medium','Heavy'];
 const features=['Stereo','Arp','Static/Follow','Wavetable','Morph','LFO 3'];
 const inputs=['MIDI','CV Gate','CV Trigger','JT Live'];
 const plain=(v,n)=>typeof v==='string'?Array.from(v.trim()).slice(0,n).join(''):'';
 const key=s=>s.normalize('NFKC').toLowerCase();
 function clean(src){
  const m=src&&typeof src==='object'?src:{};
  const tags=[],seen=new Set();
  const values=Array.isArray(m.tags)?m.tags.filter(t=>typeof t==='string').join(','):m.tags;
  for(const item of plain(values,240).split(',')){
   const t=item.trim().replace(/^#+/,'').trim();
   if(t&&!seen.has(key(t))){
    tags.push(t);seen.add(key(t));
   }
  }
  return {author:plain(m.author,80),category:plain(m.category,48),description:plain(m.description,600),
          version:plain(m.version,24),license:plain(m.license,100),tags};
 }
 // Index the effective DSP state, including the Static/Follow pattern. The
 // program-change receive channel only controls preset selection.
 const profiles=new Map();
 let limits=[1710,2430],base={},keys=[];
 function signature(p,sf,bits=0xaaaaaaaa){
  return (sf?bits>>>0:-1)+'|'+keys.map(k=>Math.fround(p[k]??base[k])).join(',');
 }
 function index(bank,live,wt,programs,id){
  profiles.clear();limits=bank.limits;base=live;
  keys=Object.keys(live).filter(k=>k!=='helm.pc_channel');
  const lookup=new Map(bank.rows.map(([id,work,p99])=>[id,{work,p99,measured:true}]));
  function add(id,p,sf,mask){
   if(lookup.has(id))profiles.set(signature(p,sf,mask),lookup.get(id));
  }
  add('live',live,true);add('wt',wt,true);
  programs.forEach((v,i)=>{
   const s=v[4],mask=s?.sfPolicy==='allS'?0:s?.sfPolicy==='allF'?0xffffffff:s?.sfMask;
   add(id(i),v[2],!!s?.sfOn,mask);
  });
 }
 function auto(p,sf,mask){
  const get=k=>Number(p['helm.'+k])||0;
  let routes=0,lfo3=false;
  const targets=new Set();
  for(let i=1;i<=8;i++){
   const k='route_'+i+'_',source=get(k+'source'),target=get(k+'target');
   if(source&&target&&get(k+'depth')){
    ++routes;targets.add(target);if(source===12)lfo3=true;
   }
  }
  const enabled=(key,id)=>!!get(key)||targets.has(id);
  const a=Math.max(0,get('osc_1_unison_voices')-1),b=Math.max(0,get('osc_2_unison_voices')-1);
  const spread=enabled('unison_width',55);
  const pan=['osc_1_pan','osc_2_pan','sub_pan','noise_pan','bass_pan'].some((k,i)=>enabled(k,50+i));
  const mode=get('mode'),arp=!!get('arp_on'),morph=mode===3?get('morph_mode'):0;
  const reverb=get('space')>0,wt=Number(get('wave1')>=11)+Number(get('wave2')>=11);
  const stereo=enabled('stereo_width',57)&&(pan||(spread&&(a+b)>0)||reverb||
   (arp&&enabled('arp_pan',56))||(get('delay_on')&&enabled('ping_pong',58)&&(get('delay_dry_wet')>0||targets.has(48))));
  const flags=[stereo,arp,!!sf,wt,morph,lfo3];
  let arm=profiles.size&&profiles.get(signature(p,sf,mask));
  if(!arm){
   // Approximation for edits. Fit from JT Live patches and single-effect
   // probes. MIDI polyphony is a heuristic allowance for up to four notes.
   const notes=mode===0?Math.max(1,Math.min(4,get('voices'))):1;
   const voice=47*get('filter_on')+48*!!get('cross')+35*!!get('osc_feedback_amount')+
    15*!!get('noise_volume')+32*(a+b)*(spread?1.15:1)+wt*32+(pan||spread?198:0);
   const work=Math.round(1066+voice+495*reverb+226*get('formant_on')+58*get('delay_on')+
    33*get('stutter_on')+19*arp+28*get('distortion_on')+120*!!morph+routes+
    (notes-1)*(180+voice*.62));
   arm={measured:false,work};
  }
  const cpu=levels[arm.work<limits[0]?0:arm.work<limits[1]?1:2];
  return {input:inputs[mode],features:features.filter((_,i)=>flags[i]),cpu,arm};
 }
 return {levels,features,inputs,clean,key,auto,index};
})();
if(typeof module!=='undefined')module.exports=hfMetadata;
