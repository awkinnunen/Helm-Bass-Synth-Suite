// SPDX-License-Identifier: GPL-3.0-or-later
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright'), assert=require('node:assert/strict'),fs=require('node:fs');
const url=require('node:url').pathToFileURL(process.argv[2]||process.cwd()+'/Helm-Bass-Study.html').href;
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.BROWSER_BIN||undefined,headless:true,args:['--disable-dev-shm-usage','--mute-audio','--no-default-browser-check']});
 try{
  const p=await browser.newPage({offline:true,viewport:{width:1570,height:1010},acceptDownloads:true});
  p.setDefaultTimeout(5800);
  const errors=[];
  p.on('pageerror',err=>errors.push(err.message));
  p.on('request',req=>{if(/^https?:/.test(req.url()))errors.push(req.url())});
  p.on('dialog',async d=>{if(d.type()==='confirm')await d.accept();else{errors.push(d.message());await d.dismiss()}});
  const click=s=>p.click(s),fill=(id,t)=>p.fill('#'+id,t),text=s=>p.textContent(s),choose=(s,t)=>p.selectOption(s,t);
  const tab=()=>click('#helm [data-tab=presets]'),count=()=>p.locator('#libList .lib-row').count();
  const ready=()=>p.waitForSelector('#export:enabled'),selected=()=>p.inputValue('#presets');
  const reset=()=>click('#libReset'),feature=s=>click('#libFeatures button:text-is("'+s+'")');
  const cpu=s=>click('#libCpu [data-cpu='+s+']'),query=s=>fill('libSearch',s);
  const shot=async n=>{await p.mouse.move(7,7);await p.waitForTimeout(100);await p.screenshot({path:n+'.png',clip:{x:543,y:261,width:978,height:690}})};
  const json=async name=>{
   const [d]=await Promise.all([p.waitForEvent('download'),click('#savefile')]);await d.saveAs(name);return JSON.parse(fs.readFileSync(name,'utf8'));
  };
  const upload=async data=>{
   await click('#save');await p.setInputFiles('#presetfile',{name:'data.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
   await p.waitForSelector('#bank',{state:'hidden'});
   assert.equal(await selected(),'imported');
  };
  const boxes=async()=>assert.deepEqual(await p.evaluate(()=>{
   const root=document.querySelector('#hfLibrary'),bad=[];
   for(const e of root.querySelectorAll('.lib-box,.lib-filters button,.lib-options select,#libAction,#libSearch,#libChannel select')){
    const r=e.getBoundingClientRect(),a=root.getBoundingClientRect();
    if(r.left<a.left-1||r.right>a.right+1||r.top<a.top-1||r.bottom>a.bottom+1||e.scrollWidth-e.clientWidth>1)bad.push(e.id||e.className);
    if(!e.matches('.lib-box')&&!e.contains(document.elementFromPoint(r.x+r.width*.5,r.y+r.height*.5)))bad.push((e.id||e.innerText)+' pointer');
   }
   return bad;
  }),[]);
  await p.goto(url);await ready();
  assert.deepEqual(await p.evaluate(()=>{
   const errors=[];
   for(const [id,work,p99] of armBank.rows){
    Object.assign(params,live);loadPreset(id);
    const a=hfMetadata.auto(params,hfMode,hfBits()).arm;
    if(!a.measured||a.work!==work||a.p99!==p99)errors.push(id);
   }
   if(armBank.rows.length!==325)errors.push('missing bank');
   loadPreset('live');
   if(hfMetadata.auto(params,hfMode,hfBits()^1).arm.measured)errors.push('changed mask');
   return errors;
  }),[]);
  await tab();await boxes();assert.equal(await count(),325);
  await shot('library-all');
  const original=await p.evaluate(()=>JSON.stringify(params));
  const levelCounts=[];
  for(const name of ['Light','Medium','Heavy']){
   await cpu(name);
   const n=await count();levelCounts.push(n);assert(n>0);
   assert.equal(await p.locator('#libList [data-cpu='+name+']').count(),n);
   await cpu(name);
  }
  assert.deepEqual(levelCounts,[113, 161, 51]);
  await cpu('Light');await cpu('Medium');assert.equal(await count(),levelCounts[0]+levelCounts[1]);
  await click('#libBanks [data-bank=Original]');await choose('#libCategory','bass');
  await p.locator('#libList .lib-more').nth(1).click();await shot('library-filter');
  assert.match(await text('#libDetail'),/Mikolis/);assert.match(await text('#libDetail'),/CC BY 4.0/);
  assert.equal(await p.evaluate(()=>JSON.stringify(params)),original);
  await click('#libBack');await reset();
  await click('#libBanks [data-bank=Factory]');assert.equal(await count(),49);
  assert.equal(await p.locator('#libList .lib-program').count(),48);
  await reset();await choose('#libInput','cv trigger');assert.equal(await count(),1);
  await reset();await choose('#libAuthor','cris owl alvarez');assert.equal(await count(),130);
  await query('gpl-3');assert.equal(await count(),5);
  await query('nothing_here');assert.equal(await count(),0);assert(await p.isVisible('#libEmpty'));
  await click('#libEmpty button');assert.equal(await count(),325);
  for(const f of ['Arp','Stereo','Morph']){await feature(f);assert(await count()>0);await feature(f)}
  await feature('Wavetable');await feature('Static/Follow');await feature('LFO 3');
  assert.equal(await count(),1);await click('#libList .lib-more');assert.equal(await selected(),'live');
  await click('#libAction');assert.equal(await selected(),'wt');await click('#next');assert.equal(await selected(),'wt');
  await reset();await click('[data-sort=cpu]');assert.equal(await p.locator('#libList .lib-level').first().textContent(),'Light');
  await click('[data-sort=cpu]');assert.equal(await p.locator('#libList .lib-level').first().textContent(),'Heavy');
  await reset();await click('#libAction');await p.mouse.move(8,7);
  await p.locator('#bank').screenshot({path:'library-form.png'});
  await fill('pname','Test 001');await fill('metaAuthor','Åäö Studio');await fill('metaVersion','1.2.3');await fill('metaCategory','Deep tones');
  await fill('metaTags','Analog, #analog, Deep,  grit');await fill('metaDescription','Soita legatona.\n<test> & details');await fill('metaLicense','Custom 1');
  const data=await json('check-meta.json');
  assert.deepEqual(data.meta,{author:'Åäö Studio',version:'1.2.3',category:'Deep tones',description:'Soita legatona.\n<test> & details',license:'Custom 1',tags:['Analog','Deep','grit']});
  assert.deepEqual(data.auto.arm,{measured:true,work:1933,p99:1958});assert.equal(data.auto.input,'JT Live');assert(data.auto.features.includes('Wavetable'));
  await click('#keep');assert.equal(await selected(),'user0');await p.reload();await ready();await tab();
  await choose('#libTag','analog');await choose('#libAuthor','åäö studio');await choose('#libCategory','deep tones');
  await query('LEGATONA 1.2');assert.equal(await count(),1);await click('#libList .lib-load');
  assert.equal(await selected(),'user0');assert.equal(await p.locator('#libDetail test').count(),0);
  assert.match(await text('#libDetail'),/<test>/);await click('#libAction');assert.equal(await p.inputValue('#metaVersion'),'1.2.3');
  await fill('metaVersion','1.2.4');await click('#keep');assert.equal(await p.evaluate(()=>custom[0].meta.version),'1.2.4');
  await reset();await click('#libAction');await click('#del');assert.equal(await count(),325);
  assert.equal(await selected(),'live');
  await upload({...data,auto:{cpu:'invented',input:'fake',features:[]}});await click('#save');
  const restored=await json('check-meta-restored.json');
  assert.deepEqual(restored,data);await click('#bank .close');
  const old={...data};delete old.auto;delete old.meta;await upload(old);await click('#save');
  assert.equal(await p.inputValue('#metaAuthor'),'');const again=await json('check-meta-legacy.json');
  assert.deepEqual(again.params,old.params);assert.deepEqual(again.auto,data.auto);
  await click('#bank .close');await query('COA hard bass 10');await click('#libList .lib-load');
  await click('#save');const copy=await json('check-meta-original.json');assert.equal(copy.meta.license,'GPL-3.0-or-later');
  assert.match(copy.origin,/original-coa-hard-bass-10$/);await click('#bank .close');await reset();
  await p.evaluate(()=>{change('helm.space',1);change('helm.formant_on',1);change('helm.osc_1_unison_voices',15);change('helm.osc_2_unison_voices',15)});
  assert.equal(await text('#libDetail .lib-level'),'Heavy');
  await click('#revert');await click('#hfOld');assert(await p.isVisible('.hb-search'));assert(!await p.isVisible('#hfLibrary'));
  await click('#hfNew');assert.equal(await p.locator('#libChannel select').count(),1);
  await click('#helmFull');await p.waitForSelector('.hb-expanded');await boxes();await click('#libAction');
  await p.waitForSelector('#bank[open]');await click('#bank .close');await click('#helmFull');
  for(const [width,height] of [[1366,768],[1280,720],[1920,1080]]){
   await p.setViewportSize({width,height});await p.mouse.move(5,5);await p.waitForTimeout(130);await boxes();
   if(width===1366)await p.screenshot({path:'library-small.png'});
  }
  assert.deepEqual(errors,[]);
  console.log('PASS library',levelCounts,'tiers including demos, filters, preview, scoped navigation, metadata, edit, delete, source, legacy import, fullscreen, scaling');
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exit(1)});
