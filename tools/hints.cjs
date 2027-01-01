// SPDX-License-Identifier: GPL-3.0-or-later
// Keep MOD's native titles in sync with the web player's contextual help.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {jtHints,helmHints,tabHints,graphHints,interfaceHints}=require('../web/hints.js');
const escape=s=>s.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const extra={
 'j9-in':'Connect the bass signal here. The tracker follows one note at a time.',
 'hb-guide':'Shows a playing tip for the selected tab.',
 'hb-brand':'Play Helm from MIDI, CV or a JT Bass MIDI CV tracker.',
 'hb-power':'Bypass Helm on the pedalboard. Switch it back on to hear the synth.',
 'j9-foot':jtHints.enabled,
 'hb-fullscreen':'Enlarge the synth panel. Press Esc to return to the pedalboard.'
};
for(const [file,ports,count] of [['jt/JTBassMIDICVFast.lv2/modgui/icon.html',jtHints,26],['helm/ui/generated/icon.html',helmHints,233]]){
 const jt=ports===jtHints;
 const p=path.join(__dirname,'..',file),old=fs.readFileSync(p,'utf8');
 const seen=new Set(),tabs=new Set(),plots=new Set();
 const updated=old.replace(/<[a-z][^>]*>/gi,tag=>{
   const attr=k=>tag.match(new RegExp(' '+k+'="([^"]*)"'))?.[1];
   const port=attr('mod-port-symbol'),tab=attr('data-tab'),plot=attr('data-plot'),role=attr('mod-role');
   let body;
   if(role==='input-control-port'||role==='input-control-value'){
     body=ports[port];assert(body,port);seen.add(port);
   }else if(tab){
     body=tabHints[(jt?'jt.':'')+tab];assert(body,tab);tabs.add(tab);
   }else if(plot){
     body=graphHints[plot];assert(body,plot);plots.add(plot);
   }else if(role==='presets')body=interfaceHints['#presets'][1];
   else if(attr('data-step'))body=interfaceHints[attr('data-step')==='1'?'#next':'#prev'][1];
   else if(attr('data-folder'))body='Open this folder without changing the sound, then select a preset to hear it.';
   else for(const c of (attr('class')||'').split(' ')){
     body=extra[c]||interfaceHints['.'+c]?.[1];
     if(body)break;
   }
   if(attr('data-source') && plot && body)body+=' Drag this graph to a highlighted destination, or select the graph and then the destination.';
   if(!body)return tag;
   const title=' title="'+escape(body)+'"';
   return tag.includes(' title="')?tag.replace(/ title="[^"]*"/,title):tag.replace(/>$/,title+'>');
 });
 assert.equal(seen.size,count);assert.equal(tabs.size,jt?3:11);assert.equal(plots.size,jt?0:21);
 if(process.argv.includes('--check'))assert(old===updated,'Run node tools/hints.cjs to refresh '+file);
 else fs.writeFileSync(p,updated);
 console.log(file,seen.size,'controls,',tabs.size,'tabs,',plots.size,'plots');
}
