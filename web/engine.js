// SPDX-License-Identifier: GPL-3.0-or-later
// No filesystem, microphone, network or audio devices are exposed to the reactor.
function makeEngine(module) {
  const meterSize=278, frameSize=meterSize+2; // BassDisplay::values plus LFO 3 phase and level
  let core, views, raw, display;
  const wasi = {
    environ_get: () => 0,
    environ_sizes_get(a,b) { const i = new Int32Array(core.memory.buffer); i[a>>2]=i[b>>2]=0; return 0; },
    fd_prestat_get:()=>8, fd_prestat_dir_name:()=>8, fd_close:()=>8, fd_seek:()=>8,
    fd_write(fd,p,n,written) {
      const i = new Int32Array(core.memory.buffer);
      let bytes=0;
      for(let j=0;j<n;j++) bytes+=i[(p>>2)+j*2+1];
      i[written>>2]=bytes; return 0;
    },
    proc_exit(code) { throw new Error('DSP '+code); }
  };
  core = new WebAssembly.Instance(module,{wasi_snapshot_preview1:wasi}).exports;
  core._initialize();
  function map(){
    raw=core.memory.buffer;
    views=Array.from({length:13},(_,ch)=>new Float32Array(raw,core.buffer(ch),ch===6||ch>7?1:256));
  }
  function update(params){
    // No FFT, file parsing, or bank allocation in the render loop.
    for(const [id,v] of Object.entries(params)){
      if(id==='wt1'||id==='wt2'){
        const count=6*8*257;
        if(!(v instanceof Int16Array)||v.length!==count)throw Error('Invalid oscillator data.');
        const address=core.userTable(id==='wt1'?0:1);
        new Int16Array(core.memory.buffer,address,count).set(v);
        continue;
      }
      if (id==='1001') core.ryConfig(+(v>=0),v>>>0);
      else core.setValue(Number(id),v);
    }
  }
  function start(params,monitor=false){
    if (!core.start()) throw new Error('Audio engine initialization failed.');
    update(params);core.activate();map();
    display=null;
    if(monitor)setMonitor(true);
  }
  function setMonitor(enabled) {
    const address=core.display(+enabled);
    display=enabled ? new Float32Array(raw,address,meterSize) : null;
  }
  function run(src,offset,n,trackOnly=false){
    if (raw!==core.memory.buffer) map();
    if(src)views[0].set(src.subarray(offset,offset+n));
    else views[0].fill(0);
    if(trackOnly)core.track(n);else core.process(n);
    if (raw!==core.memory.buffer) map();
    return views;
  }
  function observe(target,offset){
    const address=core.display(1);
    if(!display||display.buffer!==raw)display=new Float32Array(raw,address,meterSize);
    target.set(display,offset);
    target[offset+meterSize]=core.lfo3Phase();
    target[offset+meterSize+1]=core.lfo3Value();
  }
  return {start,update,run,observe,setMonitor,frameSize,ryIndex:()=>core.ryIndex(),lfo3Value:()=>core.lfo3Value(),lfo3Phase:()=>core.lfo3Phase()};
}
if (typeof module!=='undefined') module.exports=makeEngine;
