// SPDX-License-Identifier: GPL-3.0-or-later
// Drive the actual offline page. No substituted controls or routing implementation.
const {chromium}=require('playwright');
const {join,resolve}=require('node:path');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
const file=resolve(process.argv[2]||join(__dirname,'../build/web/Helm-Bass-Web.html'));
const src=i=>'#helm .hb-sources [data-source="'+i+'"]';
const dst=i=>'#helm [data-destination="'+i+'"]';
const ring=i=>'#helm [data-drop="'+i+'"] .hb-amount';
const tab=name=>'#helm [data-tab="'+name+'"]';
const errors=[];
async function open(browser,options){
 const page=await browser.newPage({...options,offline:true});
 page.setDefaultTimeout(5000);
 page.on('pageerror',e=>errors.push(e.message));
 page.on('request',req=>{if(/^https?:/.test(req.url()))errors.push(req.url())});
 await page.goto(pathToFileURL(file).href);
 await page.waitForFunction(()=>ready&&scan);
 return page;
}
const row=(p,i=1)=>p.evaluate(n=>['source','target','depth'].map(k=>params['helm.route_'+n+'_'+k]),i);
const data=p=>p.evaluate(()=>({...params}));
async function point(p,selector,f=.5){
 const b=await p.locator(selector).boundingBox();
 assert(b,selector);
 return [b.x+b.width*f,b.y+b.height*f];
}
async function desktop(browser){
 const p=await open(browser,{viewport:{width:1440,height:940}});
 const click=s=>p.locator(s).click();
 const move=async(s,steps=1)=>p.mouse.move(...await point(p,s),{steps});
 async function press(s,f){await p.mouse.move(...await point(p,s,f));await p.mouse.down()}
 async function drag(from,to){await press(from);await move(to,5);await p.mouse.up()}
 const base=await data(p);
 const reset=async()=>{await p.evaluate(()=>loadPreset('live'));await p.waitForSelector('#helm .hb-amount:visible',{state:'hidden'})};
 const cut=dst(3);
 await drag(src(2),'#helm .hb-pot[mod-port-symbol="level"]');
 await press(src(3));await move(cut);await p.keyboard.press('Escape');await p.mouse.up();
 assert.deepEqual(await data(p),base);
 await click(tab('motion'));
 await press('#helm .hb-motion canvas[data-plot="mono_lfo_1"]');
 await move(tab('synth'),4);
 await p.waitForSelector('#helm [data-view="synth"]');
 await move(cut,4);
 assert.deepEqual(await data(p),base);
 assert(await p.locator('[data-drop="3"].hb-over').isVisible());
 await p.mouse.up();
 assert.deepEqual(await row(p),[1,3,20]);
 await press(ring(3),.815);
 const [x,y]=await point(p,ring(3),.815);
 await p.mouse.move(x,y+47,{steps:5});await p.mouse.up();
 const depth=(await row(p))[2];
 assert(depth<-25 && depth>-29);
 assert.equal((await data(p))['helm.cut'],base['helm.cut']);
 await press(ring(3),.815);await p.mouse.move(x,y-43,{steps:4});
 await p.keyboard.press('Escape');await p.mouse.up();
 assert.equal((await row(p))[2],depth);
 await drag(src(1),cut);
 await p.waitForSelector('.hb-route-edit');
 assert.deepEqual(await row(p,2),[0,0,0]);
 await click('.hb-edit-close');
 await click(src(6));await click(cut);
 assert.deepEqual(await row(p,2),[6,3,20]);
 await p.locator(src(6)).hover();
 assert(await p.locator('[data-drop="3"].hb-connected').isVisible());
 assert(await p.locator(tab('synth')+'.hb-connected').isVisible());
 await p.locator(cut).hover();
 assert.equal(await p.locator('.hb-sources .hb-connected').count(),2);
 assert.deepEqual(await row(p,2),[6,3,20]);
 await press(ring(3),.815);await p.mouse.up();
 assert.equal(await p.locator('.hb-route-list button').count(),2);
 await p.locator('.hb-route-list button').first().click();
 await p.locator('.hb-route-edit input').press('Home');
 assert.deepEqual(await row(p),[1,3,-100]);
 await click('.hb-unlink');
 assert.deepEqual(await row(p),[0,0,0]);
 assert.deepEqual(await row(p,2),[6,3,20]);
 await p.locator(src(9)).press('Enter');await p.locator(dst(14)).press('Enter');
 assert.deepEqual(await row(p),[9,14,20]);
 await p.locator(ring(14)).press('ArrowUp');
 assert.deepEqual(await row(p),[9,14,21]);
 const saved=await data(p);
 await click('#save');await p.fill('#pname','Route test');await click('#keep');
 await reset();assert.deepEqual(await data(p),base);
 await p.reload();await p.waitForFunction(()=>ready&&scan);
 await p.selectOption('#presets','user0');
 await p.waitForSelector(ring(14));await p.waitForSelector(ring(3));
 assert.deepEqual(await data(p),saved);
 await reset();
 console.log('PASS cross-tab drag, cancel, bipolar depth, duplicate, multi-source, keyboard, delete, save and reload');
 // Preserve partly edited rows as well as running ones, even at depth zero.
 await p.evaluate(()=>change('helm.route_1_source',7));
 for(let id=1;id<=7;id++)await drag(src(id),cut);
 assert.deepEqual(await row(p),[7,0,0]);
 assert.deepEqual(await row(p,8),[7,3,20]);
 const full=await data(p);
 await drag(src(8),dst(4));
 assert.match(await p.locator('.hb-route-tip').innerText(),/No free route/);
 await drag(src(2),cut);
 await p.waitForSelector('.hb-route-edit');
 assert.deepEqual(await data(p),full);
 await click('.hb-edit-close');await reset();
 console.log('PASS partial rows and eight-slot limit, editing when full');
 // All destinations, including selectors and the shared bottom strip.
 const seen=new Set(),sources=new Set();
 for(const button of await p.locator('#helm [data-tab]').all()){
   const name=await button.getAttribute('data-tab');
   await button.click();
   const tiles=p.locator('#helm .hb-sources [data-source]:visible');
   assert.equal(await tiles.count(),name==='presets'?0:11,name);
   if(name==='presets')continue;
   const targets=await p.locator('#helm [data-drop]:visible').evaluateAll(nodes=>nodes.map(el=>Number(el.dataset.drop)));
   for(const id of targets){
     if(seen.has(id))continue;
     const source=seen.size%11+1;
     const from=src(source)+(source<=3?' canvas':'');
     const [a,b]=await point(p,from),[c,d]=await point(p,dst(id));
     assert(a>0 && a<1440 && b>0 && b<940 && c>0 && c<1440 && d>0 && d<940,name+' '+id);
     await drag(from,dst(id));
     assert.deepEqual(await row(p),[source,id,20],name+' '+id);
     const expected={...base,'helm.route_1_source':source,'helm.route_1_target':id,'helm.route_1_depth':20};
     assert.deepEqual(await data(p),expected);
     await reset();seen.add(id);sources.add(source);
   }
 }
 assert.equal(seen.size,59);assert.equal(sources.size,11);
 console.log('PASS all 59 destinations and 11 sources on the control pages with no base-value changes');
 await p.close();
}
async function mobile(browser){
 const p=await open(browser,{viewport:{width:390,height:844},hasTouch:true,isMobile:true});
 await p.locator('#helm').evaluate(el=>el.scrollIntoView());
 const base=await data(p);
 await p.locator(src(1)).tap();await p.locator(dst(3)).tap();
 assert.deepEqual(await row(p),[1,3,20]);
 await p.locator(src(7)).tap();await p.locator(tab('routes')).tap();await p.locator(dst(1)).tap();
 assert.deepEqual(await row(p,2),[7,1,20]);
 await p.locator(tab('synth')).tap();
 await p.locator('#helm').evaluate(el=>el.scrollIntoView());
 // A continuous touch gesture, as well as the two-tap variant.
 const session=await p.context().newCDPSession(p);
 const [x,y]=await point(p,src(2)+' canvas'),[u,v]=await point(p,dst(4));
 assert(y<844 && v>0);
 const touch=(type,x,y)=>session.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y}]});
 await touch('touchStart',x,y);
 for(let i=1;i<=6;i++)await touch('touchMove',x+(u-x)*i/6,y+(v-y)*i/6);
 await touch('touchEnd');
 assert.deepEqual(await row(p,3),[2,4,20]);
 assert.equal((await data(p))['helm.cut'],base['helm.cut']);
 assert.equal((await data(p))['helm.res'],base['helm.res']);
 console.log('PASS touch drag, two taps and tab switch on 390 × 844');
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME||undefined,headless:true,args:['--disable-dev-shm-usage','--mute-audio']});
 try{
   await desktop(browser);
   await mobile(browser);
   assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(err=>{console.error(err,errors);process.exit(1)});
