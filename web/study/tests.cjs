// SPDX-License-Identifier: GPL-3.0-or-later
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright'), path=require('node:path'), fs=require('node:fs'), assert=require('node:assert/strict');
const url=require('node:url').pathToFileURL(process.argv[2]||process.cwd()+'/Helm-Bass-Study.html').href;
(async()=>{
const browser=await chromium.launch({executablePath:process.env.BROWSER_BIN||undefined,headless:true,args:['--disable-dev-shm-usage','--mute-audio','--no-default-browser-check']});
try {
 const p=await browser.newPage({offline:true,viewport:{width:1570,height:1010},acceptDownloads:true});
 const errors=[];
 p.setDefaultTimeout(5800);
 p.on('pageerror',err=>{errors.push(err.message);console.log(String(err).slice(0,200),err.stack?.slice(0,245))});
 p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,140))});
 p.on('dialog',async d=>{console.log('dialog',d.message());await d.dismiss()});
 await p.goto(url);await p.waitForSelector('#export:enabled');
 const click=async s=>p.locator(s).click(), step=k=>click('#helm [data-tab='+k+']'), mask=k=>click('#helm [data-mask='+k+']');
 const download=async(id,file)=>{const [d]=await Promise.all([p.waitForEvent('download',{timeout:15000}),click(id)]);await d.saveAs(file);console.log('download',file,fs.statSync(file).size)};
 const wires=[],ctrl=[];
 for(const k of ['jt','helm']){
   const set=require('./port-inventory.json')[k];
   for(const t of ['audio','midi','cv']) for(const dir of ['input','output']) for(const a of set[t][dir])wires.push([k+'/'+a.symbol,t,dir].join(' '));
   for(const a of set.control.input)ctrl.push(k+'.'+a.symbol);
 }
 const getWires=()=>p.evaluate(()=>[...document.querySelectorAll('.hfsocket')].filter(s=>s.offsetWidth>0).map(s=>{
 const [k,sym]=s.dataset.port.split('/'), role=document.getElementById(k).querySelector('[mod-port-symbol="'+sym+'"][mod-role$="-port"]:not([mod-role*="control"])').getAttribute('mod-role');return [s.dataset.port,role.split('-')[1],role.split('-')[0]].join(' ')}).sort());
 console.log('ports',await getWires());
 assert.deepEqual(await getWires(),wires.sort());
 await click('#hfWire');assert.deepEqual(await getWires(),wires);await click('#hfWire');assert.deepEqual(await getWires(),wires);
 await p.waitForFunction(()=>+getComputedStyle(document.getElementById('hfPatches')).opacity===0);
 await click('#hfWire');
 const set=await p.evaluate(()=>Object.keys(ports).sort());
 console.log('parameters',ctrl.length,set.length,'shared:',ctrl.filter(k=>!set.includes(k)));
 const additions=['waveform','amplitude','sync','tempo','frequency','retrigger'].map(k=>'helm.mono_lfo_3_'+k);
 assert.deepEqual(set,[...ctrl.filter(k=>k!=='jt.host_bpm'),...additions,'helm.wt_1_position','helm.wt_2_position'].sort());
 for(const key of ['steps','allS','allF']){
   await mask(key);
   assert.equal(await p.locator('.hfmode[aria-pressed=true]:visible').count(),{steps:16,allS:0,allF:32}[key]);
   await download('#export','check-'+key+'.wav');
 }
 await mask('steps');
 const all=await p.evaluate(()=>{let a=[];for(const b of document.querySelectorAll('.hfmode')){
 const r=b.getBoundingClientRect();a.push(b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)));b.click();}return [a.every(Boolean),hfMask]});
 assert.deepEqual(all,[true,0x55555555]);
 await mask('allF');await mask('allS');await mask('steps');
 assert.equal(await p.evaluate(()=>hfBits()),0x55555555);await click('#revert');assert.equal(await p.evaluate(()=>hfMask),0xaaaaaaaa);
 await click('#play');await p.waitForFunction(()=>playing&&instant().p>0);
 await p.waitForTimeout(255);await p.screenshot({path:'playing.png'});
 await mask('allS');await click('#hfOld');assert.deepEqual(await getWires(),wires);
 assert.deepEqual(await p.evaluate(()=>[hfBits(),hfMode,playing]),[0,true,true]);
 await click('#hfNew');await click('#stop'); await mask('steps');
 console.log('PASS 32 toggles / playback / cables / revert');
 const reachable={};
 for(const [id,pages] of [['hfOld','synth voices live mix morph rhythm motion matrix routes steps presets'],['hfNew','synth live mix motion matrix steps presets']]){
   await click('#'+id);let seen=new Set();
   for(const page of pages.split(' ')){
    await step(page);
    const available=await p.evaluate(()=>[...widgets].filter(([key,w])=>w.control.getBoundingClientRect().width>0&&w.control.getBoundingClientRect().height>0).map(([key])=>key));
    for (const k of available)seen.add(k);
   }
   reachable[id]=[...seen].sort(); console.log(id,seen.size,'indirect',set.filter(k=>!seen.has(k)));
 }
 assert.deepEqual(reachable.hfNew,[...reachable.hfOld,...additions,'helm.wt_1_position','helm.wt_2_position'].sort());
 for(const k of ['midi','legato','live']){
   await click('#jt [data-tab='+k+']');
   reachable.hfNew.push(...await p.evaluate(()=>[...widgets].filter(([key,w])=>w.control.getBoundingClientRect().width>0&&w.control.getBoundingClientRect().height>0).map(([key])=>key)));
 }
 const missing=set.filter(k=>!reachable.hfNew.includes(k));console.log('After JT tabs, remaining:',missing);assert.deepEqual(missing,[]);
 await p.locator('#helm [mod-port-symbol=pc_channel]').selectOption('9');
 console.log('pc',await p.evaluate(()=>params['helm.pc_channel']));
 await step('steps');
 const dial=p.locator('#helm .hb-pot[mod-port-symbol=step_seq_00]');
 await dial.press('ArrowUp');assert.equal(await p.locator('.hfstepnote').first().evaluate(s=>s.selectedOptions[0].text),'C♯4');await dial.press('ArrowDown');
 await p.locator('.hfmode').last().click();
 await click('#save');await p.fill('#pname','Port test');await download('#savefile','check-preset.json');
 const saved=JSON.parse(fs.readFileSync('check-preset.json'));
 assert.equal(saved.sfMask,0x2aaaaaaa);assert.equal(saved.params['helm.pc_channel'],9);
 await p.locator('#pname').press('Enter');await p.waitForFunction(()=>picker.value==='user0');
 await mask('allF');await click('#revert');assert.equal(await p.evaluate(()=>hfMask),0x2aaaaaaa);
 await p.reload();await p.waitForSelector('#export:enabled');await p.selectOption('#presets','user0');
 assert.deepEqual(await p.evaluate(()=>[hfMode,hfMask,params['helm.pc_channel']]),[true,0x2aaaaaaa,9]);
 await p.selectOption('#presets',await p.evaluate(()=>programId(0)));assert.equal(await p.evaluate(()=>hfMode),false);
 await click('#save');await p.setInputFiles('#presetfile','check-preset.json');await p.waitForFunction(()=>picker.value==='imported');
 assert.deepEqual(await p.evaluate(()=>[hfMode,hfMask,params['helm.pc_channel']]),[true,0x2aaaaaaa,9]);
 for(const [a,b] of Object.entries({voices:'synth',morph:'live',routes:'matrix',rhythm:'steps'})){
  await click('#hfOld');await step(a);await click('#hfNew');assert.equal(await p.locator('.hb-fast').getAttribute('data-view'),b);
 }
 await click('#helmFull');await p.waitForSelector('.hb-expanded');await click('#helmFull');await p.waitForFunction(()=>!document.querySelector('.hb-expanded'));
 await p.setViewportSize({width:1280,height:720});await click('#hfZoom');assert.equal(await p.locator('.hb-fast').evaluate(e=>e.getBoundingClientRect().width),950);await click('#hfZoom');
 assert.deepEqual(errors,[]);
 console.log('PASS layouts, all sockets, preset and 1:1');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exit(1)});
