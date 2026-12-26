function (event) {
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
 const envelopes={amp:0,fil:2,mod:4}, lfos={mono_lfo_1:6,mono_lfo_2:8,poly_lfo:10};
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
     path(t=>level(.86*wave(type,t)),192,live,.5);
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
     const live=frame && (i!==10||voice);
     line(0,.5,1,.5);
     if(kind>=11){
       if(!live){history.length=0;return}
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
     if(!pages.has(root.dataset.view))pages.set(root.dataset.view,new Set());
     pages.get(root.dataset.view).add(canvas);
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
    var hint = root.querySelector(".hb-guide span");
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
    function refresh() {
        pending = false;
        var mode = Math.round(values.mode);
        var tips = {
            presets: ["MIDI input · Select JT Live for the five-cable bass setup.", "CV Gate · Sustain requires a held gate. Select JT Live for bass.", "CV Trigger · Use JT Sync for short notes.", "JT Live · Audio, pitch, envelope and trigger. Connect FAD for crossfade."][mode],
            motion:"Set a depth in Matrix to hear an LFO or the mod envelope. Beat divisions follow Rhythm.",
            matrix:"Columns are sources. Turn right for positive depth or left for negative. Zero disconnects a route.",
            steps:"Set a Steps depth in Matrix. Length sets the active steps. Tempo follows Rhythm.",
            rhythm: mode===0 ? "Hold a MIDI chord. Repeat sets the loop length. Resample captures fresh audio." :
                "One bass note runs across Octaves. Repeat loops the audio until the next Resample.",
            live:mode===3 && values.filter_lock ? "Filter Lock restarts the filter envelope on pitch lock. Enable Filter and raise Sweep." : guidance[mode],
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
        hint.textContent = tips[root.dataset.view] || guidance[mode];
        var page = root.querySelector(".hb-" + root.dataset.view);
        page.querySelectorAll("canvas").forEach(draw);
        function dim(selector, inactive) {
            var node = root.querySelector(selector);
            if (node) node.classList.toggle("hb-dim", inactive);
        }
        var v=values;
        function dial(key,inactive) {
            root.querySelector('.hb-pot[mod-port-symbol="'+key+'"]').closest(".hb-dial").classList.toggle("hb-dim", !!inactive);
        }
        dial('beats_per_minute',tempo.follow);
        dim('select[mod-port-symbol="filter_shelf"]',v.filter_style!==2);
        dial('filter_blend',v.filter_style===2);
        ['mono_lfo_1','mono_lfo_2','poly_lfo','step_sequencer','arp','stutter','stutter_resample'].forEach(function(k) {
            dial((k==="step_sequencer"?"step":k)+"_frequency",v[k+"_sync"]);
            dim('select[mod-port-symbol="'+k+'_tempo"]',!v[k+"_sync"]);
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
        if ((symbol === "clock_monitor" || symbol === "morph_monitor") && values[symbol] === value) return;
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
        }
        if (!pending) {
            pending = true;
            requestAnimationFrame(refresh);
        }
    };
    root.querySelectorAll("[data-tab]").forEach(function(button) {
        button.onclick = function() {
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
    var mine = "My presets";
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
    function expand(open) {
        branch.setAttribute("aria-expanded",String(open));
        categories.hidden = !open;
    }
    branch.onclick = function() { expand(categories.hidden); };
    // Follow the bank order in the metadata without reordering MOD's selector.
    JSON.parse(tree.querySelector(".hb-results").dataset.order).forEach(function(label) {
        var b=document.createElement("button");
        b.type="button";
        b.dataset.folder=label;
        b.textContent=label;
        b.appendChild(document.createElement("small"));
        categories.appendChild(b);
    });
    tree.querySelectorAll("[data-folder]").forEach(function(b) {
        b.onclick=function() {
            folder=b.dataset.folder;
            items.scrollTop=0;
            showSounds();
        };
    });
    var collator = new Intl.Collator("en",{numeric:true,sensitivity:"base"});
    function showSounds() {
        var counts=Object.create(null), total=0, selected=null;
        items.textContent="";
        Array.prototype.slice.call(bank.options).sort(function(a,b) {
            return collator.compare(a.text,b.text);
        }).forEach(function(opt) {
            if (!opt.value) return;
            var group=groupOf(opt.value);
            counts[group]=(counts[group] || 0)+1;
            if (group!==mine) total++;
            if (group!==folder) return;
            var b=document.createElement("button");
            b.type="button";
            b.title=opt.text;
            var input = {3:"MIDI",4:"MIDI",6:"CV Gate",7:"CV Trigger"}[opt.value.split(":preset-")[1]];
            if (input) b.title += " (" + input + ")";
            b.dataset.uri=opt.value;
            b.appendChild(document.createElement("span")).textContent=opt.text + (input ? " · " + input : "");
            b.disabled=locked() || opt.disabled;
            b.setAttribute("aria-pressed",String(opt.selected));
            if (opt.selected) selected=b;
            b.onclick=function(){ choose(opt.value); };
            items.appendChild(b);
        });
        branch.querySelector("small").textContent=total;
        tree.querySelectorAll("[data-folder]").forEach(function(b) {
            b.setAttribute("aria-pressed",String(b.dataset.folder===folder));
            b.querySelector("small").textContent=counts[b.dataset.folder] || 0;
        });
        tree.querySelector(".hb-results .hb-head span").textContent=folder;
        tree.querySelector(".hb-results small").textContent=(counts[folder] || 0)+(counts[folder]===1?" sound":" sounds");
        if (!items.children.length)
            items.appendChild(document.createElement("p")).textContent="Save a sound in MOD settings to see it here.";
        if (selected && items.clientHeight) {
            var top=selected.offsetTop-items.offsetTop;
            if (top<items.scrollTop || top+selected.offsetHeight>items.scrollTop+items.clientHeight)
                items.scrollTop=top;
        }
    }
    function followSelection() {
        if (bank.value) {
            folder=groupOf(bank.value);
            if (folder!==mine) expand(true);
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
