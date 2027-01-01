// SPDX-License-Identifier: GPL-3.0-or-later
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const codec=vm.runInThisContext('function bytes(s){return Uint8Array.from(atob(s),x=>x.charCodeAt(0))}\n'+fs.readFileSync(require('node:path').join(__dirname,'wt-codec.js'),'utf8')+';hfCycles');
function testWave(n,frames,bits=16,channels=1,float=false,partial=1){
 const bytes=bits/8,stride=bytes*channels,samples=n*frames,w=Buffer.alloc(44+samples*stride);
 w.write('RIFF');w.writeUInt32LE(w.length-8,4);w.write('WAVEfmt ',8);w.writeUInt32LE(16,16);
 w.writeUInt16LE(float?3:1,20);w.writeUInt16LE(channels,22);w.writeUInt32LE(44100,24);w.writeUInt32LE(stride*44100,28);w.writeUInt16LE(stride,32);w.writeUInt16LE(bits,34);
 w.write('data',36);w.writeUInt32LE(samples*stride,40);
 for(let j=0;j<samples;j++)for(let c=0;c<channels;c++){
   const k=44+j*stride+c*bytes,t=2*Math.PI*j/n,x=.09+.64*Math.cos(t*partial)+(.18*Math.floor(j/n)/frames)*Math.sin(4*t);
   if(float)bits===32?w.writeFloatLE(x,k):w.writeDoubleLE(x,k);
   else if(bits===8)w.writeUInt8(Math.round(128+x*128),k);
   else w.writeIntLE(Math.round(x*(2**(bits-1))),k,bytes);
 }
 return w.buffer;
}
const configs=[[8,false],[16,false],[24,false],[32,false],[32,true],[64,true]];
for(const [bits,float] of configs)for(const ch of [1,2]){
 const wave=codec.readWave(testWave(2048,12,bits,ch,float));
 assert.equal(codec.guess(wave,'test.wav'),2048);
 const w=codec.pack(wave,2048),tab=codec.prepare(codec.sanitize({name:'Test',...w}));
 assert.equal(w.frames,12);assert.equal(tab.out.length,12336);
 assert.equal(tab.preview.length,8);
 for(let i=0;i<48;i++){
   const x=tab.out.subarray(i*257,i*257+257);
   assert.equal(x[256],x[0]);assert(Math.max(...x)<=31458);
   assert(Math.abs(x.subarray(0,256).reduce((a,b)=>a+b)/256)<1,'DC');
   assert(Math.abs(x[0])<64&&x[64]>10000);
 }
}
for(const n of [256,600,1024,2048]){
 const wav=codec.readWave(testWave(n,1)),a=codec.prepare(codec.pack(wav,n));
 assert.equal(codec.guess(wav,'Cycle.wav'),n);
 assert.deepEqual(a.preview[0],a.preview[7]);
}
const bright=codec.prepare(codec.pack(codec.readWave(testWave(2048,1,16,1,false,20)),2048));
assert(Math.max(...bright.out.slice(0,257))>10000);
assert(Math.max(...bright.out.slice(257*16))<16);
assert.throws(()=>codec.pack(codec.readWave(testWave(2048,1,16,1,false,80)),2048));
const raw=testWave(256,2);new Uint8Array(raw).fill(0,44);
assert.throws(()=>codec.pack(codec.readWave(raw),256));
assert.throws(()=>codec.pack(codec.readWave(testWave(600,1)),256));
assert.throws(()=>codec.readWave(testWave(600,1).slice(0,512)));
const bad=testWave(1024,1,32,1,true);
new DataView(bad).setFloat32(44,NaN,true);
assert.throws(()=>codec.pack(codec.readWave(bad),1024));
assert.throws(()=>codec.sanitize({name:'Bad',n:256,frames:2,pcm:'Bogus'}));
console.log('PASS 12 mono/stereo PCM and float combinations, 4 single cycles, level bounds, frequency bands, wrap, invalid WAV and silent files');
