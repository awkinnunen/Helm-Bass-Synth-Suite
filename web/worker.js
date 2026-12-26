// SPDX-License-Identifier: GPL-3.0-or-later
// Runs the linked JT and Helm engines on the same mono frames. Render in advance
// outside the UI thread, never schedule MIDI or CV through JavaScript timers.
const rate=48000, batch=1536;
let engine, clip, id, pos, a, b, loop, params, fresh, trigHigh, release=false;
// Keep the synth running during playback so bypass can be changed mid-note.
// The offline JT-only render skips synthesis entirely.
const rampSamples=rate*.006;
let helmOn=true, mixPosition=rampSamples;
function processChunk(n, monitor, raw) {
  const peakAt=pos, left=new Float32Array(n), right=new Float32Array(n);
  const display=monitor && mDisplay ? new Float32Array(engine.frameSize*Math.ceil(n/256)) : null;
  const meters=monitor?[]:null, lockEdges=monitor?[]:null;
  let note=0, pulse=false, peak=0, env=0, morph=-1, locked=false;
  for(let i=0;i<n;i+=256) {
    const size=Math.min(n-i,256);
    if(release)engine.update({12:1});
    const v=engine.run(clip,pos+i,size,!monitor&&!helmOn);
    if(display)engine.observe(display,engine.frameSize*(i/256));
    if(release){engine.update({12:0});release=false;}
    for(let k=0;k<size;k++){
      const index=i+k, cursor=pos+index;
      // Only soften clip boundaries, not bass attacks inside the selection.
      const u=Math.min(1,(cursor-a)/144,(b-1-cursor)/144,(fresh+index)/144);
      const g=u*u*(3-2*u);
      if(helmOn&&mixPosition<rampSamples)mixPosition++;
      else if(!helmOn&&mixPosition>0)mixPosition--;
      const z=mixPosition/rampSamples, mix=z*z*(3-2*z);
      const jt=v[7][k];
      const l=(mix===0?jt:v[1][k]*mix+jt*(1-mix))*g;
      const r=(mix===0?jt:v[2][k]*mix+jt*(1-mix))*g;
      if(!Number.isFinite(l+r))throw Error('Invalid audio sample. Choose another preset.');
      left[index]=l;right[index]=r;
      if(!monitor)continue;
      // Pitch Lock in JT Live uses the same strict threshold. Store only
      // transitions within this packet, including a held lock at index 0.
      const valid=v[3][k]>.1;
      if(valid!==locked){lockEdges.push(index);locked=valid}
      raw[index]=clip[cursor]*g;
      peak=Math.max(peak,Math.abs(l),Math.abs(r));
      if(v[4][k]>1&&!trigHigh)pulse=true;
      trigHigh=v[4][k]>1;
      env=Math.max(env,v[5][k]*.1);
    }
    note=v[3][size-1]*12;
    morph=v[6][0];
    if(monitor)meters.push([v[8][0],v[9][0],v[10][0],v[12][0],morph]);
  }
  pos+=n;fresh+=n;
  return {left,right,raw,display,at:peakAt,note,pulse,peak,env,morph,meters,lockEdges};
}
let mDisplay=false;
function begin(m){
  id=m.id;pos=m.pos;a=m.a;b=m.b;loop=m.loop;params=m.params;
  if(!clip||a<0||b>clip.length||a>=b||pos<a||pos>=b)throw Error('Select the playback region again.');
  fresh=0;trigHigh=false;release=false;
  helmOn=m.helmEnabled!==false;mixPosition=helmOn?rampSamples:0;
  mDisplay=m.type==='start' && !!m.graphs;
  engine.start(params,mDisplay);
}
function pull(){
  if(pos>=b) { if(!loop)return;pos=a; }
  const n=Math.min(batch,b-pos), start=performance.now();
  const part=processChunk(n,true,new Float32Array(n));
  const usage=(performance.now()-start)*rate/(10*n);
  postMessage({type:'part',id,...part,usage,last:!loop&&pos===b},[part.left.buffer,part.right.buffer,part.raw.buffer,...(part.display?[part.display.buffer]:[])]);
}
function render(){
  const frames=b-a, count=frames*6;
  const buf=new ArrayBuffer(count+44), v=new DataView(buf);
  const str=(i,s)=>{for(const c of s)v.setUint8(i++,c.charCodeAt(0))};
  const u32=(i,x)=>v.setUint32(i,x,true),u16=(i,x)=>v.setUint16(i,x,true);
  str(0,'RIFF');u32(4,count+36);str(8,'WAVEfmt ');u32(16,16);u16(20,1);u16(22,2);
  u32(24,rate);u32(28,rate*6);u16(32,6);u16(34,24);str(36,'data');u32(40,count);
  let j=44, prev=-1,over=false;
  function sample(x){
    if(Math.abs(x)>1)over=true;
    const value=Math.round(Math.max(-1,Math.min(1,x))*8388607);
    v.setUint8(j++,value);v.setUint8(j++,value>>8);v.setUint8(j++,value>>16);
  }
  while(pos<b){
    const n=Math.min(8192,b-pos);
    const {left,right}=processChunk(n,false,null);
    for(let k=0;k<n;k++){sample(left[k]);sample(right[k]);}
    const p=Math.floor((pos-a)*100/frames);
    if(p!==prev)postMessage({type:'progress',id,p});
    prev=p;
  }
  postMessage({type:'wav',id,buf,over},[buf]);
}
onmessage=({data:m})=>{
  try {
    switch(m.type) {
      case 'init':engine=makeEngine(new WebAssembly.Module(m.bytes));postMessage({type:'ready'}); break;
      case 'clip':clip=m.clip;break;
      case 'start':begin(m);break;
      case 'scan':begin(m);scan();break;
      case 'render':begin(m);render();break;
      case 'pull':if(m.id===id)pull();break;
      case 'loop':if(m.id===id)loop=m.loop;break;
      case 'helm':if(m.id===id)helmOn=m.enabled;break;
      case 'graphs':
        if(m.id===id && mDisplay!==m.enabled){mDisplay=m.enabled;engine.setMonitor(mDisplay)}
        break;
      case 'controls':if(m.id===id)engine.update(m.values);break;
      case 'release':if(m.id===id)release=true;break;
    }
  } catch(e) {postMessage({type:'failure',id,error:String(e.message||e)});}
};

// Independent JT pass. Preserve trigger times at sample resolution, and group
// rounded CV readings for display. This has no feedback path to the synth.
function scan(){
  const hits=[],spans=[];
  let note=0,since=0,high=false;
  for(let p=0;p<b;p+=256){
    const len=Math.min(b-p,256);
    const v=engine.run(clip,p,len,true);
    for(let i=0;i<len;i++){
      const on=v[4][i]>1;
      if(on&&!high)hits.push(p+i);
      high=on;
    }
    const now=Math.round(v[3][len-1]*12);
    if(now!==note){
      if(note>0)spans.push([since,p,note]);
      note=now;since=p;
    }
  }
  if(note>0)spans.push([since,b,note]);
  postMessage({type:'scan',hits,spans});
}
