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
