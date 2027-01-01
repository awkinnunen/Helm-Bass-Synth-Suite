// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const $=id=>document.getElementById(id);
const {ports,live,presets,demos,wasm,credits}=JSON.parse($('data').textContent);
$('data').remove();
const icons={
 expand:'M5 8L12 2L19 8M5 16L12 22L19 16',shrink:'M5 2L12 8L19 2M5 22L12 16L19 22',
 inspect:'M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12M12 7v.25M11 11H12V16M10.5 16H13.5',
 play:'M6 4L20 12 6 20Z',pause:'M6 4H10V20H6ZM14 4H18V20H14Z',stop:'M5 5H19V19H5Z',
 full:'M9 4H4V9M15 4H20V9M4 15V20H9M15 20H20V15',exit:'M4 9H9V4M15 4V9H20M9 20V15H4M15 20V15H20',
 left:'M14 5L7 12l7 7',right:'M10 5l7 7-7 7',x:'M5 5L19 19M19 5L5 19',
 sound:'M3 9H7L12 5V19L7 15H3ZM16 8Q20 12 16 16M19 5Q25 12 19 19',
 download:'M12 3V15M7 10L12 15 17 10M4 15V20H20V15',
 loop:'M3 12V9Q3 6 6 6H21L17 2M21 12V15Q21 18 18 18H3L7 22',
 folder:'M2 7V5H9L11 7H21V10M2 7V19H19L22 10H5L2 19',
 wave:'M2 10V14M6 7V17M10 3V21M14 9V15M18 5V19M22 10V14',
 power:'M12 2V11M6.5 5.5A9 9 0 1 0 17.5 5.5',
 help:'M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12M9 9C9 5 16 5 15 10C14.5 12 12 11 12 14M12 17v.2',
 lines:'M4 4V20M12 4V20M20 4V20M1 9H7M9 15H15M17 7H23',
 sine:'M1 12C3 12 3 4 7 4S11 20 17 20C21 20 21 12 23 12',
 save:'M4 3H16L21 8V21H3V3ZM8 3V9H16V3M7 21V14H17V21',
 reset:'M4 10Q6 3 13 4A8 8 0 1 1 5 17M4 4V10H10'
};
const svg=(d,fill='none',view='0 0 24 24')=>'<svg aria-hidden="true" viewBox="'+view+'" fill="'+fill+'" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+d+'"/></svg>';
function icon(name){return svg(icons[name],['play','stop','pause'].includes(name)?'currentColor':'none');}
document.querySelectorAll('[data-icon]').forEach(i=>i.innerHTML=icon(i.dataset.icon));
const text=(el,t)=>{if(el.textContent!==String(t))el.textContent=t;};
const make=(type,cls,parent,t)=>{const el=document.createElement(type);if(cls)el.className=cls;if(parent)parent.append(el);if(t!=null)text(el,t);return el};
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
const RATE=48000, MAX=RATE*600;
let noteTimer;
function notify(s){clearTimeout(noteTimer);text($('toast'),s);$('toast').hidden=false;noteTimer=setTimeout(()=>$('toast').hidden=true,4100)}
function bytes(s){return Uint8Array.from(atob(s),x=>x.charCodeAt(0))}
function download(blob,name){
 const link=make('a','',document.body);
 link.href=URL.createObjectURL(blob);link.download=name.replace(/[\\/:*?"<>|]/g,'-');
 link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}
const params={...live};
setupIds();
function values(src=params){return Object.fromEntries(Object.entries(src).map(([k,v])=>[ports[k][0],v]))}
const workerURL=URL.createObjectURL(new Blob([$('worker').textContent],{type:'text/javascript'}));
const wasmBytes=bytes(wasm);
let worker,ready=false,ctx,master,analyser,wetGain,dryGain,meterBuffer,source,clipName='',view,from=0,to=0,pos=0;
let helmEnabled=true,wet=true,loop=true,playing=false,serial=0,request=0,renderWorker=null,queue=[],nextTime=0;
const graphs=createGraphs(one('.hb-fast'),$('graphs'));
gui.helm.drawGraph=graphs.draw;
const clock=n=>{const t=Math.max(0,Math.floor(n*100/RATE));return Math.floor(t/6000)+':'+String(Math.floor(t/100)%60).padStart(2,'0')+'.'+String(t%100).padStart(2,'0')};
function updateState(){
 $('play').disabled=!ready||!source;
 $('export').disabled=!ready||!source;
 $('play').innerHTML=icon(playing?'pause':'play');
 $('play').setAttribute('aria-label',playing?'Pause':'Play');
 $('loop').setAttribute('aria-pressed',loop);
 $('wet').setAttribute('aria-pressed',wet);
 text($('monitorSource'),wet?(helmEnabled?'Synth':'JT bass'):'Original');
 $('dry').setAttribute('aria-pressed',!wet);
 text($('state'),!ready?'Starting…':playing?'Playing':source?'Ready':'Open file');
}
function newWorker(){
 const w=new Worker(workerURL);
 w.postMessage({type:'init',bytes:wasmBytes});return w;
}
function boot(){
 worker?.terminate();ready=false;
 worker=newWorker();
 worker.onmessage=({data:m})=>{
   if(m.type==='ready'){ready=true;updateState();}
   if(m.type==='failure'){ready=false;halt();notify('Audio engine stopped. '+m.error);text($('state'),'Error');}
   if(m.type==='part'&&m.id===serial&&playing)schedule(m);
 };
 worker.onerror=e=>{ready=false;halt();notify(e.message||'The audio engine could not start.');};
 if(source)worker.postMessage({type:'clip',clip:source});
}
function monitor(){
 heldPeak=0;
 const v=+$('volume').value;
 text($('voltext'),v<=-48?'−∞ dB':(v>0?'+':'')+v+' dB');
 $('volume').style.setProperty('--pos',((v+48)/60*100)+'%');
 if(ctx)master.gain.setTargetAtTime(v<=-48?0:10**(v/20),ctx.currentTime,.008);
}
function pickWet(isWet){
 heldPeak=0;
 wet=isWet;updateState();
 if(ctx&&playing&&wetGain){wetGain.gain.setTargetAtTime(+wet,ctx.currentTime,.006);dryGain.gain.setTargetAtTime(+!wet,ctx.currentTime,.006)}
}
function initAudio(){
 if(!ctx){
   ctx=new AudioContext({sampleRate:RATE,latencyHint:'interactive'});
   master=ctx.createGain();
   const split=ctx.createChannelSplitter(2);
   master.connect(ctx.destination);master.connect(split);
   analyser=[ctx.createAnalyser(),ctx.createAnalyser()];
   analyser.forEach((meter,c)=>{meter.fftSize=c===0?4096:1024;split.connect(meter,c)});
   meterBuffer=new Float32Array(4096);
   const level=+$('volume').value;
   master.gain.value=level<=-48?0:10**(level/20);
 }
 // Each play or seek gets its own pair. The previous pair can fade out
 // independently, even if play resumes within the same render quantum.
 wetGain=ctx.createGain();dryGain=ctx.createGain();
 wetGain.connect(master);dryGain.connect(master);
 wetGain.gain.value=+wet;dryGain.gain.value=+!wet;
 return ctx.resume();
}
function instant(){
 if(!playing||!ctx)return {p:pos};
 let q=queue.find(c=>c.start<=ctx.currentTime&&ctx.currentTime<c.end);
 if(!q)return {p:queue.length?queue[0].at:pos};
 return {p:q.at+Math.floor((ctx.currentTime-q.start)*RATE),q};
}
function halt(where=instant().p){
 playing=false;serial++;pos=clamp(where,from,to);
 if(queue.length){
   const t=ctx.currentTime;
   for(const channel of [wetGain,dryGain]){
     const gain=channel.gain;
     const was=gain.value;
     gain.cancelScheduledValues(t);gain.setValueAtTime(was,t);
     gain.linearRampToValueAtTime(0,t+.005);
   }
   for(const q of queue)for(const node of q.nodes){
     node.onended=()=>node.disconnect();
     // Stop at zero gain. Never extend the natural end of a one-shot buffer.
     try{node.stop(t+.006)}catch{}
   }
 }
 queue=[];nextTime=0;updateState();paint();
}
function pull(){worker.postMessage({type:'pull',id:serial})}
function job(type){return {type,id:serial,helmEnabled,graphs:type==='start'&&graphs.active(),params:values(),pos,a:from,b:to,loop}}
async function play(){
 if(!ready||!source)return;
 if(playing){halt();return}
 if(pos>=to-1)pos=from;
 const id=++serial;playing=true;updateState();
 try{
   await initAudio();if(!playing||id!==serial)return;
   worker.postMessage(job('start'));paint();
   for(let i=0;i<4;i++)pull();
 }catch(e){halt();notify('Could not start browser audio. '+e.message)}
}
function seek(v){
 const again=playing;
 halt(v);if(again)play();
}
function schedule(m){
 const id=serial, n=m.left.length;
 if(!nextTime||nextTime<ctx.currentTime)nextTime=ctx.currentTime+.018;
 const entry={...m,start:nextTime,end:nextTime+n/RATE,nodes:[]};
 function add(channels,toGain){
   const buf=ctx.createBuffer(channels.length,n,RATE);
   channels.forEach((v,i)=>buf.copyToChannel(v,i));
   const node=ctx.createBufferSource();node.buffer=buf;node.connect(toGain);
   node.start(nextTime);entry.nodes.push(node);return node;
 }
 add([m.raw],dryGain);
 const node=add([m.left,m.right],wetGain);
 nextTime=entry.end;queue.push(entry);
 node.onended=()=>{
   if(id!==serial)return;
   queue=queue.filter(q=>q!==entry);
   if(!loop&&m.at+n>=to){halt(from);return;}
   if(playing){pull();if(m.last&&loop)for(let i=0;i<3;i++)pull()}
 };
}
function bounce(){
 if(!source || !ready || renderWorker)return;
 halt();$('bounce').showModal();$('progress').value=0;text($('percent'),'Rendering…');
 const w=renderWorker=newWorker();
 w.onerror=()=>{endBounce();notify('WAV export failed. Try a shorter selection.')};
 w.onmessage=({data:m})=>{
   if(w!==renderWorker)return;
   if(m.type==='progress'){$('progress').value=m.p;text($('percent'),m.p+' % · '+clock(to-from));}
   if(m.type==='failure'){endBounce();notify(m.error)}
   if(m.type==='wav'){
     download(new Blob([m.buf],{type:'audio/wav'}),clipName.replace(/\.[^.]*$/,'')+' - Helm Bass.wav');endBounce();
     if(m.over)notify('The WAV clipped. Lower the output level on '+(helmEnabled?'Helm':'JT')+' and export again.');
   }
 };
 w.postMessage({type:'clip',clip:source.slice(from,to)});
 w.postMessage({...job('render'),a:0,b:to-from,pos:0,loop:false});
}
function endBounce(){renderWorker?.terminate();renderWorker=null;$('bounce').close()}
$('bounce').oncancel=e=>{e.preventDefault();endBounce()};
$('cancel').onclick=endBounce;
$('volume').oninput=monitor;$('export').onclick=bounce;
$('play').onclick=play;$('stop').onclick=()=>halt(from);
$('loop').onclick=()=>{loop=!loop;updateState();if(playing)worker.postMessage({type:'loop',id:serial,loop})};
$('wet').onclick=()=>pickWet(true);$('dry').onclick=()=>pickWet(false);
$('helmPower').onclick=()=>{
 heldPeak=0;
 helmEnabled=!helmEnabled;
 $('helmPower').setAttribute('aria-pressed',helmEnabled);
 $('helm').classList.toggle('bypassed',!helmEnabled);
 $('helmPower').querySelector('i').classList.toggle('off',!helmEnabled);
 text($('wet'),helmEnabled?'Synth':'JT Bass');
 if(wet)text($('monitorSource'),helmEnabled?'Synth':'JT bass');
 if(playing)worker.postMessage({type:'helm',id:serial,enabled:helmEnabled});
 graphs.sync();
};
$('expandWave').onclick=()=>{
 const large=$('deck').classList.toggle('large');
 $('expandWave').innerHTML=icon(large?'shrink':'expand');
 $('expandWave').setAttribute('aria-pressed',large);
 $('expandWave').setAttribute('aria-label',large?'Collapse waveform':'Expand waveform');
};
const clips=$('clips');
function choose(audio,label){
 if(audio.length<RATE*.05||audio.length>MAX)throw Error('Choose audio between 0.05 seconds and 10 minutes long.');
 halt();source=audio;clipName=label;from=pos=0;to=source.length;
 worker.postMessage({type:'clip',clip:source});
 text($('total'),clock(to));updateState();waveData();scanRegion();paint();
}
function demo(i){
 request++;
 const [label,encoded]=demos[i], arr=new Int16Array(bytes(encoded).buffer);
 choose(Float32Array.from(arr,x=>x/32768),label);
}
demos.forEach(([label],i)=>clips.add(new Option(label,String(i))));
let own;
clips.onchange=()=>{if(clips.value==='user'){request++;choose(own.data,own.name)}else demo(+clips.value)};
async function openFile(file){
 if(!file || renderWorker)return;
 const token=++request;halt();text($('state'),'Reading file…');
 try {
   if(file.size>500e6)throw Error('The file is too large.');
   const decode=new OfflineAudioContext(1,1,RATE);
   const sound=await decode.decodeAudioData(await file.arrayBuffer());
   if(token!==request)return;
   if(sound.length>MAX)throw Error('Choose a file up to 10 minutes long.');
   const audio=new Float32Array(sound.length);
   for(let c=0;c<sound.numberOfChannels;c++){
     const v=sound.getChannelData(c);
     for(let i=0;i<v.length;i++)audio[i]+=v[i]/sound.numberOfChannels;
   }
   for(let i=0;i<audio.length;i++)audio[i]=Number.isFinite(audio[i])?clamp(audio[i],-1,1):0;
   choose(audio,file.name);
   own={data:audio,name:file.name};
   if(clips.length>demos.length)clips.remove(demos.length);
   clips.add(new Option(file.name,'user'));clips.value='user';
 }catch(e){if(token===request){updateState();notify(e.name==='EncodingError'?'Could not open this audio. Try a WAV file.':e.message)}}
}
$('open').onclick=()=>$('file').click();
$('file').onchange=e=>{openFile(e.target.files[0]);e.target.value=''};
let depth=0;
window.addEventListener('dragenter',e=>{if(e.dataTransfer.types.includes('Files')&&!document.querySelector('dialog[open]')){depth++;$('drop').hidden=false}});
window.addEventListener('dragleave',()=>{if(--depth<=0){depth=0;$('drop').hidden=true}});
window.addEventListener('dragover',e=>e.preventDefault());
window.addEventListener('drop',e=>{e.preventDefault();depth=0;$('drop').hidden=true;if(!document.querySelector('dialog[open]'))openFile(e.dataTransfer.files[0])});

// Cache the full-resolution peak envelope once per viewport size.
const wave=$('wave'), g=wave.getContext('2d');
const percent=p=>source?100*p/source.length+'%':'0%';
function waveData(){
 if(!source)return;
 const scale=Math.min(3,window.devicePixelRatio||1);
 wave.width=Math.round(wave.clientWidth*scale);wave.height=Math.round(wave.clientHeight*scale);
 const w=wave.width, h=wave.height, min=new Float32Array(w), max=new Float32Array(w);
 let peak=.02;
 for(let x=0;x<w;x++){
   const start=Math.floor(x*source.length/w),end=Math.max(start+1,Math.floor((x+1)*source.length/w));
   let lo=0,hi=0;
   for(let j=start;j<end;j++){lo=Math.min(lo,source[j]);hi=Math.max(hi,source[j])}
   min[x]=lo;max[x]=hi;peak=Math.max(peak,-lo,hi);
 }
 view={w,h,min,max,peak,scale};
}
function drawWave(){
 if(!view||!view.w)return;
 const {w,h:height,min,max,peak,scale:s}=view,ruler=Math.round(16*s);
 const h=height-(showNotes?Math.round(19*s):0),mid=(h+ruler)/2;
 const a=w*from/source.length,b=w*to/source.length;
 g.clearRect(0,0,w,height);g.fillStyle='#102523';g.fillRect(a,ruler,b-a,h-ruler);
 g.fillStyle='#243338';g.fillRect(0,ruler,w,s);
 const len=source.length/RATE, seconds=len*80*s/w;
 const unit=10**Math.floor(Math.log10(seconds));
 const spacing=[1,2,2.5,5,10].find(n=>unit*n>=seconds)*unit;
 g.font=Math.round(10*s)+'px monospace';g.textAlign='left';
 for(let i=0;i*spacing/4<len;i++){
   const t=i*spacing/4,x=Math.round(t*w/len);
   g.fillStyle=i%4?'#ffffff08':'#ffffff14';g.fillRect(x,ruler,Math.max(1,s*.6),h-ruler);
   if(i%4===0){
     g.fillStyle='#8ba29f';
     g.fillText(t<60?(+t.toFixed(3))+'s':clock(Math.round(t*RATE)).slice(0,-3),x+6*s,ruler-4*s);
   }
 }
 g.fillStyle='#a1ead72b';
 for(let i=1;i<4;i++)g.fillRect(0,ruler+(h-ruler)*i/4,w,i===2?s:s*.4);
 const grad=g.createLinearGradient(0,ruler,0,h);
 grad.addColorStop(0,'#a2ffe2');grad.addColorStop(.5,'#58e1bd');grad.addColorStop(1,'#31997f');
 const gain=(h-ruler)*.454/peak;
 for(let x=0;x<w;x++){
   g.fillStyle=x<a||x>b?'#3e5458':grad;
   g.fillRect(x,mid-gain*max[x],1,Math.max(s,(max[x]-min[x])*gain));
 }
 if(showNotes&&scan&&scan.a===from&&scan.b===to)drawNotes(s,w,h,height);
 $('in').style.left=percent(from);$('out').style.left=percent(to);
 const all=from===0&&to===source.length;
 text($('region'),all?'Full track':clock(from)+' – '+clock(to)+'  ·  '+clock(to-from));
 $('clear').hidden=all;
}
new ResizeObserver(()=>{waveData();drawWave()}).observe(wave);
const minRegion=()=>Math.min(source.length,Math.round(RATE*.06));
function clearRegion(){
 from=0;to=source.length;scanRegion();seek(instant().p);
}
$('clear').onclick=clearRegion;
wave.ondblclick=clearRegion;
function position(x){
 const r=wave.getBoundingClientRect();return Math.round(clamp((x-r.left)/r.width,0,1)*source.length);
}
for(const el of [wave,$('in'),$('out')]){
 el.onpointerdown=e=>{
   if(!source||e.button!==0||!e.isPrimary)return;
   e.preventDefault();el.setPointerCapture(e.pointerId);
   const id=el.id, origin=position(e.clientX),again=playing,prev=[from,to,instant().p];
   let moved=false;
   el.onpointermove=me=>{
     if(me.pointerId!==e.pointerId||(!moved&&Math.abs(me.clientX-e.clientX)<3))return;
     if(!moved)halt();
     moved=true;
     const p=position(me.clientX),limit=minRegion();
     if(id==='in')from=Math.min(p,to-limit);
     else if(id==='out')to=Math.max(p,from+limit);
     else{
       from=Math.min(p,origin,source.length-limit);
       to=Math.max(from+limit,p,origin);
     }
     pos=from;drawWave();paint();
   };
   el.onpointerup=el.onpointercancel=up=>{
     el.onpointermove=el.onpointerup=el.onpointercancel=null;
     if(up.type==='pointercancel'){if(moved){[from,to,pos]=prev;drawWave();paint();if(again)play()}return}
     if(moved){scanRegion();if(again)play()}
     else if(id==='wave')seek(clamp(origin,from,to-1));
   };
 };
 el.onkeydown=e=>{
   if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
   e.preventDefault();
   const delta=(e.key==='ArrowRight'?1:-1)*RATE*(e.shiftKey?.01:.1);
   const at=v=>e.key==='Home'?0:e.key==='End'?source.length:v+delta;
   if(el===wave){seek(clamp(at(instant().p),from,to-1));return}
   if(el.id==='in')from=clamp(at(from),0,to-minRegion());
   else to=clamp(at(to),from+minRegion(),source.length);
   scanRegion();seek(from);
 };
}
const notes=['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'];
let anim=0;
const bars=[...$('meter').children];
let heldPeak=0,peakExpiry=0;
function showPeak(peak){
 const now=performance.now();
 if(!playing||peak>=heldPeak||now>=peakExpiry){
   heldPeak=peak;peakExpiry=now+350;
   const db=20*Math.log10(peak);
   text($('monitorPeak'),db<=-120?'−∞ dB':db.toFixed(1)+' dB');
   $('monitorPeak').classList.toggle('hot',db>=0);
 }
}
function paint(){
 const {p,q}=instant();
 $('playhead').style.left=percent(p);text($('now'),clock(p));
 wave.setAttribute('aria-valuenow',source?Math.round(p*100/source.length):0);
 wave.setAttribute('aria-valuetext',clock(p));
 updateMeters(q,p);
 graphs.paint(q,p);
 if(!playing)graphs.scope(null);
 let loudest=0;
 for(let c=0;c<bars.length;c++){
   let peak=0;
   if(playing&&analyser){
     analyser[c].getFloatTimeDomainData(meterBuffer);
     // Keep the existing 1024-sample meter window. The scope also reads
     // earlier samples from the same analyser to find a stable zero crossing.
     const end=analyser[c].fftSize;
     for(let i=end-1024;i<end;i++)peak=Math.max(peak,Math.abs(meterBuffer[i]));
     if(c===0)graphs.scope(meterBuffer);
   }
   loudest=Math.max(loudest,peak);
   bars[c].style.clipPath='inset(0 '+(100-100*clamp(1+20*Math.log10(peak)/54,0,1))+'% 0 0)';
 }
 showPeak(loudest);
 if(playing&&!anim)anim=requestAnimationFrame(()=>{anim=0;paint()});
}

function clean(key,v){
 const [,,a,b,,,integer]=ports[key];
 return clamp(integer?Math.round(v):v,a,b);
}
function sendChanges(src){
 if(playing)worker.postMessage({type:'controls',id:serial,values:values(src)});
}
function affectsTracking(key){
 return key.startsWith('jt.') || (params['jt.legato'] && params['jt.legato_sync'] &&
    ['helm.beats_per_minute','helm.host_bpm','helm.clock_source'].includes(key));
}
function change(key,value){
 if(!Number.isFinite(value))return;
 const v=clean(key,value);
 if(params[key]===v)return;
 params[key]=v;paintControl(key);sendChanges({[key]:v});
 if(affectsTracking(key))scanRegion(180);
 markChanges();
}
// Only named settings are stored. No file names or input samples go into storage.
const storageKey='helm-bass-web.bank.v1',picker=$('presets');
let custom=[],current={...live},imported;
function validate(input){
 if(!input||typeof input.name!=='string'||!input.name.trim()||input.name.length>64||!input.params)throw Error('Missing preset data.');
 const result={};
 for(const k of Object.keys(ports)){
   // Patches saved before the mixer keep their original centre image.
   const optional=k==='jt.tie'||k==='jt.legato'||k.startsWith('jt.legato_')||k.startsWith('helm.route_')||k.startsWith('helm.formant_')||
     /^helm\.(osc_[12]_pan|sub_pan|noise_pan|bass_pan|bass_level|unison_width|arp_pan|stereo_width|ping_pong|mono_bass)$/.test(k);
   const v=optional && !(k in input.params) ? ports[k][4] : input.params[k];
   if(!Number.isFinite(v))throw Error('Check the preset value for '+k);
   result[k]=k==='jt.release'?0:clean(k,v);
 }
 return {name:input.name.trim(),params:result};
}
try{custom=JSON.parse(localStorage.getItem(storageKey)||'[]').map(validate)}catch{}
function persist(newList){
 try{localStorage.setItem(storageKey,JSON.stringify(newList));custom=newList;return true}
 catch{alert('Browser storage is unavailable. Export the settings as JSON.');return false}
}
function rebuildPicker(){
 picker.replaceChildren();
 const empty=new Option('Choose preset','');empty.disabled=true;picker.add(empty);
 picker.add(new Option('Live Blend · Morph','live'));
 const groups=new Map();
 function add(name,id,label){
   if(!groups.has(label)){
     const group=make('optgroup','',picker);group.label=label;groups.set(label,group);
   }
   groups.get(label).append(new Option(name,id));
 }
 custom.forEach((v,i)=>add(v.name,'user'+i,'My presets'));
 if(imported)add(imported.name,'imported','Imported');
 presets.forEach(([name,group],i)=>add(name,programId(i),group));
}
function markChanges(){
 const changed=Object.keys(params).some(k=>params[k]!==current[k]);
 picker.parentElement.classList.toggle('changed',changed);
 $('revert').disabled=!changed;
}
function loadPreset(id,revert=false){
 if(!revert){
   picker.value=id;
   if(id==='live')current={...live};
   else if(id==='imported')current={...imported.params};
   else if(id.startsWith('user'))current={...custom[Number(id.slice(4))].params};
   else current={...params,...presets[programIndex(id)][2]};
 }
 const rescan=Object.keys(params).some(k=>affectsTracking(k)&&params[k]!==current[k]);
 Object.assign(params,current);
 if(rescan)scanRegion(80);
 sendChanges(params);refreshPanels();markChanges();
}
picker.onchange=()=>{if(!syncSelection)loadPreset(picker.value)};
$('revert').onclick=()=>loadPreset(picker.value,true);
const nameBox=$('pname');
function inBank(){
 $('del').disabled=!custom.some(v=>v.name===nameBox.value.trim());
}
$('save').onclick=()=>{
 nameBox.value=picker.selectedOptions[0].textContent.slice(0,64);
 inBank();$('bank').showModal();nameBox.select();
};
nameBox.oninput=inBank;
$('bankform').onsubmit=e=>{
 e.preventDefault();
 const name=nameBox.value.trim();if(!name){nameBox.focus();return}
 const i=custom.findIndex(v=>v.name===name);
 if(i>=0&&!confirm('Replace preset “'+name+'”?'))return;
 const next=custom.slice(),index=i<0?custom.length:i;
 next[index]={name,params:{...params}};
 if(!persist(next))return;
 rebuildPicker();loadPreset('user'+index);followPicker();$('bank').close();notify('Preset saved · '+name);
};
$('del').onclick=()=>{
 const name=nameBox.value.trim(),index=custom.findIndex(v=>v.name===name);
 if(index<0||!confirm('Delete preset “'+name+'”?'))return;
 const selected=picker.value;
 if(!persist(custom.filter((_,i)=>i!==index)))return;
 rebuildPicker();
 if(selected==='user'+index)loadPreset('live');
 else picker.value=selected.startsWith('user')&&+selected.slice(4)>index?'user'+(+selected.slice(4)-1):selected;
 followPicker();$('bank').close();notify('Preset deleted');
};
$('savefile').onclick=()=>{
 const name=nameBox.value.trim()||'Helm Bass';
 download(new Blob([JSON.stringify({format:'helm-bass-web-1',name,params},null,2)],{type:'application/json'}),name+'.json');
};
$('loadfile').onclick=()=>$('presetfile').click();
$('presetfile').onchange=async e=>{
 const file=e.target.files[0];e.target.value='';if(!file)return;
 try{
   if(file.size>500000)throw Error();
   const data=JSON.parse(await file.text());
   if(data.format!=='helm-bass-web-1')throw Error();
   imported=validate(data);rebuildPicker();loadPreset('imported');followPicker();$('bank').close();
 }catch{alert('This file is not a Helm Bass Web preset.')}
};
$('help').onclick=()=>$('info').showModal();
text($('credits'),credits);
document.querySelectorAll('dialog .close').forEach(button=>button.onclick=()=>button.closest('dialog').close());
$('full').onclick=async()=>{
 try{
   if(document.fullscreenElement)await document.exitFullscreen();
   else await document.documentElement.requestFullscreen();
 }catch{notify('Full screen is unavailable in this browser.')}
};
document.onfullscreenchange=()=>{
 const full=!!document.fullscreenElement;
 $('full').innerHTML=icon(full?'exit':'full');
 $('full').setAttribute('aria-label',full?'Exit full screen':'Full screen');
};
if(!document.fullscreenEnabled)$('full').hidden=true;
document.addEventListener('keydown',e=>{
 if(e.ctrlKey||e.altKey||e.metaKey||e.repeat||document.querySelector('dialog[open]')||e.target.matches('input,select,textarea,[contenteditable=true]')||inspecting)return;
 switch(e.key.toLowerCase()){
 case ' ':if(e.target.matches('button:focus-visible')&&e.target!==$('play'))return;e.preventDefault();play();break;
 case 'a':pickWet(false);break;
 case 'b':pickWet(true);break;
 case 'l':$('loop').click();break;
 }
});

// Scan only after edits settle so the interactive renderer always has priority.
let scanWorker,scan,scanTimer,showNotes=true;
const marks=$('marks');
function scanRegion(delay=0){
 clearTimeout(scanTimer);scanWorker?.terminate();scanWorker=null;scan=null;
 if(!source)return;
 drawWave();
 text(marks.lastElementChild,showNotes?'JT · …':'Show JT');
 if(!showNotes)return;
 const a=from,b=to;
 scanTimer=setTimeout(()=>{
   const w=scanWorker=newWorker();
   function finish(){w.terminate();if(w===scanWorker)scanWorker=null}
   function fail(){if(w===scanWorker)text(marks.lastElementChild,'JT · error');finish()}
   w.onerror=fail;
   w.onmessage=({data:m})=>{
     if(w!==scanWorker)return;
     if(m.type==='failure')fail();
     if(m.type!=='scan')return;
     scan={a,b,hits:m.hits,spans:m.spans};
     const n=scan.hits.length;
     text(marks.lastElementChild,'JT · '+n+(n===1?' trigger':' triggers'));
     drawWave();finish();
   };
   const clip=source.slice(a,b);
   w.postMessage({type:'clip',clip},[clip.buffer]);
   w.postMessage({...job('scan'),a:0,b:b-a,pos:0,loop:false});
 },delay);
}
marks.onclick=()=>{showNotes=!showNotes;marks.setAttribute('aria-pressed',showNotes);scanRegion()};
function drawNotes(s,w,top,h){
 const x=t=>Math.floor(w*(t+scan.a)/source.length);
 g.font=Math.round(10*s)+'px monospace';g.textAlign='center';
 let prev=-Infinity;
 for(const [a,b,n] of scan.spans){
   const start=x(a),end=x(b),len=end-start;
   g.fillStyle=n%2?'#203334':'#1c3031';
   g.fillRect(start,top+2*s,Math.max(1,len-s),h-top-4*s);
   if(len>17*s&&start>=prev){
     const label=notes[n%12]+(Math.floor(n/12)-1);
     if(len<g.measureText(label).width+3*s)continue;
     g.fillStyle='#abe6d4';g.fillText(label,(start+end)/2,h-6*s);prev=end;
   }
 }
 g.fillStyle='#f8b275';
 for(const t of scan.hits)g.fillRect(x(t),top+2*s,Math.max(1,1.5*s),h-top-4*s);
}
rebuildPicker();picker.value='live';initPanels();installHints();loadPreset('live');monitor();boot();demo(0);updateState();
