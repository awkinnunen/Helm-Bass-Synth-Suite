// SPDX-License-Identifier: GPL-3.0-or-later
// Supply just the MOD widget events used by the bundled GUI callbacks.
'use strict';
const one=selector=>document.querySelector(selector);
const uri='urn:helm-bass:mod-dwarf:live-fast';
const programId=i=>i===presets.length-1?uri+'#default':presets[i][3]||uri+':preset-'+i;
const programIndex=value=>value===uri+'#default'?presets.length-1:presets.findIndex((entry,i)=>programId(i)===value);
const gui={jt:{},helm:{}},widgets=new Map();
let syncSelection=false;
function followPicker(){
 syncSelection=true;
 try{picker.dispatchEvent(new Event('change',{bubbles:true}))}finally{syncSelection=false}
}
function setupIds(){
 one('#helm .hb-strip').append($('outputPanel'));
 for(const [id,selector] of Object.entries({
   presets:'.hb-bank select',prev:'.hb-bank [data-step="-1"]',next:'.hb-bank [data-step="1"]',
   power:'.j9-foot',helmPower:'.hb-power',helmFull:'.hb-fullscreen',hostTempo:'.hb-clock-readout'
 }))one(selector).id=id;
}
// A display frame represents the end of its 256-sample block. If the
// block contains a pitch transition that has not played yet, retain the
// previous reading. This also covers a transition in a packet's first block.
function currentReading(q,p){
 const pos=p-q.at, index=Math.floor(pos/256);
 return q.lockEdges.some(edge=>edge>pos&&edge<(index+1)*256)?index-1:index;
}
let lastMeter=null,lastLock;
function updateMeters(q,p=0){
 const offset=q?p-q.at:0;
 let locked=false;
 if(q)for(const edge of q.lockEdges){
   if(edge>offset)break;
   locked=!locked;
 }
 if(locked!==lastLock){gui.jt.paint('pitch_lock',+locked);lastLock=locked}
 const index=q?currentReading(q,p):0;
 if(index<0)return;
 const meter=q?.meters[index];
 if(meter===lastMeter)return;
 lastMeter=meter;
 const [note,strikes,env,clock,morph]=meter||[-1,0,0,params['helm.host_bpm']||0,-1];
 gui.jt.paint('note',note);
 gui.jt.paint('strikes',strikes,!q);
 gui.jt.paint('env_meter',env);
 if(!q?.display||!graphs.active())gui.helm.update('morph_monitor',morph);
 gui.helm.update('clock_monitor',clock);
}
function showState(){
 for(const btn of document.querySelectorAll('.hb-nav button[data-tab]')){
   btn.setAttribute('aria-pressed',btn.dataset.tab===one('.hb-fast').dataset.view);
 }
}
function initPanels(){
 // The template changes its design width when its existing rows stack.
 function fit(host){
   const root=host.firstElementChild;
   const width=root.offsetWidth,height=root.offsetHeight;
   if(!width||!height||root.querySelector('.hb-expanded'))return;
   root.style.setProperty('--panel-scale',host.getBoundingClientRect().width/width);
   if(host.id==='helm')host.style.setProperty('--stack-ratio',width+'/'+height);
 }
 const observe=new ResizeObserver(entries=>{
   for(const {target} of entries){
     fit(target.matches('.hb-fast')?target.parentElement:target);
   }
 });
 for(const device of ['jt','helm']){
   const host=$(device);
   observe.observe(host);
   if(device==='helm')observe.observe(host.firstElementChild);
   const icon=[host];
   icon.find=selector=>{
     const items=Array.from(host.querySelectorAll(selector));
     items.data=()=>true;
     return items;
   };
   const rows=Object.keys(params).filter(k=>k.startsWith(device+'.')).map(k=>({symbol:k.split('.')[1],value:params[k]}));
   if(device==='helm')rows.push({symbol:'clock_monitor',value:0},{symbol:'morph_monitor',value:-1});
   (device==='helm'?startHelm:startJT)({type:'start',icon,data:gui[device],ports:rows},
     {set_port_value:(symbol,value)=>change(device+'.'+symbol,value)});
   for(const control of host.querySelectorAll('[mod-role="input-control-port"]')){
     bindControl(device+'.'+control.getAttribute('mod-port-symbol'),control);
   }
 }
 one('.hb-nav').addEventListener('click',showState);
 showState();
 bindControl('jt.enabled',$('power'));
 bindControl('helm.host_bpm',$('hostTempo'));
 keyboardButton($('helmPower'),'Enable Helm');
 $('helmPower').setAttribute('aria-pressed','true');
 $('helmPower').addEventListener('click',()=>one('.hb-power i').classList.toggle('on',helmEnabled));
 if(widgets.size!==Object.keys(ports).length)throw Error('Missing control');
 updateMeters(null);
}
function keyboardButton(el,label){
 el.setAttribute('role','button');el.tabIndex=0;
 if(label)el.setAttribute('aria-label',label);
 el.addEventListener('keydown',e=>{
   if(e.key===' '||e.key==='Enter'){e.preventDefault();e.stopPropagation();if(!e.repeat)el.click()}
 });
}
function bindControl(key,control){
 const [,name,lo,hi,def,,integer]=ports[key];
 const host=key==='helm.host_bpm';
 const panel=control.closest('.j9-unit,.hb-dial,label')||control;
 panel.dataset.key=key;
 const target=control.matches('select')?control:null;
 const dial=control.matches('.hb-pot,.j9-pot');
 const field=host?one('#hostTempo b'):panel.querySelector('.hb-number,.j9-value');
 widgets.set(key,{control,field,panel});
 if(target){
   target.onchange=()=>change(key,Number(target.value));
   return;
 }
 if(!dial&&!host){
   keyboardButton(control,key==='jt.enabled'?'Enable JT':null);
   if(key==='jt.release'){
     control.onclick=()=>{
       if(playing)worker.postMessage({type:'release',id:serial});
       control.classList.add('on');setTimeout(()=>control.classList.remove('on'),140);
     };
   } else control.onclick=()=>change(key,+!params[key]);
   return;
 }
 if(dial){
   control.tabIndex=0;
   for(const [k,v] of Object.entries({role:'slider','aria-valuemin':lo,'aria-valuemax':hi,'aria-orientation':'vertical'}))control.setAttribute(k,v);
   const curved=hi>=500&&lo>=0&&name.includes('(ms)');
   const norm=v=>Math.pow((v-lo)/(hi-lo),curved?.5:1);
   const actual=v=>lo+(hi-lo)*Math.pow(clamp(v,0,1),curved?2:1);
   control.ondblclick=()=>change(key,def);
   control.onkeydown=e=>{
     const delta=integer?1:(hi-lo)/(e.shiftKey?1000:100);
     const v={ArrowUp:params[key]+delta,ArrowRight:params[key]+delta,ArrowDown:params[key]-delta,ArrowLeft:params[key]-delta,Home:lo,End:hi,Delete:def}[e.key];
     if(v!==undefined){e.preventDefault();e.stopPropagation();change(key,v)}
   };
   control.onpointerdown=e=>{
     if(e.button!==0||!e.isPrimary)return;
     e.preventDefault();control.focus({preventScroll:true});control.setPointerCapture(e.pointerId);
     let y=e.clientY,n=norm(params[key]);
     control.onpointermove=me=>{
       if(me.pointerId!==e.pointerId)return;
       n=clamp(n+(y-me.clientY)/(me.shiftKey?1600:155),0,1);
       y=me.clientY;change(key,actual(n));
     };
     control.onlostpointercapture=()=>{control.onpointermove=null;control.classList.remove('moving')};
     control.classList.add('moving');
   };
 }
 // A temporary native edit field preserves live MOD readouts in the background.
 const trigger=host?control:field;
 keyboardButton(trigger,name+' · Enter an exact value');
 trigger.onclick=()=>{
   if(trigger.querySelector('input'))return;
   const input=make('input','precise',trigger);
   input.autocomplete='off';input.inputMode='decimal';input.setAttribute('aria-label',name);
   input.value=String(+params[key].toFixed(6));
   const initial=input.value;
   input.addEventListener('click',e=>e.stopPropagation());
   input.onkeydown=e=>{
     e.stopPropagation();
     if(e.key==='Escape'){input.value=initial;input.blur()}
     if(e.key==='Enter'){e.preventDefault();input.blur()}
   };
   input.onblur=()=>{
     const v=input.value.trim().replace(',','.');
     input.remove();
     if(v!==initial&&v!==''&&Number.isFinite(Number(v)))change(key,Number(v));
   };
   input.focus({preventScroll:true});input.select();
 };
}
function paintControl(key){
 const {control,field}=widgets.get(key),v=params[key];
 const [device,symbol]=key.split('.');
 const [,name,lo,hi,,,integer]=ports[key];
 if(device==='jt')gui.jt.paint(symbol,v,true);
 else gui.helm.update(symbol,v);
 if(key==='helm.host_bpm'||key==='helm.clock_source'||key==='helm.beats_per_minute'){
   const host=params['helm.host_bpm'];
   gui.jt.paint('legato_clock',params['helm.clock_source'] && host>=20 && host<=300 ? host : params['helm.beats_per_minute'],true);
 }
 if(key==='helm.host_bpm'){
   gui.helm.update('clock_monitor',v>=20&&v<=300?v:0);return;
 }
 if(control.matches('select'))control.value=String(v);
 else if(field){
   const sweep=Number(control.getAttribute('mod-widget-rotation'));
   control.style.transform='rotate('+(((v-lo)/(hi-lo)-.5)*sweep)+'deg)';
   if(device==='helm')text(field,integer?Math.round(v):v.toFixed(2));
   control.setAttribute('aria-valuenow',+v.toFixed(6));
   control.setAttribute('aria-valuetext',field.textContent);
 }else if(key!=='jt.release'){
   control.setAttribute('aria-pressed',!!v);
   control.classList.toggle('on',!!v);
   if(key==='jt.enabled')one('.j9-power i').classList.toggle('on',!!v);
 }
}
function refreshPanels(){
 for(const k of Object.keys(params))paintControl(k);
}
