// SPDX-License-Identifier: GPL-3.0-or-later
// No filesystem, microphone, network or audio devices are exposed to the reactor.
function makeEngine(module) {
  const frameSize=278; // BassDisplay::values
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
  function update(params){for(const [id,v] of Object.entries(params))core.setValue(Number(id),v);}
  function start(params,monitor=false){
    if (!core.start()) throw new Error('Audio engine initialization failed.');
    update(params);core.activate();map();
    display=null;
    if(monitor)setMonitor(true);
  }
  function setMonitor(enabled) {
    const address=core.display(+enabled);
    display=enabled ? new Float32Array(raw,address,frameSize) : null;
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
    if(!display||display.buffer!==raw)display=new Float32Array(raw,address,frameSize);
    target.set(display,offset);
  }
  return {start,update,run,observe,setMonitor,frameSize};
}
if (typeof module!=='undefined') module.exports=makeEngine;
