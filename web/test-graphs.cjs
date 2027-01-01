// SPDX-License-Identifier: GPL-3.0-or-later
// Offline visual regression checks against real DSP packets, with muted playback.
const {chromium}=require('playwright');
const {join,resolve}=require('node:path');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
const file=resolve(process.argv[2]||join(__dirname,'../build/web/Helm-Bass-Web.html'));
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME||undefined,headless:true,
                                     args:['--disable-dev-shm-usage','--mute-audio']});
 try{
   const errors=[];
   const page=await browser.newPage({viewport:{width:1366,height:768},reducedMotion:'reduce'});
   page.setDefaultTimeout(7500);
   page.on('pageerror',e=>errors.push(e.message));
   page.on('request',req=>{if(/^https?:/.test(req.url()))errors.push(req.url())});
   await page.context().setOffline(true);
   await page.goto(pathToFileURL(file).href);
   const wait=f=>page.waitForFunction(f);
   const click=s=>page.locator(s).click(), tab=name=>click('#helm [data-tab="'+name+'"]');
   await wait(()=>ready&&scan);
   await page.evaluate(()=>{
     window.snap=key=>one('#helm .hb-'+one('.hb-fast').dataset.view+' [data-plot="'+key+'"]').toDataURL();
     window.still=['wave1','filter','amp','fil'].map(snap);
     window.isStill=()=>['wave1','filter','amp','fil'].every((k,i)=>snap(k)===still[i]);
     window.hasScope=()=>!!$('scope').getContext('2d').getImageData(0,0,$('scope').width,$('scope').height).data.some(x=>x);
   });
   assert.equal(await page.getAttribute('#graphs','aria-pressed'),'false');
   await click('#play');
   await wait(()=>instant().p>5000&&queue.length>1);
   assert(await page.evaluate(()=>isStill()&&queue.every(q=>!q.display)&&!hasScope()));
   assert(await page.evaluate(()=>one('#helm .hb-strip #scope')&&one('#helm .hb-strip #meter')&&one('#top #volume')&&!one('#top #scope')));
   await wait(()=>$('monitorPeak').textContent!=='−∞ dB');
   await click('#dry');assert.equal(await page.textContent('#monitorSource'),'Original');
   await click('#wet');assert.equal(await page.textContent('#monitorSource'),'Synth');
   await page.emulateMedia({reducedMotion:'no-preference'});
   await wait(()=>instant().q?.display && hasScope() && ['wave1','filter','amp','fil'].every((k,i)=>snap(k)!==still[i]));
   assert(await page.evaluate(()=>queue.filter(q=>q.display).every(q=>q.display.length===280*Math.ceil(q.left.length/256)&&q.display.every(Number.isFinite))));
   await click('#graphs');
   await wait(()=>queue.length&&queue.every(q=>!q.display));
   assert(await page.evaluate(()=>isStill()&&!hasScope()&&playing));
   await click('#graphs');
   await wait(()=>instant().q?.display&&!isStill());
   await click('#helmPower');
   await wait(()=>!helmEnabled&&queue.length&&queue.every(q=>!q.display));
   assert(await page.evaluate(()=>isStill()&&$('monitorSource').textContent==='JT bass'));
   await click('#helmPower');
   await wait(()=>instant().q?.display&&!isStill());
   console.log('Reduced motion, live/off, bypass, monitor scope, finite packet sizes OK');

   if(await page.isVisible('#helmFull')){
     await click('#helmFull');
     await wait(()=>document.fullscreenElement?.contains($('outputPanel'))&&hasScope());
     await click('#helmFull');await wait(()=>!document.fullscreenElement);
   }
   // The lamp must not light from a future CV transition. Hold the previous
   // graph sample until the true transition within this block.
   const locks=await page.evaluate(()=>{
     const q={at:100,lockEdges:[320,600],meters:Array.from({length:3},()=>[-1,0,0,120,-1])};
     return [0,319,320,599,600].map(n=>{
       updateMeters(q,n+100);
       return [currentReading(q,n+100),one('.j9-lock').classList.contains('j9-valid')];
     });
   });
   assert.deepEqual(locks,[[0,false],[0,false],[1,true],[1,true],[2,false]]);
   console.log('Bottom monitor, A/B source, full screen and Pitch Lock timing OK');

   // Count distinct images, and verify that the hidden page is not repainted.
   await tab('motion');
   const count=await page.evaluate(async()=>{
     const keys=['mono_lfo_1','mono_lfo_2','poly_lfo','mod'];
     const images=keys.map(()=>new Set()),hidden=one('.hb-synth [data-plot="filter"]');
     const before=hidden.toDataURL();
     seek(0);
     for(let i=0;i<24;i++){
       await new Promise(requestAnimationFrame);
       keys.forEach((k,j)=>images[j].add(snap(k)));
     }
     return [...images.map(s=>s.size),before===hidden.toDataURL()];
   });
   assert(count.pop());assert(count.every(n=>n>1),JSON.stringify(count));
   console.log('Distinct motion frames in 24 draws',count,'inactive page stayed still');
   await page.evaluate(()=>{change('helm.mono_lfo_1_waveform',11);change('helm.mono_lfo_2_waveform',12)});
   await tab('matrix');
   await wait(()=>one('.hb-matrix-titles b:nth-child(2)').style.getPropertyValue('--amount').length>0);
   await tab('steps');
   await wait(()=>one('.hb-playing'));
   await click('#stop');assert.equal(await page.locator('.hb-playing').count(),0);
   // Pick an exact packet from the engine and replay every display offset
   // against a simple step ramp. The last interval is a single sample.
   await page.evaluate(()=>{from=123;to=from+1536*8+257;seek(from)});
   await click('#play');
   await wait(()=>!!(window.tail=queue.find(q=>q.left.length===257&&q.display)));
   const timing=await page.evaluate(()=>{
     const q=window.tail;
     halt();
     q.display[12]=2;q.display[280+12]=5;
     const seen=[0,255,256].map(n=>{
       graphs.paint(q,q.at+n);
       return [...document.querySelectorAll('.hb-step-grid > .hb-row .hb-dial')].indexOf(one('.hb-playing'));
     });
     graphs.paint(null,0);from=0;to=source.length;seek(0);
     return seen;
   });
   assert.deepEqual(timing,[2,2,5]);
   console.log('Matrix, steps, partial loop packet and sample offsets OK');
   await tab('morph');await click('#play');
   await wait(()=>instant().q?.display&&one('.hb-capture b').textContent==='Captured');
   await tab('synth');
   await page.evaluate(()=>seek(226000));
   await wait(()=>instant().p>228000&&instant().p<238000&&instant().q?.display&&isStill());
   await wait(()=>instant().p>3000&&instant().p<80000&&!isStill());
   await click('#stop');assert(await page.evaluate(()=>isStill()&&!hasScope()));
   const shapes=await page.evaluate(async()=>{
     const curves=new Set();
     for(const style of [0,1,2]){
       change('helm.filter_style',style);
       await new Promise(requestAnimationFrame);
       curves.add(snap('filter'));
     }
     return curves.size;
   });
   assert.equal(shapes,3);
   assert.deepEqual(errors,[]);
   console.log('Morph, silence, loop restart, stop and filter modes OK. No errors or network requests.');
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exit(1)});
