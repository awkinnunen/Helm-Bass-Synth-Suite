// SPDX-License-Identifier: GPL-3.0-or-later
// IDs above 14 belong to this session. A preset carries the selected cycles,
// so deleting or reordering a library can never silently retarget a patch.
const hfWT=(()=>{
 const key='helm-bass-layout-study-wavetables.v1',dialog=$('wtManager');
 const keys=['helm.wave1','helm.wave2'];
 const select=k=>one('#helm select[mod-port-symbol="'+k.slice(5)+'"]');
 const records=new Map(),compiled=new Map();
 let serial=15,stored=[],temporary=false,raw=null,staged=null,plot=null,removal=0,request=0;
 const report=(msg='',bad=false)=>{text($('wtReport'),msg);$('wtReport').dataset.error=String(bad)};
 function register(w){
   for(const [id,item] of records)if(item.pcm===w.pcm)return id;
   let name=w.name,tail=2;
   while([...records.values()].some(t=>t.name===name))name=w.name.slice(0,55)+' ('+(tail++)+')';
   const id=serial++;records.set(id,{...w,name});return id;
 }
 function prepare(id){
   if(!compiled.has(id)){
     const bank=hfCycles.prepare(records.get(id));
     // Keep the preview and DSP data for at most two selections.
     if(compiled.size>=2)compiled.delete(compiled.keys().next().value);
     compiled.set(id,bank);
   }
   return compiled.get(id);
 }
 function menus(){
   for(const k of keys){
     const menu=select(k),desc=ports[k],old=menu.value;
     menu.querySelectorAll('optgroup[data-custom]').forEach(g=>g.remove());
     desc[3]=14;desc[5].splice(15);
     const items=[...records].filter(([id])=>stored.includes(id)||params[k]===id);
     for(const local of [true,false]){
       const entries=items.filter(([id])=>stored.includes(id)===local);
       if(!entries.length)continue;
       const group=make('optgroup','',menu);group.dataset.custom='1';group.label=local?'My wavetables':'From this preset';
       for(const [id,w] of entries){
         const name=w.name;
         group.append(new Option(name,String(id)));
         desc[3]=Math.max(desc[3],id);
         desc[5].push([id,name]);
       }
     }
     menu.value=old;
   }
 }
 try{
   const list=JSON.parse(localStorage.getItem(key)||'[]');
   if(!Array.isArray(list))throw Error();
   for(const w of list){const id=register(hfCycles.sanitize(w));if(!stored.includes(id))stored.push(id);}
 }catch{temporary=true}
 function persist(next){
   if(!temporary){
     try{localStorage.setItem(key,JSON.stringify(next.map(id=>records.get(id))))}
     catch{report('Storage is full or unavailable. Export your preset as JSON to keep its tables.',true);return false}
   }
   stored=next;
   return true;
 }
 function snapshot(){
   const out={};
   for(const k of keys)if(params[k]>=15)out[k]=records.get(params[k]);
   return Object.keys(out).length?{userTables:out}:{};
 }
 function validate(input){
   const out={};
   for(const k of keys)if(input.params[k]>=15)out[k]=hfCycles.sanitize(input.userTables?.[k]);
   return Object.keys(out).length?{userTables:out}:{};
 }
 function recall(values,saved){
   for(const k of keys)if(saved?.userTables?.[k])values[k]=register(saved.userTables[k]);
   for(const id of records.keys())if(!stored.includes(id)&&!keys.some(k=>values[k]===id)){
     records.delete(id);compiled.delete(id);
   }
   menus();
 }
 function audio(src){
   const out={};
   for(const [i,k] of keys.entries())if(src[k]>=15)out['wt'+(i+1)]=prepare(src[k]).out;
   return out;
 }
 function graph(el,points,cursor){
   const c=el.getContext('2d'),width=el.width,height=el.height;
   c.clearRect(0,0,width,height);
   c.beginPath();c.moveTo(0,height/2);c.lineTo(width,height/2);
   c.strokeStyle='#405663';c.lineWidth=1;c.stroke();
   if(!points)return;
   const p=cursor*7,k=Math.min(6,Math.floor(p)),a=points[k],b=points[k+1];
   c.beginPath();
   for(let j=0;j<=128;j++){
     const i=j&127,v=a[i]+(b[i]-a[i])*(p-k);
     c.lineTo(width*j/128,height*(.5-v/270));
   }
   c.strokeStyle='#65ebd6';c.lineWidth=3;c.stroke();
   c.lineTo(width,height/2);c.lineTo(0,height/2);c.closePath();c.fillStyle='#48e3ce20';c.fill();
 }
 function preview(){
   const t=+$('wtPosition').value/100;
   $('wtRead').value=t.toFixed(2);
   graph($('wtPreview'),plot,t);
 }
 function enable(){
   for(const id of ['wtAdd','wtUse1','wtUse2'])$(id).disabled=!staged||!$('wtName').value.trim();
 }
 function generate(){
   staged=plot=null;report();
   try{
     if(!raw)throw Error('Choose a WAV to load.');
     const n=+$('wtLength').value;
     staged=hfCycles.pack(raw,n);
     plot=hfCycles.prepare(staged).preview;
     const frames=staged.frames;
     text($('wtSource'),frames+' cycle'+(frames===1?'':'s')+' × '+n+' samples');
     if(frames===1)report('Single cycle. WT Pos will keep the same shape.');
     else if(!raw.hint)report('Check the cycle length before adding. The preview follows WT Pos.');
   }catch(e){staged=null;text($('wtSource'),'No preview');report(e.message,true)}
   preview();enable();
 }
 function clear(){
   request++;raw=staged=plot=null;$('wtImport').hidden=true;$('wtFile').value='';report();
 }
 function cancel(){removal=0;$('wtAsk').hidden=true}
 async function load(file){
   if(!file)return;
   clear();cancel();const ticket=request;
   try{
     if(file.size>16*1024*1024)throw Error('Choose a wavetable WAV up to 16 MB.');
     const buffer=await file.arrayBuffer();if(ticket!==request||!dialog.open)return;
     raw=hfCycles.readWave(buffer);
     const n=hfCycles.guess(raw,file.name);
     const choices=new Set([raw.hint,raw.count,n,2048,1024,512,256,128,64,4096,8192,600]);
     const valid=[...choices].filter(v=>v>=32&&v<=8192&&raw.count%v===0&&raw.count/v<=4096).sort((a,b)=>a-b);
     if(!valid.length)throw Error('No matching cycle length. Use one cycle or a bank with equal frames.');
     $('wtLength').replaceChildren(...valid.map(v=>new Option(v+(v===raw.count?' · Single':v===n?' · Auto':''),v)));
     $('wtLength').value=String(n||valid[0]);
     $('wtName').value=file.name.replace(/\.wave?$/i,'').trim().slice(0,48)||'My table';
     $('wtPosition').value=50;$('wtImport').hidden=false;generate();
   }catch(e){report(e.message||'Cannot read this WAV.',true)}
 }
 function assign(id,n){
   change(keys[n-1],id);
   if(!temporary)dialog.close();
   else {report('Session only. Save a JSON preset before closing the browser.',true);list()}
 }
 function save(n){
   if(!staged||!$('wtName').value.trim())return;
   const id=register(hfCycles.sanitize({name:$('wtName').value.trim(),...staged}));
   const exists=stored.includes(id);
   if(!exists&&!persist([id,...stored])){
     if(!keys.some(k=>params[k]===id))records.delete(id);
     return;
   }
   menus();clear();list();
   const msg=records.get(id).name+(exists?' is already in My tables.':' added to My tables.');
   if(n){assign(id,n);if(!dialog.open)notify('OSC '+n+' · '+records.get(id).name);}
   else report(msg);
 }
 function confirmRemoval(id){
   removal=id;
   const uses=keys.flatMap((k,i)=>params[k]===id?['OSC '+(i+1)]:[]);
   text($('wtQuestion'),'Delete “'+records.get(id).name+'” from My tables?');
   text($('wtImpact'),(uses.length?uses.join(' and ')+(uses.length>1?' switch':' switches')+' to Sine. ':'')+'The original WAV and copies in saved presets will stay intact.');
   $('wtAsk').hidden=false;
   $('wtCancel').focus();$('wtAsk').scrollIntoView({block:'nearest'});
 }
 function remove(){
   const id=removal;
   if(!stored.includes(id)||!persist(stored.filter(v=>v!==id)))return;
   for(const k of keys)if(params[k]===id)change(k,0);
   const name=records.get(id).name;
   compiled.delete(id);records.delete(id);menus();cancel();list();
   report('Removed '+name+' from My tables.');
   $('wtBrowse').focus({preventScroll:true});
 }
 function list(){
   const box=$('wtList');box.replaceChildren();cancel();
   text($('wtCount'),stored.length);
   if(temporary){text($('wtLocal'),'Session only');$('wtLocal').classList.add('wttemp')}
   for(const id of stored){
     const w=records.get(id),row=make('div','wtitem',box);
     const el=make('canvas','',row);el.width=136;el.height=72;el.setAttribute('aria-hidden','true');
     const flat=new Int16Array(bytes(w.pcm).buffer);
     const point=Array.from({length:128},(_,j)=>flat[4*256+2*j]/256);
     graph(el,[point,point],0);
     const info=make('div','wtdata',row);
     make('b','',info,w.name).title=w.name;
     make('small','',info,w.frames+' × '+w.n+' samples');
     const buttons=make('div','wtact',row);
     for(const [i,k] of keys.entries()){
       const use=make('button','',buttons,'OSC '+(i+1));use.type='button';
       use.setAttribute('aria-pressed',String(params[k]===id));
       use.setAttribute('aria-label','Use '+w.name+' on oscillator '+(i+1));
       use.onclick=()=>assign(id,i+1);
     }
     const del=make('button','wtremove',buttons);del.type='button';
     del.innerHTML=svg('M3 6H21M9 6V3H15V6M5 6L6 21H18L19 6M10 10V17M14 10V17');
     del.title='Delete '+w.name;del.setAttribute('aria-label',del.title);
     del.onclick=()=>confirmRemoval(id);
   }
 }
 $('wtBrowse').onclick=()=>$('wtFile').click();
 $('wtFile').onchange=e=>load(e.target.files[0]);
 $('wtName').oninput=enable;$('wtLength').onchange=generate;
 $('wtClear').onclick=clear;$('wtPosition').oninput=preview;
 $('wtCancel').onclick=cancel;$('wtDelete').onclick=remove;
 $('wtAdd').onclick=()=>save(0);$('wtUse1').onclick=()=>save(1);$('wtUse2').onclick=()=>save(2);
 dialog.ondragover=e=>{e.preventDefault();dialog.classList.add('wtdrag')};
 dialog.ondragleave=e=>{if(!(e.relatedTarget instanceof Node)||!dialog.contains(e.relatedTarget))dialog.classList.remove('wtdrag')};
 dialog.ondrop=e=>{e.preventDefault();e.stopPropagation();dialog.classList.remove('wtdrag');load(e.dataTransfer.files[0])};
 dialog.onclose=()=>{clear();cancel();dialog.classList.remove('wtdrag')};
 dialog.oncancel=e=>{if(removal){e.preventDefault();cancel()}};
 function open(){clear();list();dialog.showModal();$('wtBrowse').focus();dialog.scrollTop=0}
 return {open,validate,recall,audio,snapshot,menus,preview:id=>prepare(id).preview};
})();
