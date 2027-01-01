function (event, api) {
    "use strict";
    var state = event.data;
    if (event.type === "change") {
        if (event.uri==="urn:helm-bass:mod-dwarf:live-fast#graphs" && state.receive) state.receive(event.value);
        if (state.update && event.symbol) state.update(event.symbol, event.value);
        return;
    }
    if (event.type !== "start") return;
    var root = event.icon.find(".hb-fast")[0];
    if (!root) return;
// SPDX-License-Identifier: GPL-3.0-or-later
// Read-only meter bridge. Each packet travels with the audio it describes.
// Keep the original MOD panel as the owner of the controls and page layout.
function createGraphs(root,button,native){
 'use strict';
 const motion=matchMedia('(prefers-reduced-motion: reduce)');
 // LFO 3 is schematic. The live telemetry packet keeps its original size.
 const envelopes={amp:0,fil:2,mod:4}, lfos={mono_lfo_1:6,mono_lfo_2:8,poly_lfo:10,mono_lfo_3:null};
 const tables=JSON.parse(root.querySelector('.hb-waves')?.dataset.curves||'[]');
 const kinds=new Set(['wave1','wave2','filter','morphPath','pattern','fade','env',
                      ...Object.keys(envelopes),...Object.keys(lfos)]);
 const pages=new Map(), plots=new Map();
 const dials=root.querySelectorAll('.hb-step-grid > .hb-row .hb-dial');
 const columns=[...root.querySelectorAll('.hb-matrix-titles b')].slice(1);
 const sources=[7,9,11,5,13];
 let enabled=!motion.matches, manual=false, v, frame=null, jtEnv=0, step=-1, lastPage='';
 let voiced=false;
 const releaseLevels=[0,0,0,0,0,0];
 const active=()=>enabled && (!!native || helmEnabled) && !document.hidden;
 const unit=x=>Math.max(0,Math.min(x,1));
 const pitch=midi=>440*2**((midi-69)/12);
 const minHz=20, maxHz=20000;
 const warp=hz=>Math.tan(Math.PI*hz/48000);
 const grid=Float64Array.from({length:193},(_,i)=>warp(minHz*(maxHz/minHz)**(i/192)));
 const level=x=>.5+.5*x;

 // Analytic cycle for the reference curve, matching mopo::Wave::wave.
 function wave(type,t){
   t=Math.min(t,.9999999);
   if(type===0)return Math.sin(t*2*Math.PI);
   if(type===1)return Math.abs(2-4*((t+.75)%1))-1;
   if(type===2)return t<.5?1:-1;
   if(type===3)return 1-2*t;
   if(type===4)return 2*t-1;
   const n=[3,4,8,3,5,9][type-5];
   if(type<8)return 2*Math.floor(t*n)/(n-1)-1;
   let y=0;
   for(let i=0;i<n-1;i++)y+=(t+.75+i/(2*(n-1)))%1<.5?1:-1;
   return y/(n-1);
 }

 // Work in panel pixels. The backing buffer is also sharp in full screen.
 function plot(canvas){
   const id=canvas.dataset.plot, ctx=canvas.getContext('2d');
   const color=getComputedStyle(canvas).getPropertyValue('--accent').trim();
   const w=canvas.clientWidth,h=canvas.clientHeight, pad=h<45?4:h>90?12:7;
   canvas.width=w*3;canvas.height=h*3;
   ctx.scale(3,3);
   ctx.lineJoin='round';ctx.lineCap='round';
   const X=t=>t*w, Y=y=>h-pad-unit(y)*(h-2*pad);
   const fill=ctx.createLinearGradient(0,0,0,h);
   fill.addColorStop(0,color+'41');fill.addColorStop(1,color+'08');
   const history=[];
   function stroke(alpha,width,ink=color,dash=false){
     ctx.globalAlpha=alpha;ctx.strokeStyle=ink;ctx.lineWidth=width;
     if(dash)ctx.setLineDash([3,3]);
     ctx.stroke();
     if(dash)ctx.setLineDash([]);
     ctx.globalAlpha=1;
   }
   function line(t,y,u,z,alpha=.27,dash=false){
     ctx.beginPath();ctx.moveTo(X(t),Y(y));ctx.lineTo(X(u),Y(z));
     stroke(alpha,.9,color,dash);
   }
   function band(a,b,alpha){
     ctx.fillStyle=color;ctx.globalAlpha=alpha;
     ctx.fillRect(X(a),0,X(b-a),h);ctx.globalAlpha=1;
   }
   function path(fn,count,reference=false,base=0){
     ctx.beginPath();
     for(let i=0;i<=count;i++)ctx.lineTo(X(i/count),Y(fn(i/count,i)));
     if(reference){stroke(.52,1.15,'#afc4ce',true);return}
     stroke(1,h<45?1.45:1.75);
     ctx.lineTo(w,Y(base));ctx.lineTo(0,Y(base));ctx.closePath();
     ctx.fillStyle=fill;ctx.fill();
   }
   function dot(t,y,guide=true){
     const x=Math.max(4,Math.min(w-4,X(t))),z=Y(y);
     if(guide)line(x/w,0,x/w,1,.42);
     const r=h<45?2.45:3.15;
     ctx.beginPath();ctx.arc(x,z,r+3.1,0,2*Math.PI);
     ctx.fillStyle=color+'38';ctx.fill();
     ctx.beginPath();ctx.arc(x,z,r,0,2*Math.PI);
     ctx.fillStyle='#f6ffff';ctx.fill();stroke(1,1.25);
   }
   function label(text){
     ctx.font='bold 10px "DejaVu Sans Mono",monospace';
     const length=ctx.measureText(text).width;
     ctx.fillStyle='#121922e6';ctx.fillRect(w-length-10,3,length+8,13);
     ctx.fillStyle=color;ctx.fillText(text,w-length-6,13);
   }
   function oscillator(voice){
     const n=id==='wave1'?0:1, live=voice && frame[18+n], offset=20+128*n;
     line(0,.5,1,.5,.21);
     const type=Math.round(v[id]);
     const bank=tables[type-11];
     if(bank){
       const position=7*unit(v['wt_'+(n+1)+'_position']??.5);
       const k=Math.min(6,Math.floor(position)), a=bank[k], b=bank[k+1];
       path((t,i)=>{
         const j=i&127;
         return level(.86*(a[j]+(position-k)*(b[j]-a[j]))/128);
       },128,live,.5);
     }else path(t=>level(.86*wave(type,t)),192,live,.5);
     if(live){
       // The two unison mixes can pass unity. Leave headroom for strong peaks.
       let peak=1.16;
       for(let i=0;i<128;i++)peak=Math.max(peak,Math.abs(frame[offset+i]));
       path((t,i)=>level(frame[offset+i]/peak),127,false,.5);
     }
   }
   // Steady-state small-signal response of Helm's state variable filter.
   // The drive and inter-stage saturation are deliberately not modelled.
   function filter(voice){
     const live=voice && frame[15]>0;
     const base=pitch(v.cut), db=x=>unit((x+42)/68);
     if(!v.filter_on){line(0,db(0),1,db(0),.8);return}
     line(0,db(0),1,db(0),.27);
     function curve(hz,res,reference){
       const cascade=v.filter_style===1, b=v.filter_blend;
       let lp=Math.sqrt(unit(1-b)),bp=Math.sqrt(unit(1-Math.abs(b-1))),hp=Math.sqrt(unit(b-1));
       let k=2**((1-5*res)/(cascade?2:1)),g=warp(Math.min(hz,23999));
       if(v.filter_style===2){
         const gain=10**((48*res-24)/40);
         const shelf=v.filter_shelf;
         k=shelf===1?1/gain:1;
         bp=gain;lp=shelf===0?gain*gain:1;hp=shelf===2?gain*gain:1;
         g*=gain**((shelf-1)/2);
       }
       function response(f){
         const r=(f/g)**2;
         const power=((lp-hp*r)**2+bp*bp*r)/((1-r)**2+k*k*r);
         return db((cascade?20:10)*Math.log10(Math.max(1e-8,power)));
       }
       path((t,i)=>response(grid[i]),grid.length-1,reference);
       if(!reference){
         const x=unit(Math.log(hz/minHz)/Math.log(maxHz/minHz));
         if(live)dot(x,response(warp(Math.min(hz,23999))));
         else line(x,0,x,1,.32,true);
         label(hz>=1000?(hz/1000).toFixed(2)+' kHz':Math.round(hz)+' Hz');
       }
     }
     curve(base,v.res,live);
     if(live)curve(frame[15],frame[16],false);
   }
   function adsr(voice){
     const i=envelopes[id],amp=id==='amp',mod=id==='mod';
     const a=amp?v.attack:v[id+'_attack'],d=mod?v.mod_decay:amp?v.amp_decay:v.decay;
     const s=v[id+'_sustain'],r=amp?v.release:v[id+'_release'];
     // Compress long times, leaving a visible sustain segment and fast attacks.
     const width=ms=>.11+Math.sqrt(ms*.001);
     const sum=width(a)+width(d)+width(r)+1.2;
     const A=width(a)/sum,D=A+width(d)/sum,R=1-width(r)/sum;
     const decay=t=>256**(-t);
     const elapsed=y=>unit(-Math.log(Math.max(y,1/256))/Math.log(256));
     const curve=t=>t<A?t/A:t<D?s+(1-s)*decay((t-A)/(D-A)):t<R?s:s*decay((t-R)/(1-R));
     for(const x of [A,D,R])line(x,0,x,1,.28,true);
     let x,y;
     if(voice){
       const state=frame[i];
       y=unit(frame[i+1]);
       // Infer progress from Helm's actual level, including early releases.
       if(state===0)x=A*y;
       else if(state===1)x=s>=.9999||Math.abs(s-y)<.004?(R+D)/2:A+(D-A)*elapsed((y-s)/(1-s));
       else x=R+(1-R)*elapsed(y/Math.max(.0001,releaseLevels[i],y));
       const start=state===0?0:state===1?(x<D?A:D):R;
       const end=state===0?A:state===1?(x<D?D:R):1;
       band(start,end,.065);
     }
     if(voice&&frame[i]===2&&Math.abs(releaseLevels[i]-s)>.025){
       // A short note may be released before reaching the sustain level.
       path(curve,256,true);
       path(t=>t<R?curve(t):releaseLevels[i]*decay((t-R)/(1-R)),256);
     }else path(curve,256);
     if(voice)dot(x,y);
   }
   function lfo(voice){
     const i=lfos[id], kind=v[id+'_waveform'], depth=v[id+'_amplitude'];
     const live=i!==null && frame && (i!==10||voice);
     line(0,.5,1,.5);
     if(kind>=11){
       if(!live){
         history.length=0;
         if(i===null || canvas.closest('.hb-sources')){
           // A schematic preview until the first random signal arrives.
           const levels=[-.5,.6,-.25,.25,-.8,.7];
           path(t=>{
             const z=t*5,i=Math.min(4,Math.floor(z));
             return level(depth*(kind===11?levels[i]:levels[i]+(levels[i+1]-levels[i])*(z-i)));
           },100,true);
         }
         return;
       }
       history.push(level(frame[i+1]));
       if(history.length>90)history.shift();
       ctx.beginPath();
       for(let j=0;j<history.length;j++)ctx.lineTo(X(1-(history.length-j)/90),Y(history[j]));
       stroke(1,1.7);
       dot(1,level(frame[i+1]),false);
       return;
     }
     history.length=0;
     path(t=>level(depth*wave(kind,t)),192,false,.5);
     if(live){
       const phase=unit(frame[i]);
       band(0,phase,.055);
       dot(phase,level(frame[i+1]));
     }
   }
   function pattern(){
     const count=v.num_steps;
     const current=frame?Math.floor(frame[12]):-1;
     if(current>=0&&current<count)band(current/count,(current+1)/count,.19);
     line(0,.5,1,.5);
     ctx.beginPath();
     for(let i=0;i<count;i++){
       const y=Y(level(v['step_seq_'+String(i).padStart(2,'0')]));
       ctx.lineTo(X(i/count),y);ctx.lineTo(X((i+1)/count),y);
     }
     stroke(1,1.8);
     if(current>=0&&current<count)dot((current+.5)/count,level(frame[13]),false);
   }
   function redraw(){
     ctx.clearRect(0,0,w,h);
     const voice=voiced;
     if(id in lfos)lfo(voice);
     else if(id in envelopes)adsr(voice);
     else if(id==='wave1'||id==='wave2')oscillator(voice);
     else if(id==='filter')filter(voice);
     else if(id==='pattern')pattern();
     else if(id==='morphPath'){
       path(x=>{
         const t=v.morph_time>0?Math.min(1,x*1.25):1;
         return .01*(v.morph_start+(v.morph_amount-v.morph_start)*(t+v.morph_curve*t*(1-t)));
       },128);
       if(voice&&v.mode===3&&v.morph_mode&&frame[276]>=0)dot(.8*frame[277],frame[276]*.01);
     }else if(id==='env'){
       const fn=t=>1-v.env_amp*(1-t);
       path(fn,1);
       if(frame&&v.mode===3)dot(jtEnv,fn(jtEnv));
     }else if(id==='fade'){
       path(x=>{
         const t=v.fade>0?unit((x-.12)*63/v.fade):+(x>=.12);
         return 1-(1-v.blend)*t*t*(3-2*t);
       },180);
       if(frame&&v.mode===3)dot(1,1-frame[17],false);
     }
   }
   return {redraw,history,w,h};
 }
 function draw(canvas,values){
   if(!kinds.has(canvas.dataset.plot))return false;
   v=values;
   let chart=plots.get(canvas);
   if(!chart || chart.w!==canvas.clientWidth || chart.h!==canvas.clientHeight){
     if(!canvas.clientWidth||!canvas.clientHeight)return false;
     chart=plot(canvas);plots.set(canvas,chart);
     const page=canvas.closest('.hb-sources')?'sources':root.dataset.view;
     if(!pages.has(page))pages.set(page,new Set());
     pages.get(page).add(canvas);
   }
   chart.redraw();
   return true;
 }
 function indicators(page){
   const current=frame&&page==='steps'&&frame[12]<v.num_steps?Math.floor(frame[12]):-1;
   if(current!==step){
     dials[step]?.classList.remove('hb-playing');step=current;
     dials[step]?.classList.add('hb-playing');
   }
   if(page==='matrix'||lastPage==='matrix'){
     columns.forEach((b,i)=>{
       const signal=frame&&page==='matrix'&&(voiced||i<2||i===4)?frame[sources[i]]:0;
       const amount=Math.max(-44,Math.min(44,Math.round(signal*44)));
       b.style.setProperty('--from',50+Math.min(0,amount)+'%');
       b.style.setProperty('--amount',Math.abs(amount)+'%');
       b.style.setProperty('--bar',amount<0?'#ffac63':'#48e3ce');
     });
   }
   lastPage=page;
 }
 function paint(q,p){
   const data=active()&&q?.display;
   if(!data&&!frame)return;
   const page=root.dataset.view;
   if(data){
     // The worker is ahead of the sound card. Use the same audio clock as
     // the playhead, including partial packets at loop and seek boundaries.
     const index=native?0:currentReading(q,p);
     if(index<0)return;
     const size=278, offset=Math.min(data.length-size,index*size);
     const next=data.subarray(offset,offset+size);
     for(const i of [0,2,4]){
       if(next[i]===2 && frame?.[i]!==2)releaseLevels[i]=Math.max(next[i+1],frame?.[i+1]||0);
     }
     frame=next;
     jtEnv=unit(q.env);
     if(!native)gui.helm.update('morph_monitor',frame[276]);
   }else frame=null;
   // The voice pool may retain an inaudible releasing voice for many blocks.
   voiced=!!frame && frame[14]>0 && frame[1]>.0001 && (q.peak>1e-5 || jtEnv>.002);
   if(!frame||page!==lastPage)for(const plot of plots.values())plot.history.length=0;
   indicators(page);
   for(const canvas of pages.get(page)||[])plots.get(canvas).redraw();
   if(page!=='presets')for(const canvas of pages.get('sources')||[])plots.get(canvas).redraw();
 }
 // Live monitor after the A/B switch and master gain. Trigger the trace at
 // the strongest rising crossing within the preceding 40 ms of bass audio.
 const display=native?native.canvas:$('scope'),c=display.getContext('2d');
 let visible=false,drawn=false;
 new ResizeObserver(([entry])=>{visible=entry.contentRect.width>40}).observe(display);
 function scope(buffer){
   if(drawn)c.clearRect(0,0,display.width,display.height);
   drawn=false;
   if(!buffer||!visible||!enabled||document.hidden)return;
   if(native){
     const h=display.height/2;
     c.beginPath();
     for(let i=0;i<buffer.length;i++)c.lineTo(display.width*i/(buffer.length-1),h-.9*h*buffer[i]);
     c.strokeStyle='#68e0bce6';c.lineWidth=3.6;c.lineJoin='round';c.stroke();drawn=true;
     return;
   }
   const count=1920;
   let start=buffer.length-count, strength=0;
   for(let j=start;j>buffer.length-2*count;j--){
     if(buffer[j-1]<=0&&buffer[j]>0){
       const rise=buffer[j+64]-buffer[j-64];
       if(rise>strength){start=j;strength=rise}
     }
   }
   let peak=.065;
   for(let i=0;i<count;i++)peak=Math.max(peak,Math.abs(buffer[start+i]));
   const h=display.height/2;
   c.beginPath();
   for(let i=0;i<count;i+=4)c.lineTo(display.width*i/count,h-.9*h*buffer[start+i]/peak);
   c.strokeStyle=wet?'#68e0bce6':'#b4c6d9';
   c.lineWidth=3.6;c.lineJoin='round';c.stroke();drawn=true;
 }
 function sync(){
   button.setAttribute('aria-pressed',String(enabled));
   if(!active())paint(null,0);
   if(!enabled||document.hidden)scope(null);
   if(!native&&playing)worker.postMessage({type:'graphs',id:serial,enabled:active()});
 }
 button.setAttribute('aria-pressed',String(enabled));
 button.onclick=()=>{manual=true;enabled=!enabled;sync()};
 if(!native)motion.addEventListener('change',()=>{if(!manual){enabled=!motion.matches;sync()}});
 if(!native)document.addEventListener('visibilitychange',sync);
 return {draw,paint,active,scope,sync};
}

// SPDX-License-Identifier: GPL-3.0-or-later
// MOD sends a decoded atom:Vector with each read-only patch:Set.
// The browser never has to poll the host or write to a pedalboard.
function attachMeter(root,state){
 const strip=root.querySelector('.hb-strip');
 strip.insertAdjacentHTML('beforeend',
   '<div class="hbm-panel" role="group" aria-label="Helm output">'+
   '<div class="hbm-head"><button type="button" class="hbm-toggle" title="Show live synth cycles, filter response and modulation. Switch off for a still view.">Live graphs</button>'+
   '<span class="hbm-peak" title="Highest level across both output channels in dBFS">−∞ dB</span></div>'+
   '<canvas class="hbm-scope" width="510" height="120" role="img" aria-label="Helm left output waveform" title="Last 40 ms of the left output, scaled to show quiet notes"></canvas>'+
   '<div class="stereo" title="Output levels for the left and right channels"><span aria-hidden="true">L<br>R</span>'+
   '<span class="hbm-meter" role="img" aria-label="Stereo output levels"><i></i><i></i></span></div></div>');
 const button=strip.querySelector('.hbm-toggle'), canvas=strip.querySelector('.hbm-scope');
 const readout=strip.querySelector('.hbm-peak'),bars=strip.querySelectorAll('.hbm-meter i');
 const graphs=createGraphs(root,button,{canvas});
 const frame=new Float32Array(278),samples=new Float32Array(80);
 let expiry,held=0,until=0;
 function levels(l,r){
   const peak=Math.max(l,r),now=performance.now();
   if(!peak||peak>=held||now>until){
     held=peak;until=now+350;
     readout.textContent=peak?(20*Math.log10(peak)).toFixed(1)+' dB':'−∞ dB';
     readout.classList.toggle('hot',peak>=1);
   }
   [l,r].forEach((x,i)=>bars[i].style.width=Math.max(0,Math.min(100,100+40*Math.log10(x)))+'%');
 }
 function reset(){
   levels(0,0);graphs.scope(null);graphs.paint(null,0);
 }
 reset();
 state.drawGraph=graphs.draw;
 state.receive=function(data){
   if(!data||data.length!==137||!data.every(Number.isFinite))return;
   clearTimeout(expiry);
   if(!data[22]&&!data[23]){reset();return}
   expiry=setTimeout(reset,450); // Bypass or host disconnect without a final packet.
   levels(data[22]/10000,data[23]/10000);
   if(!graphs.active())return;
   for(let i=0;i<20;i++)frame[i]=data[i]/10000;
   frame[276]=data[20]/10000;frame[277]=data[21]/10000;
   for(let i=0;i<336;i++){
     const y=(((data[25+Math.floor(i/3)]>>>(8*(i%3)))&255)-128)/127;
     if(i<256)frame[20+i]=2*y;
     else samples[i-256]=y;
   }
   graphs.paint({display:frame,env:data[24]/10000,peak:Math.max(data[22],data[23])/10000},0);
   graphs.scope(samples);
 };
}

    attachMeter(root,state);
    var values = {};
    var bank = root.querySelector('[mod-role="presets"]');
    var pcPrefix = "urn:helm-bass:mod-dwarf:live-fast:preset-";
    var pcStatus = "";
    var hint = root.querySelector(".hb-guide span");
    // SPDX-License-Identifier: GPL-3.0-or-later
function setupRouting(root,event,api,state,values,hint) {
    const tiles = root.querySelectorAll(".hb-sources button small");
    const rate = small => {
        const key=small.parentNode.querySelector("canvas").dataset.plot;
        const sync=values[key+"_sync"];
        const choices=root.querySelector('select[mod-port-symbol="'+key+'_tempo"]').options;
        const label=sync===4 ? "Steps" : sync ? choices[values[key+"_tempo"]]?.text+["",""," D"," T"][sync]
                         : +Number(values[key+"_frequency"]).toFixed(2)+" Hz";
        if (small.textContent!==label) small.textContent=label;
    };
    const shell = root.querySelector(".hb-shell");
    const sources = [...shell.querySelectorAll("[data-source]")];
    const slots = [...shell.querySelectorAll(".hb-cable[data-slot]")].map(row=>{
        const prefix="route_"+row.dataset.slot+"_";
        return {row,prefix,number:row.dataset.slot,controls:[...row.querySelectorAll('[mod-role="input-control-port"]')]};
    });
    if (!api?.set_port_value || !window.PointerEvent || !slots.length)
        return {refresh(){tiles.forEach(rate);},changed(){}};

    const sourceNames=slots[0].controls[0].options, targetNames=slots[0].controls[1].options;
    const sourceName=id=>sourceNames[id].text;
    const targetName=id=>targetNames[id].text;
    // MOD can start its GUI while the icon is detached. Let CSS resolve
    // the palette after insertion, including for preset routes on startup.
    const colors={};
    for (const tile of sources) {
        const id=tile.dataset.source;
        colors[id]="var(--hb-source-"+id+")";
        tile.style.setProperty("--src",colors[id]);
    }
    const part=(slot,field)=>values[slot.prefix+field];
    const routesFor=id=>slots.filter(s=>part(s,"target")===id && part(s,"source"));
    const free=slot=>["source","target","depth"].every(k=>part(slot,k)===0);
    const writable=el=>!el.disabled && !el.classList.contains("disabled") &&
        event.icon.find('[mod-role="input-control-port"][mod-port-symbol="'+el.getAttribute("mod-port-symbol")+'"]').data("enabled")!==false;
    const usable=slot=>slot.controls.every(writable);
    const pct=v=>(v>0?"+":"")+(+v.toFixed(1))+"%";
    let dirty=true, selected=0, gesture=null, hovered=null, tabTimer=0, messageTimer=0;
    let editor=null, internal=false, savedHint="";
    const focusRoute=new Map();

    function write(slot,k,v) {
        const key=slot.prefix+k;
        if (values[key]===v) return;
        // MOD does not echo changes originating in the panel. Web does.
        internal=true;
        try {
            api.set_port_value(key,v);
            if (values[key]!==v) state.update(key,v);
        } finally { internal=false; }
    }

    // Keep the modulation handle outside the original knob's hit area.
    const targets=new Map();
    for (const port of shell.querySelectorAll("[data-destination]")) {
        const id=+port.dataset.destination;
        const dial=port.closest(".hb-dial");
        let body=dial;
        if (!body) {
            body=document.createElement("span");
            body.className="hb-choice-target";
            port.before(body);
            body.append(port);
        }
        body.dataset.drop=String(id);
        const handle=document.createElement("button");
        handle.type="button";
        handle.className="hb-amount"+(dial?"":" hb-pin");
        handle.hidden=true;
        handle.setAttribute("aria-label","Edit modulation of "+targetName(id));
        (dial?port.parentElement:body).append(handle);
        targets.set(id,{id,body,port,handle,needsTab:dial && !port.hasAttribute("tabindex")});
    }
    const tabs=[...shell.querySelectorAll("[data-tab]")].map(tab=>({
        tab,page:shell.querySelector(".hb-"+tab.dataset.tab)
    }));
    for (const t of targets.values()) {
        const key=t.port.getAttribute("mod-port-symbol");
        t.pages=tabs.filter(({page})=>page?.contains(t.body) || page?.querySelector('[data-level="'+key+'"]'));
    }

    // Trace an existing connection in either direction without changing it.
    const lit=new Set();
    function highlight(el,id) {
        if(!el)return;
        el.style.setProperty("--link",colors[id]);
        el.classList.add("hb-connected");
        lit.add(el);
    }
    function clearLinks(){
        for(const el of lit){
            el.classList.remove("hb-connected");
            el.style.removeProperty("--link");
        }
        lit.clear();
    }
    function trace(id,t) {
        clearLinks();
        for(const s of slots) {
            const src=part(s,"source"),dst=targets.get(part(s,"target"));
            if(!src || !dst || (id?src!==id:dst!==t))continue;
            if(id) {
                highlight(dst.body,src);
                for(const item of dst.pages)highlight(item.tab,src);
            } else {
                for(const tile of sources)if(+tile.dataset.source===src)highlight(tile,src);
            }
        }
    }
    function preview(node,id,t) {
        const enter=e=>{if(e.pointerType!=="touch" && !selected && !gesture && !editor)trace(id,t);};
        const leave=()=>{if(!selected && !gesture)clearLinks();};
        node.addEventListener("pointerenter",enter);
        node.addEventListener("pointerleave",leave);
        node.addEventListener("focusin",enter);
        node.addEventListener("focusout",leave);
    }
    for(const node of sources)preview(node,+node.dataset.source);
    for(const t of targets.values())preview(t.body,0,t);

    const pop=document.createElement("div");
    pop.className="hb-route-tip";
    pop.setAttribute("role","status");
    pop.hidden=true;
    shell.append(pop);
    function position(el,at,offset) {
        const r=shell.getBoundingClientRect(), scale=r.width/shell.offsetWidth;
        const x=(at.x-r.left)/scale, y=(at.y-r.top)/scale;
        el.style.left=Math.max(6,Math.min(x-el.offsetWidth/2,shell.offsetWidth-el.offsetWidth-6))+"px";
        const top=Math.max(0,-r.top/scale)+6;
        const bottom=Math.min(shell.offsetHeight,(window.innerHeight-r.top)/scale)-6;
        const above=y-el.offsetHeight-offset,below=y+offset;
        const preferred=above>=top?above:below;
        el.style.top=Math.max(top,Math.min(preferred,bottom-el.offsetHeight))+"px";
    }
    const center=el=>{
        const box=el.getBoundingClientRect();
        return {x:box.left+box.width/2,y:box.top+box.height/2};
    };
    function hideTip(){clearTimeout(messageTimer);pop.hidden=true;}
    function show(text,at,color,brief=false,offset=brief?42:22) {
        clearTimeout(messageTimer);
        if (pop.textContent!==text) pop.textContent=text;
        pop.style.setProperty("--route",color);
        pop.hidden=false;
        position(pop,at,offset);
        if (brief) messageTimer=setTimeout(hideTip,1750);
    }
    function info(slot) {
        return sourceName(part(slot,"source"))+" → "+targetName(part(slot,"target"))+"  "+pct(part(slot,"depth"));
    }
    function paint(target) {
        const {id,handle,body}=target, rows=routesFor(id);
        const slot=rows.find(s=>part(s,"source")===selected)||rows.find(s=>focusRoute.get(id)===s)||rows[0];
        handle.hidden=!slot;
        body.classList.toggle("hb-linked-target",!!slot);
        if (!slot) { focusRoute.delete(id); return; }
        const depth=part(slot,"depth");
        handle.style.setProperty("--route",colors[part(slot,"source")]);
        handle.style.setProperty("--start",Math.min(depth*1.52,0)+"deg");
        handle.style.setProperty("--end",Math.max(depth*1.52,0)+"deg");
        handle.dataset.slot=slot.number;
        handle.dataset.count=rows.length>1?String(rows.length):"";
        handle.setAttribute("aria-label",info(slot)+". Drag for depth, click to edit.");
        handle.title=rows.map(info).join("\n")+"\nDrag up or down for depth. Click to edit or remove.";
    }
    function mark() {
        for (const t of targets.values()) paint(t);
        for (const slot of slots) {
            const id=part(slot,"source");
            slot.row.style.setProperty("--linked",id?colors[id]:"");
        }
        dirty=false;
    }
    function choose(id) {
        if(id && !selected)savedHint=hint.textContent;
        if(!id && selected)hint.textContent=savedHint;
        selected=id;
        watch(!!(selected||editor||gesture));
        shell.classList.toggle("hb-routing",!!id);
        shell.style.setProperty("--pick",colors[id]||"");
        for (const el of sources) el.setAttribute("aria-pressed",String(+el.dataset.source===id));
        if(id)trace(id);
        else clearLinks();
        for (const {tab,page} of tabs) {
            tab.classList.toggle("hb-has-targets",!!id && !!page?.querySelector("[data-drop],[data-level]"));
        }
        for(const target of targets.values()) {
            const accepts=!!id && writable(target.port);
            target.body.classList.toggle("hb-accepts",accepts);
            if(target.needsTab && !target.port.hasAttribute("role")) {
                if(accepts)target.port.tabIndex=0;
                else target.port.removeAttribute("tabindex");
            }
            target.body.classList.remove("hb-over");
        }
        mark();
    }
    function closeEditor() {
        if(!editor)return;
        editor.box.remove();
        editor=null;
        watch(!!(selected||gesture));
    }
    function openEditor(t,slot) {
        closeEditor();
        hideTip();
        clearLinks();
        const box=document.createElement("div");
        box.className="hb-route-edit";
        box.setAttribute("role","group");
        box.setAttribute("aria-label","Edit modulation");
        box.innerHTML='<div><strong></strong><button type="button" class="hb-edit-close" aria-label="Close">×</button></div>'+
          '<div class="hb-route-list"></div><div><input type="range" min="-100" max="100" step="0.1" aria-label="Modulation depth"><output></output></div>'+
          '<button type="button" class="hb-unlink">Remove route</button>';
        shell.append(box);
        const list=box.querySelector(".hb-route-list"), rail=box.querySelector("input");
        const rows=routesFor(t.id);
        const source=part(slot,"source");
        const title=targetName(t.id);
        focusRoute.set(t.id,slot);
        paint(t);
        box.style.setProperty("--route",colors[source]);
        box.querySelector("strong").textContent=title+" · Route "+slot.number;
        box.querySelector(".hb-edit-close").onclick=closeEditor;
        for(const s of rows) {
            const b=document.createElement("button");
            b.type="button";
            b.textContent=sourceName(part(s,"source"));
            b.style.setProperty("--route",colors[part(s,"source")]);
            b.setAttribute("aria-pressed",String(s===slot));
            b.onclick=()=>openEditor(t,s);
            list.append(b);
        }
        const remove=box.querySelector(".hb-unlink");
        function sync() {
            if(part(slot,"source")!==source || part(slot,"target")!==t.id){closeEditor();return;}
            rail.value=part(slot,"depth");
            box.querySelector("output").textContent=pct(part(slot,"depth"));
            rail.disabled=!writable(slot.controls[2]);
            remove.disabled=!usable(slot);
        }
        rail.oninput=()=>{
            if(writable(slot.controls[2]))write(slot,"depth",+rail.value);
        };
        remove.onclick=()=>{
            if(!usable(slot))return;
            closeEditor();
            // Silence first, then release the slot. Never edit the base control.
            write(slot,"depth",0); write(slot,"source",0); write(slot,"target",0);
            paint(t);
            show("Removed "+sourceName(source)+" → "+title,center(t.port),colors[source],true);
        };
        editor={box,sync};
        watch(true);
        sync();
        position(box,center(t.port),29);
    }
    function assign(source,t) {
        const at=center(t.port), color=colors[source];
        if (!writable(t.port)) {show("This control is assigned on MOD",at,color,true);return;}
        const same=routesFor(t.id).find(s=>part(s,"source")===source);
        if (same) { openEditor(t,same);return; }
        const slot=slots.find(s=>free(s)&&usable(s));
        if(!slot) {show("No free route · Clear a row in Routes",at,"#ffb269",true);return;}
        // Only a completed drop writes to the host. Connect depth last.
        write(slot,"source",source);
        write(slot,"target",t.id);
        write(slot,"depth",20);
        focusRoute.set(t.id,slot);
        paint(t);
        show(info(slot),at,color,true);
    }

    // Keep capture on the shell. The originating canvas may disappear when
    // the pointer dwells on a different tab, including in browser fullscreen.
    const within=(node,selector)=>{
        const el=node?.closest(selector);
        return el && shell.contains(el)?el:null;
    };
    const destination=node=>targets.get(+within(node,"[data-drop]")?.dataset.drop);
    const under=e=>document.elementFromPoint(e.clientX,e.clientY);
    function hover(node) {
        const tab=within(node,"[data-tab]");
        if(tab===hovered)return;
        clearTimeout(tabTimer);
        hovered=tab;
        if(tab?.classList.contains("hb-has-targets") && tab.dataset.tab!==root.dataset.view)
            tabTimer=setTimeout(()=>{ if(gesture && hovered===tab) tab.click(); },300);
    }
    function finish(restore=false) {
        const g=gesture;
        gesture=null;
        watch(false);
        if(g && shell.hasPointerCapture(g.id))shell.releasePointerCapture(g.id);
        clearTimeout(tabTimer);
        hovered=null;
        hideTip();
        if(selected)choose(0);
        else clearLinks();
        if(restore && g?.slot && part(g.slot,"source")===g.source && part(g.slot,"target")===g.t.id &&
           writable(g.slot.controls[2]))write(g.slot,"depth",g.start);
        closeEditor();
    }
    function escape(e) {
        if(e.key==="Escape" && (selected||gesture||editor)){
            e.preventDefault();e.stopPropagation();finish(true);
        }
    }
    // Register global listeners only while something is being edited.
    function outside(e) {
        if(!shell.contains(e.target))finish();
    }
    function watch(on) {
        const method=on?"addEventListener":"removeEventListener";
        window[method]("keydown",escape,true);
        window[method]("pointerdown",outside,true);
        window[method]("blur",finish);
    }
    function arm(id) {
        choose(id);
        if(id)hint.textContent=sourceName(id)+" · Choose a highlighted control. Press Esc to cancel.";
    }
    function start(e) {
        if(e.button!==0 || !e.isPrimary || gesture)return;
        if(editor?.box.contains(e.target))return;
        const src=within(e.target,"[data-source]");
        const grip=within(e.target,".hb-amount");
        const t=destination(e.target);
        if(editor)closeEditor();
        if(!src && !grip && (!t||!selected)){
            if(selected && !within(e.target,"[data-tab]"))finish();
            return;
        }
        e.stopPropagation();
        e.preventDefault();
        const g={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false};
        hideTip();
        if(src) {
            g.toggle=selected===+src.dataset.source;
            g.source=+src.dataset.source;
            arm(g.source);
        } else if(selected) {
            g.source=selected;
            g.tapTarget=t;
        } else {
            g.t=t;
            g.slot=slots[+grip.dataset.slot-1];
            if(!g.slot||part(g.slot,"target")!==t.id)return;
            g.source=part(g.slot,"source");
            g.start=part(g.slot,"depth");
            trace(0,t);
        }
        gesture=g;
        watch(true);
        shell.setPointerCapture(g.id);
    }
    function move(e) {
        const g=gesture;
        if(!g||e.pointerId!==g.id)return;
        e.stopPropagation();
        if(!g.moved && Math.hypot(e.clientX-g.x,e.clientY-g.y)<4)return;
        g.moved=true;
        const at={x:e.clientX,y:e.clientY},color=colors[g.source];
        if(g.slot){
            if(!writable(g.slot.controls[2])){
                show("Depth is assigned on MOD",at,color);return;
            }
            const v=g.start+(g.y-e.clientY)*(e.shiftKey ? .1 : 1);
            write(g.slot,"depth",Math.max(-100,Math.min(100,Math.round(v*10)/10)));
            show(info(g.slot),at,color);
            return;
        }
        const node=under(e);
        hover(node);
        const t=destination(node);
        if(g.over!==t) {
            g.over?.body.classList.remove("hb-over");
            if(t?.body.classList.contains("hb-accepts"))t.body.classList.add("hb-over");
            g.over=t;
        }
        if (t) show(sourceName(g.source)+" → "+targetName(t.id),center(t.port),color,false,42);
        else show(sourceName(g.source)+"  ·  Drop on a control",at,color);
    }
    function end(e) {
        const g=gesture;
        if(!g || e.pointerId!==g.id)return;
        e.stopPropagation();
        if(!g.moved && Math.hypot(e.clientX-g.x,e.clientY-g.y)>=4)move(e);
        const t=destination(under(e));
        finish();
        if(g.slot) {
            if(!g.moved)openEditor(g.t,g.slot);
            else show(info(g.slot),center(g.t.port),colors[g.source],true);
        } else if(!g.moved && !g.tapTarget) {
            if(!g.toggle)arm(g.source);
        } else if(t && (!g.tapTarget||t===g.tapTarget)) {
            assign(g.source,t);
        }
    }
    shell.addEventListener("pointerdown",start,true);
    shell.addEventListener("pointermove",move,true);
    shell.addEventListener("pointerup",end,true);
    for(const name of ["pointercancel","lostpointercapture"])shell.addEventListener(name,e=>{
        if(e.pointerId===gesture?.id)finish(true);
    });
    shell.addEventListener("keydown",e=>{
        if(editor?.box.contains(e.target))return;
        const src=within(e.target,"[data-source]"),t=destination(e.target);
        const handle=within(e.target,".hb-amount");
        if(handle && !selected && ["ArrowUp","ArrowDown","ArrowRight","ArrowLeft"].includes(e.key)) {
            e.preventDefault(); e.stopPropagation();
            const s=slots[+handle.dataset.slot-1];
            if(writable(s.controls[2])) {
                const delta=(["ArrowUp","ArrowRight"].includes(e.key)?1:-1)*(e.shiftKey ? .1 : 1);
                write(s,"depth",Math.max(-100,Math.min(100,part(s,"depth")+delta)));
            }
            return;
        }
        if(e.repeat || !["Enter"," "].includes(e.key) || !(src||handle||selected&&t))return;
        e.preventDefault();e.stopPropagation();
        const previous=selected;
        finish();
        if(src){
            if(previous!==+src.dataset.source)arm(+src.dataset.source);
        } else if(previous)assign(previous,t);
        else openEditor(t,slots[+handle.dataset.slot-1]);
    },true);
    root.querySelector('[mod-role="presets"]').addEventListener("change",()=>finish());
    shell.querySelector(".hb-fullscreen").addEventListener("click",()=>finish());
    shell.querySelectorAll("[data-tab]").forEach(tab=>tab.addEventListener("click",()=>{
        closeEditor();
        if(!gesture)hideTip();
        if(tab.dataset.tab==="presets" || gesture?.slot)finish();
    }));

    return {
        refresh() {
            tiles.forEach(rate);
            if(dirty)mark();
            if(selected)savedHint=hint.textContent;
            if(selected)hint.textContent=sourceName(selected)+" · Choose a highlighted control. Press Esc to cancel.";
            if(editor)editor.sync();
        },
        changed(symbol) {
            const route=symbol.startsWith("route_");
            if(route) {
                dirty=true;
                if(!internal)clearLinks();
            }
            if(!internal && (route || symbol==="pc_monitor") && (editor || gesture || selected))finish();
        }
    };
}

    var routing = setupRouting(root,event,api,state,values,hint);
    var rackPlots = root.querySelectorAll(".hb-sources canvas");
    // Keep the host's actual controls, bindings and selected tab in both views.
    function setupScreen(stage, full) {
        if (!stage || !full) return;
        if (!window.ResizeObserver || (!document.fullscreenEnabled && !stage.showPopover)) {
            full.hidden = true;
            return;
        }
        function fitPanel() {
            var scale = Math.min((stage.clientWidth - 16) / root.offsetWidth,
                                 (stage.clientHeight - 16) / root.offsetHeight);
            if (isFinite(scale) && scale > 0) stage.style.setProperty("--hb-scale", scale);
        }
        var sizing = new ResizeObserver(fitPanel);
        function expanded(active) {
            stage.classList.toggle("hb-expanded", active);
            full.setAttribute("aria-pressed", String(active));
            full.title = active ? "Exit full screen (Esc)" : "Full screen";
            full.setAttribute("aria-label", active ? "Exit full screen" : "Full screen");
            if (active) {
                fitPanel();
                sizing.observe(stage);
            } else {
                sizing.disconnect();
                stage.style.removeProperty("--hb-scale");
            }
        }
        // A popover also escapes the pedalboard's zoom transform when an
        // embedded MOD editor has no permission to enter native full screen.
        function expandInWindow() {
            if (!stage.isConnected || !stage.showPopover) return;
            stage.setAttribute("popover", "auto");
            stage.showPopover();
            expanded(true);
        }
        stage.addEventListener("toggle", function(e) {
            if (e.target === stage && e.newState === "closed") {
                stage.removeAttribute("popover");
                expanded(false);
            }
        });
        stage.addEventListener("fullscreenchange", function() {
            expanded(document.fullscreenElement === stage);
        });
        stage.addEventListener("mousedown", function(e) {
            if (stage.classList.contains("hb-expanded")) e.stopPropagation();
        });
        full.onclick = function(e) {
            e.stopPropagation();
            if (document.fullscreenElement === stage) document.exitFullscreen();
            else if (stage.hasAttribute("popover")) stage.hidePopover();
            else if (document.fullscreenEnabled && stage.requestFullscreen)
                stage.requestFullscreen().catch(expandInWindow);
            else expandInWindow();
        };
    }
    setupScreen(root.querySelector(".hb-stage"), root.querySelector(".hb-fullscreen"));

    var pending = false;
    var guidance = [
        "MIDI notes, velocity and pitch bend. Match Bend to your controller.",
        "Pitch sets the note. Hold Trigger high to sustain.",
        "A Trigger pulse starts a note. Pulse sets the duration in ms.",
        "Bass In + Pitch, Envelope and Trigger. JT Synth Fade CV overrides Fade ms and Keep bass."
    ];

    function clock() {
        var host = values.clock_source >= .5;
        var available = values.clock_monitor >= 20 && values.clock_monitor <= 300;
        return {follow:host && available, fallback:host && !available,
                bpm:host && available ? values.clock_monitor : values.beats_per_minute};
    }

    function wave(n, t) {
        var phase = (2 * t) % 1;
        var triangle = 1 - Math.abs(phase * 2 - 1);
        if (n === 0) return .5 + .43 * Math.sin(phase * 2 * Math.PI);
        if (n === 1) return triangle;
        if (n === 2) return phase < .5 ? 1 : 0;
        if (n === 3) return 1 - phase;
        if (n === 4) return phase;
        var steps = [3, 4, 8, 3, 5, 9][n - 5];
        return Math.min(steps - 1, Math.floor((n < 8 ? phase : triangle) * steps)) / (steps - 1);
    }

    // Schematic plots of control settings, independent from the audio thread.
    function shape(id, x) {
        var v = values;
        if (id === "wave1" || id === "wave2") return wave(Math.round(v[id]), x);
        if (id.indexOf("lfo") >= 0) {
            var n = Math.round(v[id+"_waveform"]);
            var y = n < 11 ? wave(n,x) : n === 11 ? [.23,.68,.44,.92][Math.floor(x*4)] :
                    .5 + .31*Math.sin(x*11) + .17*Math.sin(x*18);
            return .5 + (y-.5)*v[id+"_amplitude"];
        }
        if (id === "morphPath") {
            var t = v.morph_time > 0 ? Math.min(1,x*1.25) : 1;
            return .01*(v.morph_start + (v.morph_amount-v.morph_start)*(t+v.morph_curve*t*(1-t)));
        }
        if (id === "pattern") {
            var step = Math.floor(x * v.num_steps);
            return .5 + .48 * v["step_seq_"+(step < 10 ? "0" : "")+step];
        }
        if (id === "clock") return x * clock().bpm/30 % 1 < .12 ? .85 : .12;
        if (id === "repeat") {
            var u=x*4 % 1;
            return .06 + .86 * Math.min(1,2*Math.min(u,1-u)/Math.max(v.stutter_softness,.01));
        }
        if (id === "filter") {
            if (!v.filter_on) return .55;
            var z = x - (v.cut - 28) / 99;
            var lp = 1/(1+Math.exp(z*(v.filter_style===1 ? 46 : 26)));
            var band = Math.exp(-130*z*z);
            if (v.filter_style===2)
                return .5 + (v.res-.5)*[lp,band,1-lp][Math.round(v.filter_shelf)];
            var b=v.filter_blend;
            var pass = b<1 ? lp*(1-b)+band*b : band*(2-b)+(1-lp)*(b-1);
            return .09 + .55*pass + v.res*.51*Math.exp(-650*z*z);
        }
        if (id === "amp" || id === "fil" || id === "mod") {
            var amp = id === "amp";
            var a = .02 + .24 * Math.sqrt((amp ? v.attack : v.fil_attack) / 4000);
            var d = .04 + .28 * Math.sqrt((amp ? v.amp_decay : v.decay) / 4000);
            var s = amp ? v.amp_sustain : v.fil_sustain;
            var r = .04 + .31 * Math.sqrt((amp ? v.release : v.fil_release) / 4000);
            if (id === "mod") {
                a=.02+.24*Math.sqrt(v.mod_attack/16000);
                d=.04+.28*Math.sqrt(v.mod_decay/16000);
                s=v.mod_sustain;
                r=.04+.31*Math.sqrt(v.mod_release/16000);
            }
            if (x < a) return x / a;
            if (x < a+d) return s + (1-s) * Math.pow(1 - (x-a)/d, 3);
            return x < 1-r ? s : s * Math.pow((1-x)/r, 2);
        }
        if (id === "feedback") return .5 + v.osc_feedback_amount * .49 * Math.sin(x * 42);
        if (id === "fade") {
            var f = v.fade>0 ? Math.max(0, Math.min(1, (x-.12)*63/v.fade)) : x>=.12 ? 1 : 0;
            return 1 - (1-v.blend) * f*f*(3-2*f);
        }
        if (id === "cv") return x > .06 && x < .09 + .88 * v.length/3000 ? .9 : .08;
        if (id === "midi") return .5 + v.bend/48 * Math.sin(x * 6.28);
        if (id === "env") return 1 - v.env_amp * (1-x);
        return .5 + .5 * Math.exp(-x * (1 + 22 * (1-v.reverb_feedback))) *
               Math.cos((65 - 38*v.reverb_damping) * x);
    }

    function draw(canvas) {
        if (state.drawGraph && state.drawGraph(canvas, values)) return;
        var ctx = canvas.getContext("2d");
        var w = canvas.width, h = canvas.height;
        var accent = getComputedStyle(canvas).getPropertyValue("--accent").trim();
        ctx.clearRect(0, 0, w, h);
        if (canvas.dataset.plot === "partials") {
            var bins=values.morph_partials;
            for (var k=1;k<=32;k++) {
                var weight=1-Math.max(0, k%2 ? values.morph_balance : -values.morph_balance);
                var gain=weight*Math.pow(k,values.morph_tilt/6.0206);
                var bar=k>bins ? 4 : 4+102*gain/(gain+1);
                ctx.fillStyle=k>bins ? "#506071" : k<=values.morph_split ? "#48e3ce" : "#ffac63";
                ctx.fillRect(10+(k-1)*22,h-10-bar,15,bar);
            }
            return;
        }
        ctx.beginPath();
        for (var i = 0; i <= w; i++) {
            var y = h-12 - Math.min(1,Math.max(0,shape(canvas.dataset.plot, i/(w+1)))) * (h-24);
            ctx.lineTo(i, y);
        }
        ctx.lineWidth = canvas.clientWidth < 220 ? 5 : 3.3;
        ctx.strokeStyle = accent;
        ctx.stroke();
        ctx.lineTo(w,h);
        ctx.lineTo(0,h);
        ctx.fillStyle = accent;
        ctx.globalAlpha = .12;
        ctx.fill();
        ctx.globalAlpha = 1;
    }

    function updateCapture(mode, enabled) {
        var pos=values.morph_monitor, captured=enabled && pos>=0;
        var capture=root.querySelector(".hb-capture");
        capture.querySelector("b").textContent=mode!==3 ? "Select JT Live" : !enabled ? "Off" :
            !captured ? "Waiting for bass" : values.morph_freeze ? "Frozen" : "Captured";
        capture.querySelector("em").textContent=captured ? Math.round(pos)+"%" : "–";
        capture.querySelector("i").style.width=(captured ? Math.max(0,Math.min(100,pos)) : 0)+"%";
    }
    // Keep an ordinary widget for each host mask, including its MIDI lock.
    // Two 16-bit integers round-trip exactly through LV2 float ports.
    var steps = root.querySelectorAll("[data-follow]");
    var setup = root.querySelector(".hb-setup");
    var pitchSetup = {mode:3, shift:24, osc_1_transpose:11, mx_pitch_steps:24};
    var maskName = function(i) { return i<16 ? "sf_mask_lo" : "sf_mask_hi"; };
    function canWrite(key) {
        var el=event.icon.find('[mod-role="input-control-port"][mod-port-symbol="'+key+'"]');
        return api && api.set_port_value && el.length && !el[0].disabled &&
            el.data("enabled")!==false && !el[0].classList.contains("disabled");
    }
    function setValue(key,value) {
        if (values[key]===value) return;
        api.set_port_value(key,value);
        if (values[key]!==value) state.update(key,value);
    }
    function pitchReady() {
        return Object.keys(pitchSetup).every(function(key) { return values[key]===pitchSetup[key]; });
    }
    // Mirror StaticFollow::snap for the readout only. The underlying MOD
    // control always displays and stores its original, unquantized value.
    var scaleMasks=[0xfff,0xab5,0x5ad,0x6ad,0x5ab,0xad5,0x6b5,
                    0x56b,0x9ad,0xaad,0x295,0x4a9,0x4e9];
    var pitches=["C","C♯","D","D♯","E","F","F♯","G","G♯","A","A♯","B"];
    function staticPitch(i) {
        var value=values["step_seq_"+(i<10 ? "0" : "")+i];
        var note=Math.fround(66+Math.fround(24*value));
        var best=Math.round(note), distance=50, scale=Math.round(values.sf_scale);
        if (scale) {
            for (var n=42;n<=90;n++) {
                if (!(scaleMasks[scale] & (1<<((n-Math.round(values.sf_root))%12)))) continue;
                var d=Math.abs(note-n);
                if (d>=distance) break;
                best=n;
                distance=d;
            }
        }
        return (!scale && Math.abs(best-note)>.005 ? "≈" : "")+pitches[best%12]+(Math.floor(best/12)-1);
    }
    if (setup) setup.onclick=function() {
        var keys=Object.keys(pitchSetup).filter(function(k){ return values[k]!==pitchSetup[k]; });
        if (keys.every(canWrite)) keys.forEach(function(k){ setValue(k,pitchSetup[k]); });
        else hint.textContent="A pitch setting is assigned to a controller. Check MOD assignments.";
    };
    steps.forEach(function(button,i) {
        button.onclick=function() {
            var key=maskName(i);
            if (values.sf_policy) return;
            if (canWrite(key)) setValue(key, Math.round(values[key]) ^ (1<<(i%16)));
            else hint.textContent="This group of steps is assigned to a controller. Check MOD assignments.";
        };
    });
    function updateSteps() {
        if (!setup) return;
        var ready=pitchReady(), policy=Math.round(values.sf_policy);
        setup.disabled=ready;
        setup.textContent=ready ? "JT pitch set" : "Set JT pitch";
        steps.forEach(function(button,i) {
            var follow=policy ? policy===2 : !!(Math.round(values[maskName(i)]) & (1<<(i%16)));
            var name="Step "+(i+1)+(follow?" · Follow":" · Static");
            if (ready && values.sf_on) {
                button.dataset.pitch=follow ? "JT" : staticPitch(i);
                name+=" · "+button.dataset.pitch;
            } else delete button.dataset.pitch;
            button.disabled=!!policy;
            button.setAttribute("aria-label",name);
            button.setAttribute("aria-pressed",String(follow));
            button.querySelector("b").textContent=follow ? "F" : "S";
            button.title=name+" · "+(policy ? "Choose Steps mode to edit individual steps." :
                follow ? "Play the JT note at this step. Click to use the dial." :
                "Play the stored value. Click to follow JT.");
        });
        if (values.sf_on) hint.textContent=!ready ?
            "Set JT pitch to enable the scale. This sets JT Live, pitch +24, OSC 1 +11 and Steps pitch +24." :
            "S plays the dial value in the selected scale. F takes the JT note at the start of the step.";
        else hint.textContent="Static / Follow uses JT Live. Set each step to S for its stored value or F for the bass note.";
    }
    function refresh() {
        pending = false;
        var mode = Math.round(values.mode);
        var tips = {
            presets: ["MIDI input · Select JT Live for the five-cable bass setup.", "CV Gate · Sustain requires a held gate. Select JT Live for bass.", "CV Trigger · Use JT Sync for short notes.", "JT Live · Audio, pitch, envelope and trigger. Connect FAD for crossfade."][mode],
            mix:"Pan the five sources here. Drive, delay and reverb affect the mix. Mono Hz centres the low end.",
            motion:"Drag a graph onto a knob. Hold over a tab to switch pages. Beat divisions follow Rhythm.",
            routes:"Drag a source to X or Y. Open a colored ring to edit or remove a route.",
            matrix:"Columns are sources. Turn right for positive depth or left for negative. Zero disconnects a route.",
            steps:"Drag the Steps graph onto a control. Length sets the active steps. Tempo follows Rhythm.",
            rhythm: mode===0 ? "Hold a MIDI chord. Repeat sets the loop length. Resample captures fresh audio." :
                "One bass note runs across Octaves. Repeat loops the audio until the next Resample.",
            live:mode===3 && values.filter_lock===2 ? "Hit waits for JT pitch lock before starting the note. Use it for very short drum sounds." :
                mode===3 && values.filter_lock ? "Filter Lock restarts the filter envelope on pitch lock. Enable Filter and raise Sweep." : guidance[mode],
            synth:values.filter_style===2 ? "Shelf uses Res for gain. For 12 or 24 dB use LP·BP·HP to blend filter types." : guidance[mode]
        };
        var method=Math.round(values.morph_mode), enabled=mode===3 && method>0;
        updateCapture(mode, enabled);
        root.querySelector(".hb-path-time").textContent=values.morph_time>0 ? Math.round(values.morph_time)+" ms" : "Instant";
        var waveSelect=root.querySelector('select[mod-port-symbol="wave1"]');
        var chosen=waveSelect && waveSelect.options[Math.round(values.wave1)];
        root.querySelector(".hb-form").textContent=chosen ? "OSC 1 · "+chosen.text : "OSC 1";
        tips.morph=mode!==3 ? "Select JT Live and connect Bass In, Pitch, Envelope and Trigger." :
            !method ? "Choose Waveform or Harmonic. Turn off JT Crossfade and Sync. Set Fade ms to 0 for an instant switch." :
            values.osc_1_volume===0 ? "Raise Level 1 on Synth to hear Morph." :
            method===1 ? "Match JT Oct to JT’s OCT setting. Freeze keeps the captured wave for the next notes." :
            "Split keeps the lowest partials from the bass. Turn Odd / Even left for odd harmonics.";
        var tempo=clock(), readout=root.querySelector(".hb-clock-readout");
        readout.querySelector("b").textContent=String(Math.round(100*tempo.bpm)/100);
        readout.querySelector("em").textContent=tempo.follow ? "HOST" : tempo.fallback ? "FALLBACK" : "LOCAL";
        readout.classList.toggle("hb-fallback",tempo.fallback);
        if (tempo.follow) tips.rhythm="Host tempo drives Beat, Dotted and Triplet. Hz stays independent. Manual BPM is saved as a fallback.";
        if (tempo.fallback) tips.rhythm="No host tempo available. Manual BPM is active until the host sends a valid tempo.";
        hint.textContent = root.dataset.view==="presets" && pcStatus ? pcStatus :
            tips[root.dataset.view] || guidance[mode];
        if (root.dataset.view==="synth" && (values.wave1>=11 || values.wave2>=11))
            hint.textContent="Use WT Pos to sweep the selected wavetable. Drag LFO 3 onto WT Pos for movement.";
        if (root.dataset.view==="steps") updateSteps();
        var page = root.querySelector(".hb-" + root.dataset.view);
        page.querySelectorAll("canvas").forEach(draw);
        if (root.dataset.view!=="presets") rackPlots.forEach(draw);
        routing.refresh();
        function dim(selector, inactive) {
            var node = root.querySelector(selector);
            if (node) node.classList.toggle("hb-dim", inactive);
        }
        var v=values;
        if (root.dataset.view==="routes") {
            var dot=root.querySelector(".hb-vowels i");
            dot.style.left=(100*v.formant_x)+"%";
            dot.style.top=(100*v.formant_y)+"%";
            dim(".hb-vowels",!v.formant_on);
            root.querySelectorAll(".hb-cable[data-slot]").forEach(function(line) {
                var key="route_"+line.dataset.slot+"_";
                line.classList.toggle("hb-linked",!!(v[key+"source"] && v[key+"target"] && v[key+"depth"]));
            });
        }
        function dial(key,inactive) {
            var pot=root.querySelector('.hb-pot[mod-port-symbol="'+key+'"]');
            if (pot) pot.closest(".hb-dial").classList.toggle("hb-dim", !!inactive);
        }
        dial('beats_per_minute',tempo.follow);
        dim('select[mod-port-symbol="filter_shelf"]',v.filter_style!==2);
        dial('filter_blend',v.filter_style===2);
        dial('wt_1_position',v.wave1<11);
        dial('wt_2_position',v.wave2<11);
        dim('select[mod-port-symbol="mono_lfo_3_retrigger"]',v.mono_lfo_3_sync===4);
        ['mono_lfo_1','mono_lfo_2','mono_lfo_3','poly_lfo','step_sequencer','arp','stutter','stutter_resample'].forEach(function(k) {
            dial((k==="step_sequencer"?"step":k)+"_frequency",v[k+"_sync"]);
            dim('select[mod-port-symbol="'+k+'_tempo"]',!v[k+"_sync"] || v[k+"_sync"]===4);
        });
        root.querySelectorAll('.hb-step-grid > .hb-row .hb-dial').forEach(function(n,i) {
            n.classList.toggle("hb-dim", i>=v.num_steps);
        });
        dim('[data-group="path"]',!enabled);
        dim('[data-group="harmonics"]',!enabled || method!==2);
        dim('[data-group="waveform"]',!enabled || method!==1);
        dim('[data-group="arp"]',!v.arp_on);
        dim('[data-group="stutter"]',!v.stutter_on);
        dim('[data-group="midi"]',mode !== 0);
        dim('[data-group="live"]',mode !== 3);
        dim('[data-group="cv"]',mode === 0);
        dim('[data-plot="filter"]', !values.filter_on);
        dial("delay_frequency",v.delay_sync);
        dim('select[mod-port-symbol="delay_tempo"]',!v.delay_sync);
        root.querySelector('[mod-port-symbol="length"]').closest(".hb-dial").classList.toggle("hb-dim",mode !== 2);
    }
    state.update = function(symbol, value) {
        if (symbol==="pc_monitor" && values[symbol]!==value) {
            var pc=Math.round(value);
            var opt=pc>=0 && bank.querySelector('option[value="'+pcPrefix+pc+'"]');
            pcStatus=opt ? "Last PC "+pc+" · "+opt.text+" · Program changes keep the current input." : "";
            if (opt) {
                // Mirror MIDI selection without loading the LV2 preset a
                // second time. That would switch the player's input mode.
                bank.value=opt.value;
                followSelection();
            }
        }
        if ((symbol === "clock_monitor" || symbol === "morph_monitor") && values[symbol] === value) return;
        if (values[symbol] !== value) routing.changed(symbol);
        values[symbol] = value;
        if (symbol[0] === ":" || (symbol==="morph_monitor" && root.dataset.view!=="morph")) return;
        if (symbol === "morph_monitor") {
            updateCapture(values.mode,values.mode===3 && values.morph_mode>0);
            return;
        }
        var pot = root.querySelector('.hb-pot[mod-port-symbol="'+symbol+'"]');
        if (pot) {
            var ring = pot.parentNode;
            ring.parentNode.classList.toggle("hb-neg",value < 0);
            ring.parentNode.classList.toggle("hb-pos",value > 0);
            var t = (value-ring.dataset.min)/(ring.dataset.max-ring.dataset.min);
            ring.style.setProperty("--turn", Math.round(t*280) + "deg");
            if (symbol.endsWith("_pan") && symbol!=="arp_pan") {
                var stagePan=root.querySelector('[data-pan="'+symbol+'"]');
                if(stagePan)stagePan.style.setProperty("--position",t*100+"%");
            } else if (symbol==="stereo_width") {
                root.querySelector(".hb-image").style.setProperty("--width",t*100+"%");
            }
        }
        if (!pending) {
            pending = true;
            requestAnimationFrame(refresh);
        }
    };
    // Scale from the actual panel rectangle, including full screen and zoom.
    // MOD skips the change callback on writes originating in this panel.
    var pad = root.querySelector(".hb-vowels");
    if (pad && api && api.set_port_value && window.PointerEvent) {
        var finger = null, queued = 0, x, y;
        var axis = function(symbol, fraction) {
            var knob = event.icon.find('.hb-pot[mod-port-symbol="'+symbol+'"]');
            if (knob.data("enabled") === false || knob[0].classList.contains("disabled")) return;
            var value = Math.max(0, Math.min(1, fraction));
            if (value === values[symbol]) return;
            api.set_port_value(symbol,value);
            if (values[symbol] !== value) state.update(symbol,value);
        };
        var commit = function() {
            queued = 0;
            axis("formant_x",x);
            axis("formant_y",y);
        };
        var track = function(e) {
            if (e.pointerId !== finger) return;
            var r = pad.getBoundingClientRect();
            if (!(r.width && r.height)) return;
            x = (e.clientX-r.left)/r.width;
            y = (e.clientY-r.top)/r.height;
            if (!queued) queued = requestAnimationFrame(commit);
        };
        pad.classList.add("hb-draggable");
        pad.onpointerdown = function(e) {
            if (finger !== null || e.button !== 0) return;
            e.preventDefault();
            e.stopPropagation();
            finger = e.pointerId;
            pad.setPointerCapture(finger);
            track(e);
        };
        pad.onpointermove = track;
        pad.onpointerup = function(e) {
            if (e.pointerId !== finger) return;
            track(e);
            if (queued) { cancelAnimationFrame(queued); commit(); }
            finger = null;
        };
        pad.onlostpointercapture = pad.onpointercancel = function(e) {
            if (e.pointerId !== finger) return;
            cancelAnimationFrame(queued);
            queued = 0;
            finger = null;
        };
    }
    // A symbol has just one real MOD widget, even when two pages use it.
    var sharedLevels=Array.from(root.querySelectorAll("[data-level]"),function(slot) {
        var node=root.querySelector('.hb-pot[mod-port-symbol="'+slot.dataset.level+'"]').closest(".hb-dial");
        var home=document.createComment(slot.dataset.level);
        var label=node.querySelector("span");
        var text=label.textContent;
        node.before(home);
        return function(mixing) {
            var anchor=mixing ? slot : home;
            anchor.parentNode.insertBefore(node,anchor.nextSibling);
            label.textContent=mixing ? "Level" : text;
        };
    });
    root.querySelectorAll("[data-tab]").forEach(function(button) {
        button.onclick = function() {
            var mixing=button.dataset.tab==="mix";
            if(mixing!==(root.dataset.view==="mix"))sharedLevels.forEach(function(place){place(mixing);});
            root.dataset.view = button.dataset.tab;
            if (button.dataset.tab==="presets") showSounds();
            refresh();
        };
    });
    // The host's own select is the single loading path for all three controls.
    var tree = root.querySelector(".hb-presets");
    var groups = JSON.parse(tree.querySelector(".hb-results").dataset.groups);
    groups["urn:helm-bass:mod-dwarf:live-fast#default"] = "Live + MIDI / CV";
    var categories = tree.querySelector(".hb-categories");
    var branch = tree.querySelector(".hb-branch");
    var items = tree.querySelector(".hb-items");
    var ratings = JSON.parse(items.dataset.ratings || "{}");
    var cpu = tree.querySelector(".hb-cpu");
    var mine = "My presets";
    var originals = tree.querySelector(".hb-original");
    var originalList = tree.querySelector(".hb-original-list");
    var search = tree.querySelector(".hb-search");
    var isOriginal = function(name) { return name.indexOf("Original / ")===0; };
    function scope(name) { return name===mine ? mine : isOriginal(name) ? "Original" : "Factory"; }
    var folder = "Synth Bass";
    function groupOf(uri) {
        return Object.prototype.hasOwnProperty.call(groups,uri) ? groups[uri] : mine;
    }
    function locked() {
        return bank.disabled || event.icon.find('[mod-role=presets]').data('enabled') === false;
    }
    function choose(uri) {
        if (locked()) return;
        bank.value = uri;
        if (bank.value) bank.dispatchEvent(new Event("change",{bubbles:true}));
    }
    function expand(which,open) {
        branch.setAttribute("aria-expanded",String(!which && open));
        originals.setAttribute("aria-expanded",String(which && open));
        categories.hidden=which || !open;
        originalList.hidden=!which || !open;
    }
    function browse(label) {
        folder=label;
        search.value="";
        items.scrollTop=0;
        expand(isOriginal(folder),folder!==mine);
        showSounds();
    }
    branch.onclick=function() {
        if (categories.hidden) browse("Synth Bass");
        else expand(false,false);
    };
    originals.onclick=function() {
        if (originalList.hidden) browse("Original / Bass");
        else expand(true,false);
    };
    function folders(menu,names) {
        names.forEach(function(label) {
            var b=document.createElement("button");
            b.type="button";
            b.dataset.folder=label;
            b.textContent=label.replace(/^Original \/ /,"");
            b.title="Browse "+label+" without loading a sound.";
            b.appendChild(document.createElement("small"));
            menu.appendChild(b);
        });
    }
    folders(categories, JSON.parse(tree.querySelector(".hb-results").dataset.order));
    folders(originalList, JSON.parse(originalList.dataset.order));
    tree.querySelectorAll("[data-folder]").forEach(function(b) {
        b.onclick=function() { browse(b.dataset.folder); };
    });
    search.oninput=function() { items.scrollTop=0;showSounds(); };
    if (cpu) cpu.onchange=search.oninput;
    ["keydown","keyup","mousedown","pointerdown"].forEach(function(name) {
        search.addEventListener(name,function(e) { e.stopPropagation(); });
    });
    var collator = new Intl.Collator("en",{numeric:true,sensitivity:"base"});
    function showSounds() {
        var counts=Object.create(null), total=0, originalTotal=0, selected=null;
        var query=search.value.toLowerCase().trim();
        if (cpu) cpu.disabled=folder===mine;
        var filter=cpu && !cpu.disabled && cpu.value;
        items.textContent="";
        Array.prototype.slice.call(bank.options).sort(function(a,b) {
            return collator.compare(a.text,b.text);
        }).forEach(function(opt) {
            if (!opt.value) return;
            var group=groupOf(opt.value);
            var rating=ratings[opt.value];
            if (filter && group!==mine && rating!==filter) return;
            counts[group]=(counts[group] || 0)+1;
            if (isOriginal(group)) originalTotal++;
            else if (group!==mine) total++;
            var label=isOriginal(group) ? opt.text.replace(/^Original · /,"") : opt.text;
            if (query ? scope(group)!==scope(folder) || !label.toLowerCase().includes(query) : group!==folder) return;
            var b=document.createElement("button");
            b.type="button";
            b.title=opt.text;
            if (rating) {
                b.dataset.cpu=rating;
                b.title+=" · Relative CPU load: "+rating+" (ARM emulator)";
            }
            var id=opt.value.indexOf(pcPrefix)===0 ? opt.value.slice(pcPrefix.length) : "";
            if (id!=="" && Number(id)<48) {
                b.dataset.pc="PC "+id;
                b.title+=" · MIDI PC "+id+" · 1-based display "+(Number(id)+1);
            }
            var input = {6:"CV Gate",7:"CV Trigger"}[id];
            if (input) b.title += " (" + input + ")";
            b.dataset.uri=opt.value;
            b.appendChild(document.createElement("span")).textContent=label + (input ? " · " + input : "");
            b.disabled=locked() || opt.disabled;
            b.setAttribute("aria-pressed",String(opt.selected));
            if (opt.selected) selected=b;
            b.onclick=function(){ choose(opt.value); };
            items.appendChild(b);
        });
        branch.querySelector("small").textContent=total;
        originals.querySelector("small").textContent=originalTotal;
        tree.querySelectorAll("[data-folder]").forEach(function(b) {
            b.setAttribute("aria-pressed",String(b.dataset.folder===folder));
            b.querySelector("small").textContent=counts[b.dataset.folder] || 0;
        });
        tree.querySelector(".hb-results .hb-head span").textContent=query ? scope(folder) : folder;
        tree.querySelector(".hb-results small").textContent=items.children.length+(items.children.length===1?" sound":" sounds");
        if (!items.children.length)
            items.appendChild(document.createElement("p")).textContent=query || filter ?
                "No matching sounds.":"Save a sound in MOD settings to see it here.";
        if (selected && items.clientHeight) {
            var top=selected.offsetTop-items.offsetTop;
            if (top<items.scrollTop || top+selected.offsetHeight>items.scrollTop+items.clientHeight)
                items.scrollTop=top;
        }
    }
    function followSelection() {
        if (bank.value) {
            var scopeBefore=scope(folder);
            folder=groupOf(bank.value);
            if (cpu && folder!==mine && cpu.value!==ratings[bank.value]) cpu.value="";
            if (scope(folder)!==scopeBefore || !bank.selectedOptions.length ||
                bank.selectedOptions[0].text.toLowerCase().indexOf(search.value.toLowerCase().trim())<0)
                search.value="";
            if (folder!==mine) expand(isOriginal(folder),true);
        }
        showSounds();
    }
    bank.addEventListener("change",followSelection);
    root.querySelectorAll("[data-step]").forEach(function(button) {
        button.onclick = function() {
            var n = bank.options.length - 1;
            if (!n) return;
            var step = Number(button.dataset.step);
            var i = bank.selectedIndex;
            if (i < 1) i = step === 1 ? 0 : 1;
            choose(bank.options[1 + (i - 1 + step + n) % n].value);
        };
    });
    // MOD marks externally selected presets with a class, not a change event.
    new MutationObserver(function(records) {
        if (records.some(function(r){return r.target.tagName==="OPTION" && r.attributeName==="class";})) {
            var active = bank.querySelector("option.selected");
            bank.value = active ? active.value : "";
            followSelection();
        } else showSounds();
    }).observe(bank,{childList:true,attributes:true,attributeFilter:["class","disabled"],subtree:true});

    // Keep the quick selector and tree in step with saves, imports, renames
    // and deletions made in this instance's MOD settings window.
    var userList=event.settings && event.settings.find(".mod-preset-user")[0];
    if (userList) {
        new MutationObserver(function() {
            var active=userList.querySelector("[mod-uri].selected");
            var previous=bank.value;
            for (var i=bank.options.length-1;i>0;i--)
                if (groupOf(bank.options[i].value)===mine) bank.remove(i);
            userList.querySelectorAll('[mod-role=enumeration-option][mod-uri]').forEach(function(item) {
                var uri=item.getAttribute("mod-uri");
                if (!uri || groupOf(uri)!==mine) return;
                var opt=new Option(item.textContent.trim(),uri);
                opt.setAttribute("mod-role","enumeration-option");
                opt.setAttribute("mod-uri",uri);
                if (item===active) opt.className="selected";
                bank.add(opt);
            });
            bank.value=active ? active.getAttribute("mod-uri") : previous;
            if (bank.selectedIndex<0) bank.selectedIndex=0;
            followSelection();
        }).observe(userList,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:["mod-uri"]});
    }
    followSelection();
    event.ports.forEach(function(port) { state.update(port.symbol,port.value); });
}
