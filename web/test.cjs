// SPDX-License-Identifier: GPL-3.0-or-later
// Run the built file with no server, user profile, sound hardware or network.
const {chromium}=require('playwright');
const {join,resolve}=require('node:path');
const {readFileSync}=require('node:fs');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
const root=resolve(__dirname,'..'),file=resolve(process.argv[2]||join(root,'build/web/Helm-Bass-Web.html'));
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME||undefined,headless:true,args:['--disable-dev-shm-usage','--mute-audio']});
 try{
 const errors=[],network=[];
 const page=await browser.newPage({viewport:{width:1366,height:768},acceptDownloads:true});
 page.setDefaultTimeout(7500);
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,200))});
 page.on('request',req=>{if(/^https?:/.test(req.url()))network.push(req.url())});
 await page.context().setOffline(true);
 await page.goto(pathToFileURL(file).href);
 const evaluate=f=>page.evaluate(f),click=s=>page.locator(s).click(),wait=f=>page.waitForFunction(f);
 await wait(()=>ready&&scan);
 const result=await evaluate(()=>[presets.length,demos.length,scan.hits.length,source.length]);
 assert.deepEqual(result,[323,1,9,240000]);
 console.log('Offline startup, presets, demos, hits, samples',result);
 const coverage=await evaluate(()=>{
   const seen=new Set([...document.querySelectorAll('[data-key]')].map(e=>e.dataset.key));
   const noHelp=[...document.querySelectorAll('[data-key],button,select,[role=button],[role=slider],canvas,input:not([hidden]),summary')].filter(el=>!el.closest('[data-hint]'));
   if(noHelp.length)throw Error(noHelp.map(el=>el.outerHTML.slice(0,105)).join(' '));
   for(const [key,{control}] of widgets){
     if(control.matches('select')&&control.selectedIndex===-1)throw Error('Missing scale value '+key);
     if((control.getAttribute('aria-description')||'').length<40)throw Error('Missing description '+key);
   }
   return [seen.size,Object.keys(ports).filter(k=>!seen.has(k))];
 });
 assert.deepEqual(coverage,[246,[]]);
 await page.hover('[data-key="helm.osc_1_volume"] .hb-pot');
 await wait(()=>!$('tooltip').hidden&&$('tooltip').textContent.includes('in isolation'));
 await click('#inspect');await click('#helmPower');
 assert(await evaluate(()=>helmEnabled&&inspecting&&!$('tooltip').hidden));
 await click('[data-tab="rhythm"]');assert(await evaluate(()=>one('.hb-fast').dataset.view==='synth'));
 await page.keyboard.press('Escape');
 await click('[data-tab="presets"]');
 assert.equal(await page.locator('.hb-branch small').textContent(),'49');
 const lengths=[18,6,7,3,6,9];
 for(const [i,n] of lengths.entries()){
   await page.locator('.hb-categories button').nth(i).click();
   assert.equal(await page.locator('.hb-items button').count(),n);
   assert(await evaluate(()=>picker.value==='live'));
 }
 await click('[data-folder="Synth Bass"]');
 const sounds=await page.locator('.hb-items button').allTextContents();
 assert(sounds.indexOf('COA Hard Bass 2')<sounds.indexOf('COA Hard Bass 11'));
 await click('.hb-items button:has-text("MT Filtered Bass 1")');
 assert.equal(await evaluate(()=>programIndex(picker.value)),10);
 await click('#prev');assert.equal(await page.locator('.hb-items [aria-pressed=true]').textContent(),'CM Subsine');
 // Switching banks must restore the patch's input, morph target and string attack.
 for(const [folder,name,mode,target,attack] of [
   ['Live + MIDI / CV','Round Bass',1,70,3],
   ['Synth Bass','CM Diddly',2,100,1],
   ['Synth Bass','CM Grit Bass',1,70,1],
   ['Lead Synth','CM Supersaw',2,70,1],
   ['Lead Synth','OZ Platinum',2,70,1],
   ['Lead Synth','SF Clarinet',2,70,1],
   ['Live + MIDI / CV','Glass Pluck',0,70,1],
   ['Live + MIDI / CV','Live Blend',1,70,1],
   ['Live + MIDI / CV','Default',0,70,1]
 ]){
   await click(`[data-folder="${folder}"]`);
   await click(`.hb-items button:has-text("${name}")`);
   assert.deepEqual(await evaluate(()=>['mode','morph_mode','morph_amount','direct'].map(k=>params['helm.'+k])),
                    [3,mode,target,attack],name);
 }
 await click('[data-folder="My presets"]');await click('.hb-items button:has-text("Live Blend")');
 assert.equal(await evaluate(()=>picker.value),'live');
 await click('[data-tab="routes"]');
 const pad=await page.locator('.hb-vowels').boundingBox();
 await page.mouse.move(pad.x+5,pad.y+7);
 await page.mouse.down();
 await page.mouse.move(pad.x+pad.width*.3,pad.y+pad.height*.8,{steps:5});
 await page.mouse.up();
 await wait(()=>Math.abs(params['helm.formant_x']-.3)<.02&&Math.abs(params['helm.formant_y']-.8)<.02);
 await click('[data-tab="presets"]');
 await click('.hb-items button:has-text("Live Blend")');
 await click('[data-tab="voices"]');
 await page.hover('[data-key="helm.osc_1_unison_detune"] .hb-pot');
 await wait(()=>!$('tooltip').hidden&&$('tooltip').innerText.includes('at least two'));
 if(await page.isVisible('#helmFull')){
   await click('#helmFull');await wait(()=>document.fullscreenElement);
   await page.hover('[data-tab="morph"]');
   await wait(()=>!$('tooltip').hidden&&$('tooltip').innerText.includes('cycle'));
   await click('#helmFull');await wait(()=>!document.fullscreenElement);
   assert.equal(await evaluate(()=>one('.hb-fast').dataset.view),'voices');
 }
 await click('[data-tab="synth"]');
 const h=await page.locator('#deck').boundingBox();assert(h.height<170);
 await click('#expandWave');assert((await page.locator('#deck').boundingBox()).height>h.height+60);await click('#expandWave');
 console.log('Original bank tree, tabs, help mode, contextual hints, panel fullscreen and compact transport OK');
 await click('#play');
 await wait(()=>instant().p>5000&&queue.some(q=>q.peak>.01));
 console.log('Web Audio sample rate, buffered packets, signal',await evaluate(()=>[ctx.sampleRate,queue.length,Math.max(...queue.map(q=>q.peak))]));
 await click('#dry');assert(await evaluate(()=>!wet));
 await click('#wet');assert(await evaluate(()=>wet));
 await click('#helmPower');
 await wait(()=>!helmEnabled&&queue.some(q=>q.left.every((v,i)=>v===q.right[i]))&&queue.some(q=>q.peak>.01));
 await click('#next');assert(!await evaluate(()=>helmEnabled));await click('#helmPower');
 assert.equal(await evaluate(()=>programIndex(picker.value)),0);
 await click('#prev');assert.equal(await evaluate(()=>picker.value),'live');
 const cut=page.locator('[data-key="helm.cut"] .hb-pot'),rect=await cut.boundingBox();
 await page.mouse.move(rect.x+20,rect.y+20);
 await page.mouse.down();await page.mouse.move(rect.x+20,rect.y-20,{steps:5});await page.mouse.up();
 assert(await evaluate(()=>params['helm.cut']>90));
 await click('[data-key="helm.cut"] .hb-number');
 const field=page.locator('[data-key="helm.cut"] input');
 await field.fill('63,5');await field.press('Enter');assert.equal(await evaluate(()=>params['helm.cut']),63.5);
 await click('#revert');assert(await evaluate(()=>params['helm.cut']===live['helm.cut']));
 await click('#stop');assert(await evaluate(()=>!playing&&pos===0));
 await page.locator('#file').setInputFiles(join(root,'docs/audio/01-input.wav'));
 await wait(()=>clips.value==='user'&&scan);
 assert.deepEqual(await evaluate(()=>[clipName,source.length]),['01-input.wav',240000]);
 const r=await page.locator('#wave').boundingBox(),y=r.y+45;
 await page.mouse.move(r.x+r.width*.15,y);
 await page.mouse.down();await page.mouse.move(r.x+r.width*.34,y,{steps:5});await page.mouse.up();
 await wait(()=>scan&&scan.a===from&&scan.b===to);
 const n=await evaluate(()=>to-from);assert(n>44000&&n<47000);
 await click('#play');await wait(()=>instant().p>from+31000);await wait(()=>instant().p<from+14000&&playing);
 await click('#loop');await wait(()=>!playing);assert(await evaluate(()=>pos===from));
 await click('#dry');
 const download=async sel=>{
   const [item]=await Promise.all([page.waitForEvent('download'),click(sel)]);
   return readFileSync(await item.path());
 };
 const wav=await download('#export');
 assert.equal(wav.toString('ascii',0,4),'RIFF');assert.equal(wav.length,n*6+44);
 assert.equal(wav.readUInt16LE(22),2);assert.equal(wav.readUInt32LE(24),48000);assert.equal(wav.readUInt16LE(34),24);
 let peak=0;for(let i=44;i<wav.length;i+=3)peak=Math.max(peak,Math.abs(wav.readIntLE(i,3))/8388607);
 assert(peak>.005&&peak<=1);
 await click('#wet');assert(wav.equals(await download('#export')));
 console.log('File import, loop wrap, one-shot stop, stereo 24-bit export frames, peak',n,peak);
 await click('#helmPower');
 const jt=await download('#export');assert(!wav.equals(jt));assert.equal(jt.length,wav.length);
 for(let i=44;i<jt.length;i+=6)assert.equal(jt.readIntLE(i,3),jt.readIntLE(i+3,3));
 await click('[data-key="jt.crossfade"]');
 const fade=await download('#export');assert(jt.equals(fade));
 await click('#power');const off=await download('#export');assert(!off.equals(jt));
 const expected=await evaluate(()=>Array.from(source.slice(from,to)));
 for(let j=160;j<n-160;j++)assert(Math.abs(off.readIntLE(44+6*j,3)/8388607-expected[j])<.000001);
 await click('#power');await click('[data-key="jt.crossfade"]');await click('#helmPower');
 console.log('Both bypass switches, pre-crossfade JT, dry WAV OK');
 await click('#clear');
 await click('#marks');assert(await evaluate(()=>!showNotes));
 await click('#marks');await wait(()=>scan);
 if(await page.isVisible('#full')){
   await click('#full');await wait(()=>document.fullscreenElement);
   await click('#full');await wait(()=>!document.fullscreenElement);
   console.log('Fullscreen OK');
 }
 assert.equal(await evaluate(()=>params['jt.tie']),0);
 await click('[data-key="jt.tie"]');
 assert.equal(await evaluate(()=>params['jt.tie']),1);
 await click('[data-key="jt.tie"]');
 assert.equal(await evaluate(()=>params['jt.tie']),0);
 await click('#jt [data-tab="legato"]');
 const sync='#jt [mod-port-symbol="legato_sync"]';
 const legatoState=()=>evaluate(()=>['legato','legato_gap','legato_sync','legato_fade'].map(k=>params['jt.'+k]));
 assert.deepEqual(await legatoState(),[0,200,0,150]);
 await click('[data-key="jt.legato"]');
 await page.locator('[data-key="jt.legato_gap"] .j9-pot').press('ArrowUp');
 await page.locator('[data-key="jt.legato_fade"] .j9-pot').press('ArrowDown');
 await page.selectOption(sync,'2');
 assert.equal(await page.locator('.j9-time-head b').first().textContent(),'250 ms');
 assert(!await page.locator('[data-key="jt.legato_gap"]').isVisible());
 await evaluate(()=>{change('helm.host_bpm',100);change('helm.clock_source',1)});
 assert.equal(await page.locator('.j9-beat-length small').textContent(),'300 ms');
 await evaluate(()=>{change('helm.clock_source',0);change('helm.host_bpm',0)});
 await page.selectOption(sync,'0');
 assert(await page.locator('[data-key="jt.legato_gap"]').isVisible());
 await page.selectOption(sync,'3');
 const savedLegato=await legatoState();
 assert.deepEqual(savedLegato,[1,201,3,149]);
 await wait(()=>scan);
 await click('#save');await page.fill('#pname','Test patch');
 const patch=await download('#savefile');
 assert.equal(Object.keys(JSON.parse(patch).params).length,246);
 const legacy=JSON.parse(patch);
 const strip=['osc_1_pan','osc_2_pan','sub_pan','noise_pan','bass_pan','unison_width','arp_pan','stereo_width','ping_pong','bass_level','mono_bass'];
 for(const key of strip)delete legacy.params['helm.'+key];
 assert.deepEqual(await page.evaluate(([p,keys])=>{const values=validate(p).params;return keys.map(k=>values['helm.'+k])},[legacy,strip]),[0,0,0,0,0,0,0,100,0,1,0]);
 for(const k of ['tie','legato','legato_gap','legato_sync','legato_fade'])delete legacy.params['jt.'+k];
 assert.deepEqual(await page.evaluate(p=>['legato','legato_gap','legato_sync','legato_fade'].map(k=>validate(p).params['jt.'+k]),legacy),[0,200,0,150]);
 assert.equal(await page.evaluate(p=>validate(p).params['jt.tie'],legacy),0);
 await click('#keep');await page.reload();
 await wait(()=>scan&&ready);
 assert.equal(await evaluate(()=>picker.options[2].textContent),'Test patch');
 await click('#next');assert.deepEqual(await legatoState(),savedLegato);
 await click('#prev');assert.deepEqual(await legatoState(),[0,200,0,150]);
 await click('#save');
 await page.locator('#presetfile').setInputFiles({name:'test.json',mimeType:'application/json',buffer:patch});
 await wait(()=>picker.value==='imported');
 assert.deepEqual(await legatoState(),savedLegato);
 assert(await evaluate(()=>Object.keys(params).every(k=>k.startsWith('jt.legato')||Math.abs(params[k]-live[k])<1e-5)));
 console.log('PASS Legato tab, tempo readout, manual and sync values, local, JSON and legacy presets');
 await click('#helm [data-tab="mix"]');
 assert.equal(await page.locator('#helm .hb-channel .hb-dial:visible').count(),10);
 for(const key of ['osc_1_pan','mono_bass','osc_1_volume'])
   await page.locator('[data-key="helm.'+key+'"] .hb-pot').press('End');
 const pan=await evaluate(()=>validate({name:'Mix',params:{...params}}).params);
 assert.equal(pan['helm.osc_1_pan'],100);
 assert.equal(pan['helm.mono_bass'],300);
 await click('#helm [data-tab="synth"]');
 assert.equal(await page.locator('.hb-synth [data-key="helm.osc_1_volume"] .hb-pot').getAttribute('aria-valuenow'),'1');
 await click('#helm [data-tab="mix"]');
 assert.equal(await page.locator('[data-pan="osc_1_pan"]').evaluate(el=>el.style.getPropertyValue('--position')),'100%');
 console.log('PASS mixer, legacy defaults, linked controls, stereo values and pan indication');
 for(const width of [320,390,540,768,900,1024,1366]){
   await page.setViewportSize({width,height:768});
   const issues=await evaluate(()=>{
     const bad=[];
     for(const d of ['jt','helm']){
       const buttons=[...$(d).querySelectorAll('[data-tab]')];
       for(const tab of buttons){
         tab.click();
         if(document.body.scrollWidth>innerWidth)bad.push([d,tab.textContent,'overflow']);
         for(const btn of buttons)if(btn.scrollWidth>btn.clientWidth+1)bad.push([d,btn.textContent,'tab']);
       }
       buttons[0].click();
     }
     const output=$('outputPanel').getBoundingClientRect(),strip=one('#helm .hb-strip').getBoundingClientRect();
     const bars=$('meter').getBoundingClientRect();
     if(output.width<100||bars.width<80||!$('scope').clientWidth||output.right>strip.right+1||output.bottom>strip.bottom+1)bad.push(['monitor',output.width,bars.width]);
     for(const el of document.querySelectorAll('#helm .hb-strip .hb-dial,#helm .hb-strip .hb-guide,#helm .hb-clip')){
       const box=el.getBoundingClientRect();
       if(box.right>output.left+1&&box.bottom>output.top+1&&box.top<output.bottom-1)bad.push(['monitor overlap',el.className]);
     }
     for(const btn of document.querySelectorAll('#top button,#deck button')){
       if(btn.scrollWidth>btn.clientWidth+2)bad.push([btn.id,btn.scrollWidth,btn.clientWidth]);
     }
     return bad;
   });
   assert.deepEqual(issues,[],'Layout '+width+' '+JSON.stringify(issues.slice(0,3)));
 }
 assert.deepEqual(errors,[]);assert.deepEqual(network,[]);
 console.log('246 parameters, 7 viewport widths, zero page errors or network requests');
 }finally{await browser.close()}
})().catch(e=>{console.error(e.message.slice(0,480),e.stack?.split('\n').slice(-4));process.exit(1)});
