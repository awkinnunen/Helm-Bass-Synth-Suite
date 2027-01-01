// SPDX-License-Identifier: GPL-3.0-or-later
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright'), path=require('node:path');
const url=require('node:url').pathToFileURL(process.argv[2]||process.cwd()+'/Helm-Bass-Study.html').href;
(async()=>{
const browser=await chromium.launch({executablePath:process.env.BROWSER_BIN||undefined,headless:true,args:['--disable-dev-shm-usage','--mute-audio','--no-default-browser-check']});
try {
 const p=await browser.newPage({offline:true,viewport:{width:1570,height:1010}});
 p.setDefaultTimeout(2200);
 p.on('pageerror',err=>console.log('ERR',String(err).slice(0,200),err.stack?.slice(0,245)));
 p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,140))});
 await p.goto(url);await p.waitForTimeout(330);
 console.log(await p.evaluate(()=>[document.querySelector('.hb-fast').className,document.querySelector('.hb-fast').dataset.view,document.querySelectorAll('.hfsocket').length,document.querySelectorAll('.hfmode').length,document.querySelector('#play').disabled]));
 await p.screenshot({path:'study.png',fullPage:true});
 await p.mouse.move(7,7);
 await p.locator('#play').click();await p.mouse.move(6,7);
 await p.waitForFunction(()=>playing&&instant().p>52000);
 await p.screenshot({path:'chain.png',clip:{x:18,y:259,width:1534,height:693}});
 await p.screenshot({path:'full-nowire.png',fullPage:true});
 await p.selectOption('#hfScale','minor_pent');
 await p.locator('.hfstepnote').nth(2).selectOption('63');
 await p.locator('.hfstepnote').nth(6).selectOption('63');
 await p.mouse.move(5,5);
 await p.waitForTimeout(160);
 await p.screenshot({path:'scale-example.png',clip:{x:18,y:259,width:1534,height:693}});
 await p.screenshot({path:'scale-detail.png',clip:{x:543,y:261,width:978,height:690}});
 await p.click('#revert');
 await p.locator('#stop').click();await p.locator('#hfWire').click();await p.mouse.move(5,5);
  for(const key of ['steps','synth','mix','motion','live','presets','matrix']){
 await p.locator('#helm [data-tab='+key+']').click();
 await p.mouse.move(6,7);await p.locator('.hb-fast').screenshot({path:'new-'+key+'.png'});
 console.log(key,await p.evaluate(()=>{
 const g=document.querySelector('.hb-fast'),men=g.querySelector('.hb-page.hb-'+g.dataset.view);let a=men.getBoundingClientRect();
 return [Math.round(a.width),Math.round(a.height),Math.round(a.top-g.getBoundingClientRect().top),[...men.querySelectorAll('select,.hb-ring,.hb-number,.hb-head,button')].filter(k=>{
 if(!k.offsetWidth||k.closest('.hb-items,.hb-categories,#libList,#libDetail'))return false;
 const b=k.getBoundingClientRect(), parent=(k.closest('.hb-part')||men).getBoundingClientRect();
 return b.right>parent.right+1||b.left<parent.left-1||b.top<parent.top-1||b.bottom>parent.bottom+1
 }).map(z=>z.getAttribute('mod-port-symbol')||z.className).slice(0,24)]
 }));
 }
 for(const [w,h] of [[1366,768],[1280,720],[1920,1080],[390,844]]){
 await p.setViewportSize({width:w,height:h});
 await p.locator('#helm [data-tab=steps]').click();await p.waitForTimeout(120);
 console.log(w,await p.evaluate(()=>[document.body.scrollWidth,document.body.scrollHeight,document.querySelector('.hb-fast').getBoundingClientRect().bottom]));
 await p.screenshot({path:'s'+w+'.png',fullPage:true});
 }
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exit(1)});
