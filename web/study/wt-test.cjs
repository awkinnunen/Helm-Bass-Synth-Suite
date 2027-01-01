// SPDX-License-Identifier: GPL-3.0-or-later
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright'), assert=require('node:assert/strict'), fs=require('node:fs');
const url=require('node:url').pathToFileURL(process.argv[2]||process.cwd()+'/Helm-Bass-Study.html').href;
(async()=>{
const browser=await chromium.launch({executablePath:process.env.BROWSER_BIN||undefined,headless:true,args:['--disable-dev-shm-usage','--mute-audio','--no-default-browser-check']});
try {
 const p=await browser.newPage({offline:true,viewport:{width:1570,height:1010},acceptDownloads:true});
 const errors=[];
 p.setDefaultTimeout(5200);
 p.on('pageerror',err=>{errors.push(err.message);console.log(String(err).slice(0,200),err.stack?.slice(0,245))});
 p.on('dialog',async d=>{errors.push(d.message());await d.dismiss()});
 await p.goto(url);await p.waitForSelector('#export:enabled');
 const tab=k=>p.click('#helm [data-tab='+k+']');
 const field=k=>'#helm [mod-role="input-control-port"][mod-port-symbol="'+k+'"]';
 const select=(k,v)=>p.selectOption(field(k),String(v));
 const value=k=>p.evaluate(k=>params['helm.'+k],k);
 const route=n=>p.evaluate(n=>['source','target','depth'].map(k=>params['helm.route_'+n+'_'+k]),n);
 const download=async(id,file)=>{const [d]=await Promise.all([p.waitForEvent('download',{timeout:15000}),p.click(id)]);await d.saveAs(file)};
 const src='#helm .hb-sources button[data-source="12"]';
 const shot=async name=>{await p.mouse.move(7,7);await p.waitForTimeout(100);await p.screenshot({path:name+'.png',clip:{x:543,y:261,width:978,height:690}})};
 const trace=n=>p.evaluate(n=>document.querySelector('.hb-page.hb-synth .hfrow:nth-last-child(2) canvas[data-plot="wave'+n+'"]').toDataURL(),n);
 await tab('synth');
 assert.equal(await p.locator('.hfwtidle').count(),2);
 for(let n=1;n<=2;n++){
   const waves=new Set();
   for(let id=11;id<=14;id++){
     await select('wave'+n,id);assert.equal(await value('wave'+n),id);
     await p.waitForTimeout(46);
     waves.add(await trace(n));
   }
   assert.equal(waves.size,4);
   const dial=p.locator(field('wt_'+n+'_position'));
   const before=await trace(n);
   await dial.press('ArrowUp');await p.waitForTimeout(70);
   assert.equal(await value('wt_'+n+'_position'),.51);
   assert.notEqual(before===await trace(n),true,'stopped preview follows knob');
 }
 assert.equal(await p.locator('.hfwtidle').count(),0);
 await p.click(src);await p.click(field('wt_1_position'));
 assert.deepEqual(await route(2),[12,60,20]);
 await p.locator(src).dragTo(p.locator(field('wt_2_position')));
 assert.deepEqual(await route(3),[12,61,20]);
 await tab('motion');
 assert(await p.isDisabled(field('mono_lfo_3_tempo')));
 assert(await p.isDisabled(field('mono_lfo_3_retrigger')));
 await select('mono_lfo_3_sync',1);
 await p.waitForSelector(field('mono_lfo_3_tempo')+':enabled');
 assert(!await p.isDisabled(field('mono_lfo_3_tempo')));
 assert(!await p.isDisabled(field('mono_lfo_3_retrigger')));
 await select('mono_lfo_3_waveform',12);await select('mono_lfo_3_sync',4);
 await tab('matrix');
 assert.equal(await p.inputValue(field('route_2_source')),'12');
 assert.equal(await p.inputValue(field('route_3_target')),'61');
 await tab('presets');await p.click('#libList [data-id=wt] .lib-load');await tab('synth');
 assert.deepEqual(await route(2),[12,60,42]);assert.deepEqual(await route(3),[12,61,-38]);
 assert.equal(await value('wave1'),13);assert.equal(await value('wave2'),14);
 assert.equal(await p.evaluate(()=>hfScale.active.mode),'minor_pent');
 await p.click('#play');await p.waitForFunction(()=>playing&&instant().p>32000);
 await shot('wt-synth');await tab('motion');await p.waitForTimeout(1570);await shot('wt-motion');
 await p.click('#stop');
 await tab('synth');await p.click('#hfOld');await tab('voices');
 assert.equal(await p.locator('.hfwtpos:visible').count(),2);
 await p.locator('.hb-fast').screenshot({path:'wt-legacy.png'});
 await p.click('#hfNew');
 await download('#export','check-wt.wav');
 await p.click('#save');await download('#savefile','Helm-Bass-WT-LFO3.json');
 const patch=JSON.parse(fs.readFileSync('Helm-Bass-WT-LFO3.json'));
 assert.equal(patch.params['helm.wt_1_position'],.45);assert.equal(patch.sfOn,true);
 assert.equal(patch.params['helm.mono_lfo_3_waveform'],12);
 await p.click('#keep');await p.waitForFunction(()=>picker.value==='user0');
 await p.reload();await p.waitForSelector('#export:enabled');await p.selectOption('#presets','user0');
 assert.equal(await value('wave2'),14);assert.deepEqual(await route(3),[12,61,-38]);
 await p.selectOption('#presets','live');await p.click('#save');
 await p.setInputFiles('#presetfile','Helm-Bass-WT-LFO3.json');await p.waitForFunction(()=>picker.value==='imported');
 assert.equal(await value('wave1'),13);assert.deepEqual(await route(2),[12,60,42]);
 await download('#export','check-wt-reopen.wav');
 assert(fs.readFileSync('check-wt.wav').equals(fs.readFileSync('check-wt-reopen.wav')));
 // Emulate an older panel save, with no study-only controls.
 for(const k of Object.keys(patch.params))if(/^helm\.(wt_|mono_lfo_3_)/.test(k))delete patch.params[k];
 Object.assign(patch.params,{'helm.wave1':4,'helm.wave2':2});
 await p.selectOption('#presets','live');
 await p.click('#save');
 await p.setInputFiles('#presetfile',{name:'old.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(patch))});
 await p.waitForFunction(()=>picker.value==='imported');
 assert.equal(await value('wt_1_position'),.5);assert.equal(await value('mono_lfo_3_waveform'),11);
 assert.deepEqual(errors,[]);
 console.log('PASS WT selectors, offline plots, LFO 3 click and drag, clocks, stereo preset, save, reopen, identical WAV, old defaults');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exit(1)});
