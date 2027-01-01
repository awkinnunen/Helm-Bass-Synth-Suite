// SPDX-License-Identifier: GPL-3.0-or-later
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright'), assert=require('node:assert/strict'), fs=require('node:fs');
const url=require('node:url').pathToFileURL(process.argv[2]||process.cwd()+'/Helm-Bass-Study.html').href;
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.BROWSER_BIN||undefined,headless:true,args:['--disable-dev-shm-usage','--mute-audio','--no-default-browser-check']});
 try{
  const p=await browser.newPage({offline:true,viewport:{width:1570,height:1010},acceptDownloads:true});
  p.setDefaultTimeout(7500);
  const errors=[];
  p.on('pageerror',e=>{errors.push(e.message);console.error(String(e).slice(0,160))});
  p.on('dialog',async d=>{errors.push(d.message());await d.dismiss()});
  const select=(s,v)=>p.selectOption(s,String(v));
  const download=async(id,file)=>{const [d]=await Promise.all([p.waitForEvent('download',{timeout:15000}),p.click(id)]);await d.saveAs(file)};
  const open=async()=>{await p.goto(url);await p.waitForSelector('#export:enabled')};
  const pitch=async()=>p.evaluate(()=>Math.round(params['helm.step_seq_00']*24+66));
  const preview=async()=>p.locator('.hfnotes span').allTextContents();
  const head=p.locator('.hfstepnote').first();
  const dial=p.locator('#helm .hb-pot[mod-port-symbol=step_seq_00]');
  const numeric=p.locator('.hb-step-grid>.hb-row .hb-number').first();
  const mode=k=>select('#hfScale',k), key=k=>select('#hfRoot',k);
  await open();
  assert.equal(await p.locator('#hfScale').inputValue(),'chromatic');
  assert.equal(await p.locator('.hfstepnote:visible').count(),16);
  await mode('minor');assert.deepEqual(await preview(),['C','D','E♭','F','G','A♭','B♭']);
  await dial.press('ArrowUp');assert.equal(await pitch(),62);
  await dial.press('ArrowUp');assert.equal(await pitch(),63);
  await dial.press('ArrowDown');assert.equal(await pitch(),62);
  await mode('minor_pent');assert.equal(await pitch(),63);
  await mode('chromatic');assert.equal(await pitch(),62);
  await mode('minor_pent');
  await numeric.click();
  await p.fill('.precise','-0.25');await p.locator('.precise').press('Enter');
  assert.equal(await pitch(),60);
  await dial.press('ArrowRight');assert.equal(await pitch(),63);
  await dial.press('ArrowLeft');assert.equal(await pitch(),60);
  const box=await dial.boundingBox();
  await p.mouse.move(box.x+box.width/2,box.y+box.height/2);
  await p.mouse.down();await p.mouse.move(box.x+box.width/2,box.y+box.height/2-7,{steps:7});await p.mouse.up();
  assert.equal(await pitch(),63);
  await p.click('#revert');
  await key(2);await mode('dorian');
  assert.deepEqual(await preview(),['D','E','F','G','A','B','C']);
  await key(11);await mode('major');assert.equal(await pitch(),59); // C is between B and C sharp.
  await p.click('.hfpower');assert.equal(await pitch(),60);
  assert.equal(await p.isDisabled('#hfScale'),true);await p.click('.hfpower');assert.equal(await pitch(),59);
  await p.evaluate(()=>change('helm.shift',22));assert.equal(await pitch(),60);
  assert.equal(await p.isDisabled('#hfScale'),true);
  await p.evaluate(()=>change('helm.shift',24));assert.equal(await pitch(),59);
  await p.click('#hfOld');assert.equal(await p.locator('.hfstepnote:visible').count(),0);
  await p.click('#hfNew');assert.equal(await pitch(),59);
  await p.click('#revert');assert.equal(await pitch(),60);
  await p.click('[data-mask=allS]');
  assert.equal(await p.locator('.hfstepnote:visible').count(),32);
  // Compute an independent inventory from interval sizes in semitones.
  const scales={
    chromatic:'111111111111',major:'2212221',minor:'2122122',dorian:'2122212',
    phrygian:'1222122',lydian:'2221221',mixolydian:'2212212',locrian:'1221222',
    harmonic_minor:'2122131',melodic_minor:'2122221',major_pent:'22323',minor_pent:'32232',blues:'321132'
  };
  const counted=await p.evaluate(scales=>{
    const ed=Array.from(document.querySelectorAll('.hfstepnote'));
    const keys=ed.map((s,i)=>'helm.step_seq_'+String(i).padStart(2,'0'));
    const assert=(test,why)=>{if(!test)throw Error(why)};
    const names=(s)=>Array.from(s.options,o=>o.text);
    keys.forEach((k,i)=>change(k,((42+(i*19)%49)-66)/24));
    let runs=0,lists=0;
    for(const [id,intervals] of Object.entries(scales))for(let root=0;root<12;root++){
      const tag=root+' '+id,pcs=new Set();
      let n=root;
      for(const gap of intervals){pcs.add(n%12);n+=+gap}
      assert(n-root===12,tag+' intervals');
      const notes=Array.from({length:49},(_,i)=>42+i).filter(i=>pcs.has(i%12));
      const set=(selector,v)=>{const e=document.querySelector(selector);e.value=String(v);e.dispatchEvent(new Event('change',{bubbles:true}))};
      set('#hfRoot',root);set('#hfScale',id);
      assert(document.querySelector('.hfnotes').children.length===pcs.size,tag+' strip');
      const options=names(ed[0]);
      for(let i=0;i<notes.length;i++){
        const s=options[i],letter='CDEFGAB'.indexOf(s[0]),oct=Number(s.slice(-1));
        const spelled=(oct+1)*12+[0,2,4,5,7,9,11][letter]+s.split('♯').length-s.split('♭').length;
        assert(spelled===notes[i],tag+' spelling '+s+' '+notes[i]);
      }
      const matrix=values();
      ed.forEach((menu,i)=>{
        const exact=Array.from(menu.options,o=>+o.value),k=keys[i];
        assert(exact.join()===notes.join(),tag+' list '+i);
        const original=42+(i*19)%49;
        const expected=notes.reduce((a,b)=>Math.abs(a-original)<=Math.abs(b-original)?a:b);
        assert(+menu.value===expected,tag+' pitch '+i);
        assert(Math.round(66+24*matrix[ports[k][0]])===expected,tag+' renderer '+i);
        lists++;
      });
      runs++;
    }
    return {runs,lists};
  },scales);
  assert.deepEqual(counted,{runs:156,lists:4992});
  console.log('PASS',counted,'menus, pitches, key spellings, arrows, numeric edit, pointer drag, restore, legacy size');
  await p.click('#revert');
  await head.selectOption('62');await mode('minor_pent');
  assert.equal(await pitch(),63);
  await p.click('#save');await p.fill('#pname','Scale test');await download('#savefile','check-scale.json');
  await p.click('#keep');await p.waitForFunction(()=>picker.value==='user0');
  await p.reload();await p.waitForSelector('#export:enabled');await select('#presets','user0');
  assert.equal(await pitch(),63);assert.equal(await p.locator('#hfScale').inputValue(),'minor_pent');
  await mode('chromatic');assert.equal(await pitch(),62);await p.click('#revert');assert.equal(await pitch(),63);
  await p.selectOption('#presets',await p.evaluate(()=>programId(0)));assert.equal(await p.isDisabled('#hfScale'),true);
  await p.click('#save');await p.setInputFiles('#presetfile','check-scale.json');await p.waitForFunction(()=>picker.value==='imported');
  assert.equal(await pitch(),63);await mode('chromatic');assert.equal(await pitch(),62);
  await p.click('#revert');
  // The recorded bass passes through A and B, both outside C minor pentatonic.
  for(const i of [2,4,6])await p.locator('.hfstepnote').nth(i).selectOption('63');
  await download('#export','check-scale.wav');
  await p.click('[data-mask=allF]');await download('#export','check-scale-follow.wav');
  assert.equal(Buffer.compare(fs.readFileSync('check-scale-follow.wav'),fs.readFileSync('check-allF.wav')),0);
  await p.click('[data-mask=steps]');await p.click('#play');
  await p.waitForFunction(()=>playing&&instant().p>5000);
  await mode('major');assert.equal(await pitch(),62);
  await mode('minor_pent');assert.equal(await pitch(),63);
  await p.mouse.move(7,7);
  await p.waitForFunction(()=>playing&&instant().p>54000);
  await p.screenshot({path:'scale-chain.png',clip:{x:18,y:259,width:1534,height:693}});
  await p.locator('.hb-fast').screenshot({path:'scale-panel.png'});
  await p.click('#stop');
  await p.click('#hfWire');await p.setViewportSize({width:1366,height:768});await p.mouse.move(7,7);await p.waitForTimeout(300);
  await p.screenshot({path:'scale-1366.png'});
  assert.equal(await p.locator('.hfsocket:visible').count(),15);
  // Read an earlier preset with no scale metadata.
  const legacy=JSON.parse(fs.readFileSync('check-preset.json'));
  delete legacy.sfScale;
  await p.click('#save');
  await p.setInputFiles('#presetfile',{name:'legacy.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(legacy))});
  await p.waitForFunction(()=>!document.getElementById('bank').open);
  assert.equal(await p.locator('#hfScale').inputValue(),'chromatic');
  assert.equal(await p.evaluate(()=>hfMask),legacy.sfMask);
  assert.equal(await pitch(),60);
  assert.deepEqual(errors,[]);
  console.log('PASS browser save, import, live mode switch, 15 sockets and unchanged Follow WAV');
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exit(1)});
