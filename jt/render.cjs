// SPDX-License-Identifier: GPL-3.0-or-later
const fs=require('node:fs'),assert=require('node:assert/strict');
const puppeteer=require('puppeteer-core');
const root='bundles/JTBassMIDICVFast.lv2/modgui/';
const src=s=>fs.readFileSync(root+s,'utf8');
const specs={
 legato:[0,0,1,'toggled'],legato_gap:[200,20,1000,'integer'],legato_sync:[0,0,4],legato_fade:[150,0,2000,'integer'],
 out_gain:[0,-24,18],synth_in:[10,2,120],bass_out:[120,0,300],crossfade:[0,0,1,'toggled'],tie:[0,0,1,'toggled'],
 octave:[0,-1,2],repluck:[55,0,100],sensitivity:[-48,-80,-10],env_gain:[2.5,.1,10],slew:[2,0,20],thru:[1,0,1],thru_fx:[0,0,2],fuzz_mix:[60,0,100],
 dynamics:[.7,0,1],pulse_ms:[5,1,25],bend_range:[2,0,24,'integer'],channel:[1,1,16,'integer'],hold_mode:[0,0,2],
 predict:[1,0,1,'toggled'],release:[0,0,1,'toggled','trigger'],hold:[0,0,1,'toggled'],sync:[0,0,1,'toggled']
};
const widget=s=>'[mod-role=input-control-port][mod-port-symbol="'+s+'"]';
(async function(){
 const browser=await puppeteer.launch({executablePath:process.env.CHROME,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
   const page=await browser.newPage(),errors=[];
   page.on('pageerror',err=>{errors.push(String(err));console.error('UI error',String(err))});
   await page.setViewport({width:540,height:740,deviceScaleFactor:1});
   await page.setContent('<!DOCTYPE html><meta charset=utf-8><style>body{padding:28px}'+src('style.css')+'</style>'+src('icon.html').replace('jtf9{{{cns}}} ','')+'<script>window.jtPanel=('+src('panel.js')+');var desktop=null;</script>');
   await page.addScriptTag({path:require.resolve('jquery')});
   await page.addScriptTag({path:'modgui.js'});
   await page.evaluate(specs=>{
      window.isSDK=true;
      const icon=$('.jtf9'),data={},ports=[],controls={},writes=[];
      const emit=(symbol,value)=>window.jtPanel({type:'change',icon,data,symbol,value});
      window.writes=writes;
      window.hostSet=(s,v)=>{
          if(controls[s])controls[s].controlWidget('setValue',v,true);
          emit(s,v);
      };
      icon.find('[mod-role=input-control-port]').each(function(){
        const symbol=this.getAttribute('mod-port-symbol'),c=$(this);
        if(!specs[symbol]||controls[symbol])throw Error('Missing or duplicate '+symbol);
        controls[symbol]=c;
        const [value,minimum,maximum,...properties]=specs[symbol];
        const port={symbol,properties,scalePoints:[],ranges:{minimum,maximum,default:value}};
        c.controlWidget({port,dummy:false,change:(e,v)=>{writes.push([symbol,v]);emit(symbol,v);}});
        ports.push({symbol,value});
      });
      if(Object.keys(controls).length!==26)throw Error('Wrong control count');
      for(const [symbol,value] of Object.entries({note:28,strikes:4,env_meter:6.7,pitch_lock:1}))ports.push({symbol,value});
      window.jtPanel({type:'start',icon,data,ports});
   },specs);
   const panel=await page.$('.jtf9');
   assert.equal(await panel.$eval('.j9-brand', n=>n.textContent),'JT Bass MIDI CV');
   const str=s=>page.$eval(s,e=>e.textContent);
   const val=s=>page.$eval(widget(s),e=>e.value);
   const count=()=>page.evaluate(()=>writes.length);
   const read=()=>page.evaluate(()=>writes.slice());
   const set=(s,v)=>page.evaluate((s,v)=>hostSet(s,v),s,v);
   const tab=async s=>{const before=await count();await page.click('[data-tab='+s+']');assert.equal(await page.$eval('.jtf9',e=>e.dataset.page),s);assert.equal(await count(),before);};
   async function capture(name) {
      const bad=await page.evaluate(()=>{
         const issues=[];
         const rect=s=>document.querySelector(s).getBoundingClientRect();
         if(rect('.j9-brand').right>rect('.j9-top label').left)issues.push('title');
         const foot=rect('.j9-bottom');
         for(const el of document.querySelectorAll('.j9-panel [mod-role=input-control-port],.j9-tabs button,.j9-foot')){
            const r=el.getBoundingClientRect();
            if(!r.width)continue;
            const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
            if(!el.contains(hit))issues.push('covered '+el.outerHTML.slice(0,120));
            if(el.closest('.j9-page')&&r.bottom>foot.top)issues.push('overlap');
         }
         for(const s of ['.j9-value','.j9-label','.j9-help','.j9-field','.j9-screen','.j9-grid']){
           for(const n of document.querySelectorAll(s))if(n.clientWidth&&n.scrollWidth>n.clientWidth+2)issues.push('overflow '+s+' '+n.textContent);
         }
         return issues;
      });
      await panel.screenshot({path:name+'.png',type:'png',omitBackground:true});
      assert.deepEqual(bad,[]);
   }
   assert.equal(await str('.j9-note span'),'E1');
   assert.equal(await str('.j9-meter span'),'6.7 V');
   assert.ok(await page.$('.j9-lock.j9-valid'));
   assert.ok(await page.$('.j9-unit[data-dial=fuzz_mix].j9-muted'));
   assert.ok(await page.$('[data-dial=bass_out].j9-muted'));
   assert.ok(!(await page.$(widget('tie')+'.on')));
   await page.click(widget('tie'));
   assert.deepEqual((await read()).slice(-1),[['tie',1]]);
   assert.ok(await page.$(widget('tie')+'.on'));
   await set('tie',0);
   assert.ok(!(await page.$(widget('tie')+'.on')));
   await page.click(widget('crossfade'));
   assert.deepEqual((await read()).slice(-1),[['crossfade',1]]);
   assert.ok(!(await page.$('[data-dial=bass_out].j9-muted')));
   assert.equal(await str('[data-dial=bass_out] .j9-value'),'120 ms');
   assert.equal(await str('[data-dial=synth_in] .j9-value'),'10 ms');
   await set('synth_in',0);
   assert.equal(await str('[data-dial=synth_in] .j9-value'),'2 ms');
   await set('synth_in',10);
   assert.equal(await str('[data-dial=out_gain] .j9-value'),'0 dB');
   await capture('Live');
   fs.copyFileSync('Live.png',root+'screenshot.png');
   await page.setViewport({width:540,height:740,deviceScaleFactor:.5});
   await panel.screenshot({path:root+'thumbnail.png',omitBackground:true});
   await page.setViewport({width:540,height:740,deviceScaleFactor:1});
   await tab('midi');await capture('MIDI');
   await tab('legato');
   await page.click(widget('legato'));
   assert.deepEqual((await read()).slice(-1),[['legato',1]]);
   assert.ok(await page.$('.jtf9.j9-joined'));
   assert.equal(await str('.j9-time-head b'),'200 ms');
   await page.select(widget('legato_sync'),'2');
   assert.deepEqual((await read()).slice(-1),[['legato_sync',2]]);
   assert.equal(await str('.j9-time-head b'),'250 ms');
   await set('legato_clock',100);
   assert.equal(await str('.j9-time-head b'),'300 ms');
   assert.equal(await str('.j9-time-head small'),'100 BPM');
   assert.ok(await page.$eval(widget('legato_gap'),e=>!e.getClientRects().length));
   await capture('Legato');
   await set('legato_sync',0);await set('legato',0);
   await tab('midi');
   assert.ok(await page.$(widget('predict')+'.on'));
   await page.select(widget('channel'),'16');await page.select(widget('hold_mode'),'2');
   await page.click(widget('predict'));await page.click(widget('release'));
   assert.deepEqual((await read()).slice(-4),[['channel',16],['hold_mode',2],['predict',0],['release',1]]);
   await set('release',0);
   assert.match(await str('.j9-help'),/Stack/);
   await page.click(widget('hold'));await page.click(widget('sync'));
   await set('out_gain',6.5);await set('env_gain',4.25);await set('slew',12);await set('thru',.2);
   await tab('live');
   assert.equal(await str('[data-dial=env_gain] .j9-value'),'4.25×');
   assert.equal(await str('[data-dial=slew] .j9-value'),'12 ms');
   assert.equal(await str('[data-dial=thru] .j9-value'),'20%');
   assert.equal(await str('[data-dial=out_gain] .j9-value'),'+6.5 dB');
   await page.select(widget('thru_fx'),'2');
   assert.ok(!(await page.$('.j9-unit[data-dial=fuzz_mix].j9-muted')));
   await page.select(widget('octave'),'-1');
   const before=await count();
   for(const pageId of ['live','legato','midi']){
     await tab(pageId);
     const ids=await page.$$eval('.j9-'+pageId+' .j9-pot',els=>els.map(e=>e.getAttribute('mod-port-symbol')));
     for(const id of ids){
       const el=await page.$(widget(id)),b=await el.boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2;
       const start=await count();
       await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x,y-22,{steps:5});await page.mouse.up();
       assert.ok((await read()).slice(start).some(v=>v[0]===id&&Number.isFinite(v[1])),'drag '+id);
     }
   }
   assert.ok(await count()>before);
   assert.equal(await val('channel'),'16');assert.equal(await val('hold_mode'),'2');assert.equal(await val('octave'),'-1');
   assert.equal(await page.$$eval('.j9-bottom .j9-switch.on',e=>e.length),2);
   await set('env_meter',10);await set('pitch_lock',0);
   assert.ok(await page.$('.j9-full'));assert.ok(!(await page.$('.j9-valid')));
   assert.equal(await str('.j9-note span'),'E1');
   await set('env_meter',0);await set('note',-1);await set('strikes',5);
   assert.equal(await str('.j9-meter span'),'0.0 V');assert.equal(await str('.j9-note span'),'–');
   assert.equal(await str('.j9-hits span'),'05');
   await tab('live');assert.equal(await val('thru_fx'),'2');
   assert.deepEqual(errors,[]);
   console.log('PASS MOD widgets in Chromium: all 26 controls, page changes without writes, hidden controls, MIDI Release, independent meters and hit count.');
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exit(1)});
