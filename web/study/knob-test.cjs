// SPDX-License-Identifier: GPL-3.0-or-later
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright'), assert=require('node:assert/strict');
const url=require('node:url').pathToFileURL(process.argv[2]||process.cwd()+'/Helm-Bass-Study.html').href;
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.BROWSER_BIN||undefined,headless:true,args:['--disable-dev-shm-usage','--mute-audio']});
 try{
  const p=await browser.newPage({offline:true,viewport:{width:1570,height:1010}});
  const errors=[];
  p.setDefaultTimeout(5800);
  p.on('pageerror',err=>errors.push(err.message));
  await p.goto(url);await p.waitForSelector('#export:enabled');
  const tab=k=>p.click('#helm [data-tab='+k+']');
  const inspect=async()=>{
   await p.mouse.move(4,4);
   const report=await p.evaluate(()=>{
    const root=document.querySelector('#helm .hb-fast.hfwide'),keys=[],fail=[];
    const scale=root.getBoundingClientRect().width/950;
    if(root.dataset.view==='steps'){
     const side=root.querySelector('.hb-steps>.hfside'),grid=root.querySelector('.hb-steps>.hb-step-grid');
     if(side.nextElementSibling!==grid||side.offsetWidth!==268||grid.offsetWidth!==650||
        side.getBoundingClientRect().right>grid.getBoundingClientRect().left||side.offsetTop!==grid.offsetTop)
      fail.push('Steps + Arp column order or dimensions');
    }
    const at=(e,x,y,key)=>{if(!e.contains(document.elementFromPoint(x,y)))fail.push([key,document.elementFromPoint(x,y)?.className])};
    const center=(el,key)=>{const a=el.getBoundingClientRect();at(el,a.x+a.width/2,a.y+a.height/2,key)};
    for(const pot of root.querySelectorAll('.hb-pot')){
     if(!pot.offsetWidth)continue;
     const key=pot.getAttribute('mod-port-symbol'),ring=pot.closest('.hb-ring');
     const [d,grab]=pot.closest('.hb-strip')?[25,30]:pot.closest('.hb-cable')?[23,27]:
       pot.closest('.hb-step-grid')?[24,29]:pot.closest('.hb-matrix-grid,.hfside')?[29,36]:[27,33];
     const r=ring.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
     if(ring.offsetWidth!==d||ring.offsetHeight!==d||pot.offsetWidth!==d-4||pot.offsetHeight!==d-4)fail.push([key,'size']);
     at(pot,x,y,key);
     const depth=ring.querySelector('.hb-amount:not([hidden])');
     if(depth)at(depth,x,r.y-2.5*scale,key+' depth');
     else for(const sign of [-1,1])at(pot,x+sign*(grab/2-1)*scale,y,key+' grab');
     center(pot.closest('.hb-dial').querySelector('.hb-number'),key+' number');
     keys.push(key);
    }
    for(const el of root.querySelectorAll('.hfmode,.hfstepnote'))if(el.offsetWidth)center(el,el.className);
    return {keys,fail,view:root.dataset.view};
   });
   assert.deepEqual(report.fail,[],report.view+' '+JSON.stringify(report.fail));
   return report.keys;
  };
  const drag=async(selector,dx,dy)=>{
   const a=await p.locator(selector).boundingBox(),scale=await p.locator('#helm .hb-fast').evaluate(el=>el.getBoundingClientRect().width/950);
   const x=a.x+a.width/2+dx*scale,y=a.y+a.height/2+dy*scale;
   await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x,y-12,{steps:5});await p.mouse.up();
  };
  const value=k=>p.evaluate(k=>params['helm.'+k],k);
  let all;
  for(const [width,height] of [[1570,1010],[1366,768],[1280,720]]){
   await p.setViewportSize({width,height});
   await p.selectOption('#presets','wt');
   const keys=new Set();
   for(const name of ['synth','live','mix','motion','matrix','steps','presets']){
    await tab(name);
    for(const k of await inspect())keys.add(k);
   }
   assert.equal(keys.size,160);
   if(all)assert.deepEqual(keys,all);
   all=keys;
   await tab('steps');await p.click('.hfpower');await inspect();await p.click('.hfpower');
   await tab('synth');
   const first='#helm .hb-synth .hb-pot[mod-port-symbol=osc_1_volume]',second='#helm .hb-synth .hb-pot[mod-port-symbol=osc2]';
   const slot=await p.locator(first+' + .hb-amount').getAttribute('data-slot');
   const depth='route_'+slot+'_depth',start=await value(depth),base=await value('osc_1_volume');
   await drag(first,0,-16);
   assert.notEqual(await value(depth),start);assert.equal(await value('osc_1_volume'),base);
   const adjusted=await value(depth);
   await drag(first,0,0);
   assert.notEqual(await value('osc_1_volume'),base);assert.equal(await value(depth),adjusted);
   const other=await value('osc2');
   await drag(second,15,0);assert.notEqual(await value('osc2'),other);
   const num=p.locator(second).locator('../..').locator('.hb-number');
   await num.click();await num.locator('input').fill('0.42');await num.locator('input').press('Enter');
   assert(Math.abs(await value('osc2')-.42)<1e-5);
   await p.click('#revert');
   console.log('PASS',width,'×',height,keys.size,'unique dials, grab areas, value entry, depth and both step layouts');
  }
  assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exit(1)});
