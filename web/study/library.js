// SPDX-License-Identifier: GPL-3.0-or-later
const hfLibrary=(()=>{
 const {clean,auto,key,features,levels,inputs}=hfMetadata;
 const fields=['author','category','description','version','license','tags'];
 const title=k=>k[0].toUpperCase()+k.slice(1);
 const editor=k=>$('meta'+title(k));
 const cpuHelp='Relative JT + Helm work in QEMU Cortex-A35, in ARM instructions per stereo frame. Higher mean of two bass clips, P99 across 256-frame blocks. Other settings use an estimate. No Dwarf load has been measured.';
 const bits=v=>v.sfPolicy==='allS'?0:v.sfPolicy==='allF'?0xffffffff:(v.sfMask??0xaaaaaaaa)>>>0;
 const bankNames=['All sounds','My presets','Factory','Original'];
 const facets={category:'All categories',author:'All authors',tag:'All tags',input:'All inputs'};
 const collator=new Intl.Collator('en',{sensitivity:'base',numeric:true});
 const panel=$('hfLibrary'),list=$('libList'),search=$('libSearch'),detail=$('libDetail');
 const filter=k=>$('lib'+title(k));
 const cpu=new Set(),required=new Set();
 const factory=new Map(),catalog=new Map();
 let initialized=false,stale=true,changed=true,reveal=true,rows=[],bank='All sounds',sort='',dir=1,preview='',previous='';
 const source=id=>typeof id==='string'&&Object.hasOwn(originalCredits,id)?id:'';
 const srcOf=item=>source(item?.origin);
 const credits=id=>{
  const item=factory.get(id);
  return item?'Original · '+[item.name,item.meta.author||'Author unspecified',item.meta.license].join(' · '):'';
 };
 function validate(input,p){
  const origin=srcOf(input);
  return {meta:clean(input.meta),auto:auto(p,!!input.sfOn,bits(input)),...(origin?{origin}:{})};
 }
 function snapshot(name){
  const data={};
  for(const field of fields)data[field]=editor(field).value;
  const origin=srcOf(catalog.get(picker.value));
  return {name,params:{...params},meta:clean(data),auto:auto(params,hfMode,hfBits()),...(origin?{origin}:{}),
   ...hfWT.snapshot(),sfScale:hfScale.snapshot(),sfOn:hfMode,sfMask:hfMask,sfPolicy:hfPolicy};
 }
 function cpuBadge(parent,level){
  const el=make('span','lib-level',parent);
  el.dataset.cpu=level;
  const bars=make('span','lib-bars',el);
  bars.setAttribute('aria-hidden','true');
  for(let i=0;i<3;i++)make('i','',bars).classList.toggle('on',i<=levels.indexOf(level));
  make('span','',el,level);
  return el;
 }
 function chip(parent,label,cls=''){make('span','lib-chip '+cls,parent,label)}
 function edit(){
  ensure();
  const item=catalog.get(picker.value);
  const meta=item?.meta||clean();
  for(const k of fields)editor(k).value=k==='tags'?meta.tags.join(meta.tags.join(', ').length>240?',':', '):meta[k];
  const info=auto(params,hfMode,hfBits()),box=$('metaAuto');
  box.replaceChildren();make('b','',box,info.arm.measured?'ARM profile':'CPU estimate');cpuBadge(box,info.cpu);
  chip(box,info.input,'lib-input');for(const f of info.features)chip(box,f);
  const reference=credits(srcOf(item));
  $('metaSource').hidden=!reference;text($('metaSource'),reference);
  text($('libEditTitle'),picker.value.startsWith('user')?'Edit preset':'Save preset');
 }
 function optionLabels(values){
  const groups=new Map();
  for(const value of values)if(value&&!groups.has(key(value)))groups.set(key(value),value);
  return [...groups.values()].sort(collator.compare);
 }
 function item(id,name,bank,p,sf,meta,origin='',pc=null,tableNames=[],mask){
  const info=auto(p,sf,mask);
  meta=clean(meta);
  const wave=n=>tableNames[n-1]||ports['helm.wave'+n][5].find(v=>v[0]===p['helm.wave'+n])?.[1]||'User table';
  const waves=[wave(1),wave(2)];
  const all=[name,bank,meta.author,meta.category,meta.license,meta.version,meta.description,...meta.tags,
    info.input,info.cpu,...info.features,...waves,pc===null?'':'PC '+pc];
  return {id,name,bank,meta,origin,pc,waves,...info,query:key(all.join(' '))};
 }
 function buildFactory(){
  presets.forEach(([label,group,p,uri,local],i)=>{
   const id=programId(i),origin=source(id),category=group.replace(/^Original \/ /,'');
   if(local){
    const row=item(id,label,'My presets',p,local.sfOn,local.meta,'',null,[],bits(local));
    if(group==='Arp'&&!row.features.includes('Arp'))row.features.push('Arp');
    factory.set(id,row);return;
   }
   const meta=origin?{category,...originalCredits[id]}:{category};
   factory.set(id,item(id,label.replace(/^Original · /,''),origin?'Original':'Factory',p,false,meta,origin,i<48?i:null));
  });
 }
 function ensure(){
  if(!stale)return;
  catalog.clear();
  const add=entry=>catalog.set(entry.id,entry);
  const user=(id,entry)=>add(item(id,entry.name,'My presets',entry.params,entry.sfOn,entry.meta,srcOf(entry),null,
    ['helm.wave1','helm.wave2'].map(k=>entry.userTables?.[k]?.name),bits(entry)));
  custom.forEach((v,i)=>user('user'+i,v));
  if(imported)user('imported',imported);
  add(item('live','Static/Follow · Bass Start','My presets',live,true,{category:'Rhythmic',
    description:'Play a steady bass note. S steps use stored pitches. F steps follow the bass at each step boundary.',tags:['bass','sequenced']}));
  add(item('wt',wtExample.name,'My presets',wtExample.params,true,{category:'Rhythmic',
    description:'Hold a bass note and listen to both wavetables. LFO 3 scans their positions in opposite directions, in sync with the steps.',tags:['bass','sequenced','glide']}));
  for(const entry of factory.values())add(entry);
  const entries=[...catalog.values()];
  for(const [k,label] of Object.entries(facets)){
   const select=filter(k),old=select.value;
   const values=k==='input'?inputs:optionLabels(entries.flatMap(e=>k==='tag'?e.meta.tags:e.meta[k]));
   select.replaceChildren(new Option(label,''));
   for(const v of values)select.add(new Option(v,key(v)));
   if(values.some(v=>key(v)===old))select.value=old;
   if(k==='category')$('metaCategories').replaceChildren(...values.map(t=>new Option(t,t)));
  }
  stale=false;changed=true;
 }
 function invalidate(){stale=changed=reveal=true;preview='';previous=''}
 function select(){preview='';reveal=true}
 function button(parent,cls,label,run){
  const b=make('button',cls,parent,label);b.type='button';b.onclick=run;return b;
 }
 function setFilters(){
  changed=true;reveal=false;preview='';list.scrollTop=0;refresh();
 }
 function reset(){
  bank=bankNames[0];search.value='';cpu.clear();required.clear();
  for(const k in facets)filter(k).value='';
  sort='';dir=1;setFilters();
 }
 function renderRows(){
  const terms=key(search.value.trim()).split(/\s+/).filter(Boolean);
  const {category,author,tag,input}=Object.fromEntries(Object.keys(facets).map(k=>[k,filter(k).value]));
  const matches=[...catalog.values()].filter(e=>
   (!category||key(e.meta.category)===category)&&(!author||key(e.meta.author)===author)&&
   (!tag||e.meta.tags.some(t=>key(t)===tag))&&(!input||key(e.input)===input)&&
   (!cpu.size||cpu.has(e.cpu))&&[...required].every(f=>e.features.includes(f))&&terms.every(t=>e.query.includes(t)));
  for(const b of $('libBanks').children){
   b.setAttribute('aria-pressed',String(b.dataset.bank===bank));
   text(b.lastChild,b.dataset.bank===bankNames[0]?matches.length:matches.filter(e=>e.bank===b.dataset.bank).length);
  }
  for(const k in facets)filter(k).classList.toggle('lib-chosen',!!filter(k).value);
  for(const [id,set] of [['libCpu',cpu],['libFeatures',required]])
   for(const b of $(id).children)b.setAttribute('aria-pressed',String(set.has(b.textContent)));
  $('libReset').disabled=!(terms.length||author||category||tag||input||cpu.size||required.size||bank!==bankNames[0]||sort||search.value);
  rows=matches.filter(e=>bank===bankNames[0]||e.bank===bank);
  if(sort)rows.sort((a,b)=>{
   const cmp=sort==='cpu'?a.arm.work-b.arm.work:
    sort==='name'?collator.compare(a.name,b.name):collator.compare(a.meta.category,b.meta.category);
   return dir*cmp||collator.compare(a.name,b.name);
  });
  for(const el of panel.querySelectorAll('[data-sort]')){
   el.dataset.order=el.dataset.sort!==sort?'':dir===1?'asc':'desc';
   el.setAttribute('aria-pressed',String(!!el.dataset.order));
  }
  text($('libCount'),rows.length+(rows.length===1?' sound':' sounds'));
  const fragment=document.createDocumentFragment();
  for(const entry of rows){
   const line=make('div','lib-row lib-grid',fragment);
   line.dataset.id=entry.id;line.setAttribute('role','listitem');
   const sound=button(line,'lib-load',null,()=>load(entry.id));
   sound.disabled=picker.disabled;
   const name=make('span','lib-name',sound);
   make('span','lib-text',name,entry.name);
   if(entry.pc!==null)make('span','lib-program',name,'PC '+entry.pc);
   if(entry.id==='imported')make('span','lib-program',name,'JSON');
   make('span','lib-category',sound,entry.meta.category||'—');
   cpuBadge(sound,entry.cpu);
   const more=button(line,'lib-more',null,()=>{
    preview=preview===entry.id?'':entry.id;show();
   });
   more.setAttribute('aria-label','Details for '+entry.name);
   more.append(infoIcon.cloneNode(true));
  }
  list.replaceChildren(fragment);list.hidden=!rows.length;$('libEmpty').hidden=!!rows.length;
  previous='';changed=false;
 }
 function load(id){
  if(picker.disabled||!catalog.has(id))return;
  picker.value=id;
  picker.dispatchEvent(new Event('change',{bubbles:true}));
 }
 function show(){
  const id=preview||picker.value,entry=catalog.get(id);
  if(!entry)return;
  const playingNow=id===picker.value;
  const meta=entry.meta,info=playingNow?auto(params,hfMode,hfBits()):entry;
  if(previous!==id)detail.scrollTop=0;
  previous=id;
  for(const node of list.children){
   const loaded=node.dataset.id===picker.value,peek=node.dataset.id===preview;
   node.classList.toggle('lib-current',loaded);node.classList.toggle('lib-preview',peek);
   node.firstChild.setAttribute('aria-pressed',String(loaded));
   node.lastChild.setAttribute('aria-pressed',String(peek));
   if(loaded&&reveal){
    const y=node.offsetTop;
    if(y<list.scrollTop||y+node.offsetHeight>list.scrollTop+list.clientHeight)list.scrollTop=y-list.clientHeight/3;
   }
  }
  reveal=false;
  const user=id.startsWith('user'),imported=id==='imported';
  const dirty=playingNow&&!$('revert').disabled;
  text($('libStatus'),playingNow?(dirty?'Edited preset':'Loaded preset'):'Preset details');
  $('libBack').hidden=!preview;
  const content=document.createDocumentFragment();
  make('div','lib-title',content,entry.name);
  make('div','lib-by',content,[imported?'Imported':entry.bank,meta.author].filter(Boolean).join(' · '));
  const box=make('div','lib-cost lib-line',content);
  make('b','',box,info.arm.measured?'ARM profile':'CPU estimate');cpuBadge(box,info.cpu);
  if(info.arm.measured){
   const metrics=make('div','lib-metrics',box);
   make('span','',metrics,'Mean '+info.arm.work);make('span','',metrics,'P99 '+info.arm.p99);
   make('span','',metrics,'instr/frame');
  }
  studyHint(box,'ARM workload',cpuHelp);
  const attrs=make('dl','lib-attrs',content);
  const pair=(k,v)=>{if(v){make('dt','',attrs,k);make('dd','',attrs,v)}};
  pair('Category',meta.category);pair('Input',info.input);
  if(entry.pc!==null)pair('Program','PC '+entry.pc);
  pair('Version',meta.version);pair('License',meta.license);
  const flags=make('div','lib-chips',content);
  for(const f of info.features)chip(flags,f);
  if(meta.description)make('p','lib-notes',content,meta.description);
  if(meta.tags.length){
   const tags=make('div','lib-tags',content);
   for(const t of meta.tags)button(tags,'lib-tag','#'+t,()=>{filter('tag').value=key(t);setFilters()});
  }
  if(!playingNow||!dirty)make('div','lib-waves',content,'OSC 1 · '+entry.waves[0]+'    /    OSC 2 · '+entry.waves[1]);
  if(entry.origin&&entry.bank!=='Original')make('div','lib-credit',content,credits(entry.origin));
  detail.replaceChildren(content);
  text($('libAction'),playingNow?(user?'Edit preset':'Save as…'):'Load preset');
  $('libAction').onclick=()=>playingNow?$('save').click():load(id);
 }
 function refresh(){
  if(!initialized||!panel.getClientRects().length)return;
  ensure();
  if(changed)renderRows();
  show();
 }
 let infoIcon;
 function init(){
  buildFactory();
  infoIcon=document.createElementNS('http://www.w3.org/2000/svg','svg');
  infoIcon.setAttribute('viewBox','0 0 20 20');infoIcon.setAttribute('aria-hidden','true');
  infoIcon.innerHTML='<circle cx="10" cy="10" r="7.5"/><path d="M10 9v5M10 6v.4"/>';
  for(const name of bankNames){
   const b=button($('libBanks'),'',name,()=>{bank=name;setFilters()});
   b.dataset.bank=name;make('span','',b);
  }
  for(const [id,labels,set] of [['libCpu',levels,cpu],['libFeatures',features,required]]){
   for(const t of labels){
    const b=button($(id),'',t,()=>{if(set.has(t))set.delete(t);else set.add(t);setFilters()});
    if(id==='libCpu')b.dataset.cpu=t;
   }
  }
  for(const k in facets)filter(k).onchange=setFilters;
  for(const b of panel.querySelectorAll('[data-sort]'))b.onclick=()=>{
   const v=b.dataset.sort;dir=sort===v?-dir:1;sort=v;setFilters();
  };
  search.oninput=setFilters;
  search.onkeydown=e=>{
   if(e.key==='Enter'&&rows.length){e.preventDefault();load(rows[0].id)}
   if(e.key==='ArrowDown'){e.preventDefault();list.querySelector('.lib-load')?.focus()}
  };
  list.onkeydown=e=>{
   const delta={ArrowDown:1,ArrowUp:-1}[e.key];if(!delta)return;
   e.preventDefault();
   const line=e.target.closest('.lib-row');
   (delta>0?line.nextElementSibling:line.previousElementSibling)?.firstChild.focus();
  };
  $('libReset').onclick=reset;$('libEmpty').querySelector('button').onclick=reset;
  $('libBack').onclick=()=>{preview='';show()};
  for(const name of ['prev','next'])$(name).addEventListener('click',e=>{
   if(!panel.getClientRects().length)return;
   e.stopImmediatePropagation();
   if(!rows.length)return;
   const index=rows.findIndex(x=>x.id===picker.value),delta=name==='next'?1:-1;
   load(rows[index===-1?(delta===1?0:rows.length-1):(index+rows.length+delta)%rows.length].id);
  },true);
  studyHint($('libCpuTitle'),'CPU estimate',cpuHelp);
  studyHint($('prev'),'Previous preset','In Library, step back through the filtered results. Elsewhere, step through all presets.');
  studyHint($('next'),'Next preset','In Library, step forward through the filtered results. Elsewhere, step through all presets.');
  studyHint($('metaAuto'),'CPU estimate',cpuHelp);
  studyHint($('libCpu'),'CPU filter','Select one or more classes. '+cpuHelp);
  studyHint($('libFeatures'),'Features','A preset must have every selected feature. Click again to remove a filter.');
  initialized=true;
 }
 return {init,edit,invalidate,validate,snapshot,refresh,select};
})();
