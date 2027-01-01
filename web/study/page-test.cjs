// SPDX-License-Identifier: GPL-3.0-or-later
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright'), assert=require('node:assert/strict');
const url=require('node:url').pathToFileURL(process.argv[2]||process.cwd()+'/Helm-Bass-Study.html').href;
(async()=>{
const browser=await chromium.launch({executablePath:process.env.BROWSER_BIN||undefined,headless:true,args:['--disable-dev-shm-usage','--mute-audio','--no-default-browser-check']});
try {
 const p=await browser.newPage({offline:true,viewport:{width:1570,height:1010},acceptDownloads:true});
 const errors=[];
 p.setDefaultTimeout(5800);
 p.on('pageerror',err=>{errors.push(err.message);console.log(String(err).slice(0,200),err.stack?.slice(0,245))});
 p.on('dialog',async d=>{errors.push(d.message());await d.dismiss()});
 p.on('request',req=>{if(/^https?:/.test(req.url()))errors.push(req.url())});
 const click=s=>p.click(s),tab=k=>click('#helm [data-tab='+k+']');
 const field=k=>'#helm [mod-role="input-control-port"][mod-port-symbol="'+k+'"]';
 const select=(k,v)=>p.selectOption(field(k),String(v)),key=k=>p.evaluate(k=>params['helm.'+k],k);
 const shot=async(name)=>{await p.mouse.move(7,7);await p.waitForTimeout(140);await p.screenshot({path:name+'.png',clip:{x:543,y:261,width:978,height:690}})};
 const settle=()=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
 const inspect=async name=>{
   await tab(name);await settle();
   const g=await p.evaluate(name=>{
     const root=document.querySelector('#helm .hb-fast'),page=root.querySelector('.hb-page.hb-'+name);
     const rect=e=>e.getBoundingClientRect(),problem=[],controls=[],areas=[],collisions=[];
     for(const el of page.querySelectorAll('select,button,.hb-dial>span,.hb-pot,.hb-graph,.hb-capture,.hb-phase-note,.hb-head>span')){
       const box=el.closest('.hb-part');if(!box||!el.offsetWidth||el.disabled||el.hidden)continue;
       const r=rect(el),area=rect(box),id=el.getAttribute('mod-port-symbol')||el.dataset.plot||el.innerText||el.className;
       if(r.top<area.top-1||r.bottom>area.bottom+1||r.left<area.left-1||r.right>area.right+1)problem.push('overflow '+id);
       if(el.matches('select,button,.hb-pot,.hb-number')){
         const ring=el.matches('.hb-amount:not(.hb-pin)');
         if(!el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height*(ring ? .07 : .5))))problem.push('unreachable '+id+' via '+document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.className+' '+r.x.toFixed(1)+' '+r.y.toFixed(1));
         if(el.getAttribute('mod-role')==='input-control-port')controls.push(id);
       }
       if(el.matches('.hb-dial>span:first-child,.hb-head>span,select,button:not(.hb-amount)'))areas.push([id,r]);
     }
     for(const [i,[id,r]] of areas.entries())for(const [other,s] of areas.slice(i+1)){
       if(Math.min(r.right,s.right)-Math.max(r.left,s.left)>.9&&Math.min(r.bottom,s.bottom)-Math.max(r.top,s.top)>.9)collisions.push(id+' x '+other);
     }
     const cells=[...page.querySelectorAll('.hb-part')].map(e=>[rect(e).x,rect(e).width,rect(e).height]);
     return {problem,collisions,cells,controls:[...new Set(controls)].sort(),sockets:[...document.querySelectorAll('.hfsocket')].filter(el=>el.offsetWidth).length};
   },name);
   assert.deepEqual(g.problem,[],name+' labels and pointer hits: '+g.problem);assert.deepEqual(g.collisions,[],g.collisions.join(', '));
   assert.equal(g.sockets,15);if(name==='synth'){
      assert.equal(g.cells.length,9);
      for(const [i,[x,w]] of g.cells.entries()){
        assert(Math.abs(w-g.cells[0][1]*(i%3===2 ? .8 : 1))<.1,'Synth column widths follow 5 / 5 / 4');
        assert(Math.abs(x-g.cells[i%3][0])<.1,'same x across rows');
      }
   }
   return g.controls;
 };
 await p.goto(url);await p.waitForSelector('#export:enabled');await p.selectOption('#presets','wt');
 const originals=await p.evaluate(()=>JSON.stringify(params));
 const expectedSynth=await inspect('synth'),expectedLive=await inspect('live');
 assert.equal(expectedSynth.length,46);assert.equal(expectedLive.length,25);
 await click('.hb-phase .hfmethod');assert.equal(await key('morph_mode'),1);
 await click('#play');await p.waitForFunction(()=>playing&&instant().p>19000);
 await p.waitForFunction(()=>document.querySelector('.hb-capture b').textContent==='Captured');
 await shot('study-input-waveform');
 await click('.hb-partials .hfmethod');assert.equal(await key('morph_mode'),2);
 await p.evaluate(()=>{change('helm.morph_time',1050);change('helm.morph_curve',.68);change('helm.morph_split',6);change('helm.morph_partials',25);change('helm.morph_tilt',-1.6);change('helm.morph_balance',-.32)});
 await p.waitForTimeout(200);await shot('study-input-morph');
 await select('morph_freeze',1);await p.waitForFunction(()=>document.querySelector('.hb-capture b').textContent==='Frozen');
 await click('#hfOld');await tab('morph');assert.equal(await key('morph_mode'),2);
 await click('#hfNew');assert.equal(await key('morph_mode'),2);assert.equal(await p.locator('.hb-partials .hfmethod').getAttribute('aria-pressed'),'true');
 await click('#stop');await click('#revert');
 await tab('synth');await click('#play');await p.waitForFunction(()=>playing&&instant().p>27000);
 await shot('study-synth');await click('#stop');
 for(const [width,height] of [[1366,768],[1280,720],[1920,1080]]){
   await p.setViewportSize({width,height});await settle();
   assert.deepEqual(await inspect('synth'),expectedSynth);
   assert.deepEqual(await inspect('live'),expectedLive);
   if(width===1366){await p.mouse.move(5,5);await p.screenshot({path:'input-1366.png',fullPage:true})}
 }
 assert.equal(await p.evaluate(()=>JSON.stringify(params)),originals);
 for(const m of [0,1,2,3]){
   await select('mode',m);await settle();assert.equal(await p.isDisabled('.hb-phase .hfmethod'),m!==3);
   await inspect('live');
 }
 for(let i=0;i<4;i++){await click('#hfOld');await tab('morph');await click('#hfNew')}
 assert.equal(await p.locator('.hfmethod').count(),2);assert.equal(await p.locator('#hfTables').count(),1);
 assert.deepEqual(await inspect('live'),expectedLive);
 await click('#helmFull');await p.waitForSelector('.hb-expanded');await inspect('synth');
 await click('#hfTables');await p.waitForSelector('#wtManager[open]');await click('#wtManager .close');
 await inspect('live');await click('#helmFull');await p.waitForFunction(()=>!document.querySelector('.hb-expanded'));
 assert.deepEqual(errors,[]);
 console.log('PASS aligned 3 × 3 Synth, '+expectedSynth.length+' Synth and '+expectedLive.length+' Input + Morph controls, live capture, frozen state, all modes, 15 sockets, legacy toggles, full screen and Wavetable manager');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exit(1)});
