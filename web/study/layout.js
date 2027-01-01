// SPDX-License-Identifier: GPL-3.0-or-later
// Compare layouts with the same playback state, widgets and routing.
hfUI=(()=>{
 const root=one('#helm .hb-fast'),rack=one('.rack'),stage=one('.hfstage'),nav=root.querySelector('.hb-nav');
 const q=s=>root.querySelector(s),all=s=>[...root.querySelectorAll(s)],pg=id=>q('.hb-page.hb-'+id);
 const btn=id=>q('[data-tab="'+id+'"]'),oldLabels={},moves=[],newNodes=[];
 const map={voices:'synth',morph:'live',routes:'matrix',rhythm:'steps'};
 const titles={synth:'Synth',live:'Input + Morph',mix:'Mix + FX',motion:'Motion',matrix:'Matrix + Routes',steps:'Steps + Arp',presets:'Library'};
 const rootTitles={synth:'Oscillators, tuning, sub, noise, filter and envelopes',live:'Performance inputs, pitch capture and morphing',mix:'Levels, stereo, delay, reverb, stutter and resampling',motion:'Three shared LFOs, Poly LFO, modulation envelope and the formant filter',matrix:'Modulation depths and eight free routes',steps:'Step sequencer, Static/Follow, tempo and arpeggiator',presets:'Browse sounds'};
 const menu=['synth','live','mix','motion','matrix','steps','presets'];
 for(const key of menu)oldLabels[key]=btn(key).textContent;
 const parts=id=>[...pg(id).querySelectorAll('.hb-grid>.hb-part')];
 const [osc,filter,amp,filterEnv]=parts('synth');
 const [osc1,osc2,sub,feedback,articulation]=parts('voices');
 const [liveIn,env,cv,midi]=parts('live');
 const [capture,path,partials,phase]=parts('morph');
 const [clock,arp,stutter,repeat,resample]=parts('rhythm');
 const cables=q('.hb-cables'),vocal=q('.hb-vocal');
 const make=(tag,cls,html='')=>{const el=document.createElement(tag);el.className=cls;el.innerHTML=html;return el};
 let wide=false,drawCables=false,stepButtons=[];
 function move(node,into){
   const stub=document.createComment('layout');node.before(stub);
   moves.push([node,stub]);into.append(node);
 }
 function add(el,into,before=null){newNodes.push(el);into.insertBefore(el,before);return el}
 function row(id,columns,list){
   const line=add(make('div','hb-grid hfrow'),pg(id));
   line.style.gridTemplateColumns=columns;
   for(const node of list)move(node,line);
 }
 const tablesBtn=make('button','hftables',icon('folder')+'Wavetables');
 tablesBtn.type='button';tablesBtn.id='hfTables';
 tablesBtn.onclick=()=>hfWT.open();
 studyHint(tablesBtn,'Wavetables','Load a WAV bank into either oscillator or remove tables from this browser.');
 const activeMode=make('button','hfmethod','Waveform'),harmMode=make('button','hfmethod','Harmonic');
 [activeMode,harmMode].forEach((el,i)=>{
   el.type='button';
   el.onclick=()=>change('helm.morph_mode',params['helm.morph_mode']===i+1?0:i+1);
   studyHint(el,el.textContent+' Morph',i?'Blend the levels of individual harmonics. Click again to turn Morph off.':'Blend the captured bass cycle with oscillator 1. Click again to turn Morph off.','helm.morph_mode');
 });
 function renderInput(){
   const mode=params['helm.mode'],m=params['helm.morph_mode'];
   const page=pg('live');
   page.dataset.method=String(mode===3?m:0);
   page.dataset.input=String(mode);
   for(const [i,el] of [activeMode,harmMode].entries()){
     el.setAttribute('aria-pressed',String(m===i+1));
     el.disabled=mode!==3;
   }
 }
 function build(){
   const synthColumns='repeat(2,minmax(0,5fr)) minmax(0,4fr)';
   row('synth',synthColumns,[osc,filter,articulation]);
   row('synth',synthColumns,[osc1,osc2,sub]);
   row('synth',synthColumns,[amp,filterEnv,feedback]);
   add(tablesBtn,osc.querySelector('.hb-head'));
   const flow=add(make('div','hb-grid hfrow hfflow'),pg('live'));
   for(const node of [liveIn,env,cv,midi,capture,path,phase,partials])move(node,flow);
   const note=phase.querySelector('.hb-phase-note');
   note.classList.add('hfkeepnote');
   const tip=add(make('div','hb-phase-note','Turn Phase to align the bass cycle with oscillator 1.'),note.parentNode);
   studyHint(tip,'Phase alignment','Shift the captured cycle against oscillator 1. Try it at a 50% blend.');
   capture.classList.add('hfcapture');
   env.classList.add('hfenv');
   add(activeMode,phase.querySelector('.hb-head'));
   add(harmMode,partials.querySelector('.hb-head'));
   for(const el of [activeMode,harmMode])el.parentNode.prepend(el);
   row('mix','1fr 1fr 1fr',[stutter,repeat,resample]);
   move(vocal,pg('motion').querySelectorAll('.hb-grid')[1]);
   move(cables,pg('matrix'));
   const side=add(make('div','hfside'),pg('steps'),q('.hb-step-grid'));
   move(clock,side);side.append(scaleCard);move(arp,side);
   const lib=btn('presets');move(lib,q('.hb-top'));q('.hb-bank').after(lib);
   move(q('.hb-pc'),q('#libChannel'));
   for(const id of menu){
    const button=btn(id);button.textContent=titles[id];studyHint(button,titles[id],rootTitles[id]);
    button.setAttribute('aria-description',rootTitles[id]);
   }
 }
 function restore(){
   for(const [el,stub] of moves.reverse())stub.replaceWith(el);
   for(const el of newNodes)el.remove();
   moves.length=newNodes.length=0;
   for(const k of menu) {btn(k).textContent=oldLabels[k];studyHint(btn(k),oldLabels[k],tabHints[k]);}
 }
 const ctl=make('div','hfctrl','<button type="button" class="hfbutton hfpower" title="Use a fixed note on S steps and sample the bass on F steps. The first preset is calibrated for this mode."><i></i>Static/Follow</button><div class="hflabel"><b>S</b> Static <b>F</b> Follow</div><div class="hfpatterns"><button type="button" data-mask="allS" title="Use the stored value of every step">All S</button><button type="button" data-mask="steps" title="Restore your own step pattern">Steps</button><button type="button" data-mask="allF" title="Sample bass on every step">All F</button></div>');
 q('.hb-step-grid').prepend(ctl);
 const ps=ctl.querySelector('.hfpower');
 for(const b of ctl.querySelectorAll('button')){
   studyHint(b,b.textContent,b.title);b.removeAttribute('title');
 }
 studyHint($('hfOld'),'8.0 layout','Compare the original 744 × 562 panel with the study at the same scale. Playback continues.');
 studyHint($('hfNew'),'Panel study','Use the 950 × 680 panel with six tabs and per-step Static/Follow.');
 studyHint($('hfWire'),'Cables','Show or hide the patch lines. Every socket and signal stays in place.');
 const scaleCard=make('div','hb-part hfscale',
   '<label>Root<select id="hfRoot" aria-label="Root"></select></label>'+
   '<label>Scale / Mode<select id="hfScale" aria-label="Scale / Mode"></select></label>'+
   '<div class="hfnotes" role="status" aria-label="Static notes"></div>');
 const tonic=scaleCard.querySelector('#hfRoot'),mode=scaleCard.querySelector('#hfScale'),strip=scaleCard.querySelector('.hfnotes');
 hfScale.roots.forEach((s,i)=>tonic.add(new Option(s,i)));
 for(const [id,title] of hfScale.scales)mode.add(new Option(title,id));
 tonic.onchange=mode.onchange=()=>hfScale.set(+tonic.value,mode.value);
 studyHint(tonic,'Root','First note of the scale used for stored pitches. F steps keep following the bass.');
 studyHint(mode,'Scale / Mode','Choose allowed notes for S steps. Chromatic restores unedited notes. Existing notes snap to the nearest choice, with ties going down.');
 studyHint(strip,'Available notes','The first note is the root. Only these notes appear in the S menus. F uses the played bass note.');
 const pickers=[];
 let lastScale=null,lastEnabled=false,lastSf=false;
 function renderScale(){
   const scale=hfScale.active,enabled=hfScale.enabled();
   if(lastScale===scale&&lastEnabled===enabled&&lastSf===hfMode)return;
   lastScale=scale;lastEnabled=enabled;lastSf=hfMode;
   tonic.value=String(scale.root);mode.value=scale.mode;
   tonic.disabled=mode.disabled=!enabled;
   strip.replaceChildren();
   if(!enabled){
     strip.textContent=hfMode?'Restore Bass Start tuning':'Enable Static/Follow for notes';
     return;
   }
   for(const name of scale.strip){
     const n=make('span','');n.textContent=name;strip.append(n);
   }
   const options=document.createDocumentFragment();
   for(const n of scale.notes)options.append(new Option(scale.name(n),n));
   for(const list of pickers)list.replaceChildren(options.cloneNode(true));
 }
 const items=all('.hb-step-grid > .hb-row .hb-dial');
 items.forEach((dial,i)=>{
   const key='helm.step_seq_'+String(i).padStart(2,'0');
   const source=make('div','hfstepentry');
   const b=make('button','hfmode'); b.type='button';
   b.setAttribute('aria-label','Step '+(i+1)+' follows the bass');
   b.onclick=()=>{
     const bit=1<<i;
     hfMask=((hfMask&~bit)|(~hfBits()&bit))>>>0;
     hfMode=true;hfPolicy='steps';update();
   };
   const list=make('select','hfstepnote');
   list.setAttribute('aria-label','Step '+(i+1)+' static note');
   list.onchange=()=>change(key,hfScale.toValue(Number(list.value)));
   studyHint(list,'Step '+(i+1)+' · Static','Choose a note in the selected scale. Use the S button to switch to the bass input.');
   source.append(b,list);dial.append(source);stepButtons.push(b);pickers.push(list);
 });
 function update(){
   sendChanges(hfScale.apply());markChanges();
 }
 ps.onclick=()=>{
   if(!hfMode && !sfCompatible()){
     if(!confirm('Load the Static/Follow starter sound? This replaces the current controls. Save any changes you want to keep first.'))return;
     loadPreset('live');followPicker();
   }else hfMode=!hfMode;
   update();
 };
 for(const b of ctl.querySelectorAll('[data-mask]'))b.onclick=()=>{
   if(!hfMode&&!sfCompatible()){ps.click();if(!hfMode)return;}
   hfMode=true;hfPolicy=b.dataset.mask;update();
 };
 function sfCompatible(){
  return hfScale.compatible();
 }
 const positions=all('.hfwtpos');
 function render(){
  renderScale();
  if(wide)renderInput();
  for(const dial of positions)dial.classList.toggle('hfwtidle',params['helm.wave'+dial.dataset.wt]<11);
  const cmp=sfCompatible(),enabled=!!hfMode;
  root.classList.toggle('hfusing',enabled);
  ps.setAttribute('aria-pressed',String(enabled));
  ctl.querySelector('.hflabel').innerHTML=enabled&&!cmp?'<span>Custom pitch offset</span>':'<b>S</b> Static <b>F</b> Follow';
  for(const b of ctl.querySelectorAll('[data-mask]'))b.setAttribute('aria-pressed',String(enabled&&hfPolicy===b.dataset.mask));
  stepButtons.forEach((b,i)=>{
   const follow=enabled&&!!((hfBits()>>>i)&1);
   const value=params['helm.step_seq_'+String(i).padStart(2,'0')];
   const pitch=hfScale.toMidi(value),list=pickers[i];
   const showList=enabled&&cmp&&!follow;
   list.hidden=!showList;
   if(showList)list.value=String(pitch);
   const pot=items[i].querySelector('.hb-pot');
   pot.setAttribute('aria-valuetext',enabled&&cmp?hfScale.active.name(pitch):value.toFixed(2));
   b.hidden=!enabled;
   b.closest('.hb-dial').classList.toggle('hff',follow);
   b.setAttribute('aria-pressed',String(follow));
   b.innerHTML=follow?'<b>F</b><span>IN</span>':cmp?'<b>S</b>':'<b>S</b><span>SET</span>';
   const detail=follow?'Follow · capture bass on the step edge. Click to use the stored value.':'Static · use the dial value. Click to follow the bass.';
   studyHint(b,'Step '+(i+1),detail);
  });
  const here=root.dataset.view;
  if(wide&&here==='presets')hfLibrary.refresh();
  for(const id of menu)btn(id).setAttribute('aria-pressed',String(here===id));
  if(wide&&here==='steps')q('.hb-guide span').textContent=enabled?'Choose a note beside S. F follows your bass, even outside the scale.':'Set the step clock here. Turn on Static/Follow to choose the pitch source for each step.';
 }
 function setMode(now,first=false){
   const before=root.dataset.view;
   wide=!!now;
   root.classList.toggle('hfwide',wide);
   document.body.classList.toggle('hfnew',wide);
   if(wide)build();else restore();
   $('hfNew').setAttribute('aria-pressed',String(wide));
   $('hfOld').setAttribute('aria-pressed',String(!wide));
   const target=first?'steps':(wide?map[before]:null)||before;
   btn(target).click();
   resize();render();requestAnimationFrame(()=>{resize();refreshPanels();render();graphs.sync();});
 }
 $('hfNew').onclick=()=>{if(!wide)setMode(true)};
 $('hfOld').onclick=()=>{if(wide)setMode(false)};
 $('hfWire').onclick=()=>{drawCables=!drawCables;$('hfWire').setAttribute('aria-pressed',String(drawCables));rack.classList.toggle('hfnowire',!drawCables)};
 root.addEventListener('click',e=>{if(e.target.closest('[data-tab]'))render()});
 for(const key in map)btn(key).addEventListener('click',e=>{
   if(wide){e.stopImmediatePropagation();btn(map[key]).click();}
 },true);
 let natural=false;
 const zoom=make('button','hfzoom','100%');
 zoom.id='hfZoom';zoom.type='button';
 zoom.title='Compare both panels at the same scale. Click for actual pixels or fit the chain.';
 studyHint(zoom,'Panel scale',zoom.title);zoom.removeAttribute('title');
 one('footer').insertBefore(zoom,one('footer').firstChild);
 zoom.onclick=()=>{natural=!natural;resize();};
 const ids=[
  ['jt','in','audio','Bass input',0,301],
  ['jt','out','audio','Bass out',396,49],
  ['jt','midi_out','midi','MIDI out',396,149],
  ['jt','pitch_cv','cv','Pitch CV',396,250],
  ['jt','envelope_cv','cv','Envelope CV',396,351],
  ['jt','trigger_cv','cv','Trigger CV',396,452],
  ['jt','synth_fade','cv','Synth Fade CV',396,553],
  ['helm','audio_in','audio','Bass in',0,49],
  ['helm','midi','midi','MIDI in',0,149],
  ['helm','pitch','cv','Pitch CV',0,250],
  ['helm','env','cv','Envelope CV',0,351],
  ['helm','trig','cv','Trigger CV',0,452],
  ['helm','synth_fade','cv','Synth Fade CV',0,553],
  ['helm','left','audio','Left output',1,235],
  ['helm','right','audio','Right output',1,320]
 ];
 const short={audio_in:'IN',midi:'MIDI',pitch:'PIT',env:'ENV',trig:'TRG',synth_fade:'FAD',left:'L',right:'R'};
 const hints=ids.map(([id,sym,kind,label])=>{
    const port=$(id).querySelector('[mod-port-symbol="'+sym+'"][mod-role$="-port"]:not([mod-role*="control"])');
    if(!port)throw Error('Missing socket '+id+'/'+sym);
    const socket=make('span','hfsocket hf'+kind,'<i></i>');
    const title=(id==='jt'?'JT':'HELM')+' · '+label;
    if(id==='helm'){
       socket.dataset.name=short[sym];
       socket.classList.add(['left','right'].includes(sym)?'hfoutput':'hfinput');
    }
    socket.dataset.caption=label;socket.dataset.port=id+'/'+sym;
    socket.setAttribute('aria-label',title);rack.append(socket);
    socket.setAttribute('role','img');
    studyHint(socket,title,kind.toUpperCase()+' '+(port.getAttribute('mod-role').startsWith('input')?'input':'output')+' · '+sym);
    return socket;
 });
 function resize(){
  const W=wide?950:744,H=wide?680:562;
  const h=680,x0=39,dx=396+98,fw=x0*2+dx+950;
  const available=innerHeight-stage.getBoundingClientRect().top-window.scrollY-45;
  const fit=Math.min(1,stage.clientWidth/fw,innerWidth<960?1:Math.max(.7,available/h));
  const scale=natural?1:fit, scroll=fw*scale>stage.clientWidth+1;
  stage.classList.toggle('hfscroll',scroll);
  zoom.textContent=natural?'Actual size · Fit':'Fit '+Math.round(100*scale)+'% · 1:1';
  const x1=x0+dx, jtop=(h-602)/2, htop=(h-H)/2;
  rack.style.cssText='width:'+fw+'px;height:'+h+'px;transform:scale('+scale+')';
  stage.style.height=(Math.ceil(h*scale)+(scroll?15:0))+'px';
  $('jt').style.cssText='left:'+x0+'px;top:'+jtop+'px;width:396px;height:602px';
  $('helm').style.cssText='left:'+x1+'px;top:'+htop+'px;width:'+W+'px;height:'+H+'px';
  const ns='http://www.w3.org/2000/svg',svg=$('hfPatches');
  svg.setAttribute('viewBox','0 0 '+fw+' '+h);
  const points=ids.map(([unit,symbol,kind,name,x,y],i)=>{
    const a=unit==='jt'?x+x0:x1+x*W;
    const b=unit==='jt'?y+jtop:htop+H*y/602;
    const el=hints[i];el.style.left=a+'px';el.style.top=b+'px';
    return [a,b]
  });
  const path=(a,b,c,offset=0)=>{
    let m=(b[0]-a[0])*.48;
    const d='M'+a.join(' ')+' C'+[a[0]+m,a[1]+offset,b[0]-m,b[1]+offset,...b].join(' ');
    return '<path d="'+d+'" stroke="#080d12" stroke-width="8"/><path d="'+d+'" stroke="'+c+'" stroke-width="4"/><path d="'+d+'" stroke="#fff" opacity=".21" stroke-width="1"/>';
  };
  let links=path([0,points[0][1]],points[0],'#bb79f9');
  for(let i=1;i<=6;i++)links+=path(points[i],points[i+6],['','#bb79f9','#6fb4ff','#f4ac59','#fa9658','#f4ac59','#fa9658'][i],8);
  for(let i=13;i<=14;i++)links+=path(points[i],[fw,points[i][1]],'#bb79f9');
  svg.innerHTML=links;
 }
 const resizeObserver=new ResizeObserver(resize);resizeObserver.observe(stage);resizeObserver.observe($('deck'));resizeObserver.observe($('top'));
 window.addEventListener('resize',resize);
 const mobile=matchMedia('(max-width:719px)');
 mobile.addEventListener('change',()=>{natural=mobile.matches;resize();if(natural)stage.scrollLeft=510;});
 if(mobile.matches)natural=true;
 hfLibrary.init();
 setMode(true,true);if(natural)stage.scrollLeft=510;
 return {render,resize};
})();
