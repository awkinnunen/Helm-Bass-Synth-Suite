// SPDX-License-Identifier: GPL-3.0-or-later
// WAV cycles are indexed in samples. No sample rate conversion on import.
// Store eight mono cycles. Derive octave bands only for the selected banks.
const hfCycles=(()=>{
 const size=256, width=257, limits=[48,24,12,6,3,1], tau=2*Math.PI;
 const sin=Float64Array.from({length:size},(_,i)=>Math.sin(i*tau/size));
 const fail=msg=>{throw Error(msg)};
 function readWave(buffer){
   const b=new DataView(buffer);
   const tag=i=>String.fromCharCode(...new Uint8Array(buffer,i,4));
   const u16=i=>b.getUint16(i,true), u32=i=>b.getUint32(i,true);
   const invalid='Choose an uncompressed PCM or float WAV file.';
   if(b.byteLength<44||tag(0)!=='RIFF'||tag(8)!=='WAVE')fail(invalid);
   const end=u32(4)+8;
   if(end>b.byteLength)fail('The WAV file is incomplete.');
   let fmt=0,channels=0,stride=0,bits=0,start=0,len=0,hint=0;
   for(let p=12;p+8<=end;){
     const key=tag(p),n=u32(p+4),a=p+8;
     if(a+n>end)fail('Truncated WAV data.');
     if(key==='fmt '&&n>=16){
       fmt=u16(a);channels=u16(a+2);stride=u16(a+12);bits=u16(a+14);
       if(fmt===65534&&n>=40)fmt=u16(a+24);
     }else if(key==='data'&&!start){start=a;len=n;}
     else if(key==='clm '){
       const meta=String.fromCharCode(...new Uint8Array(buffer,a,Math.min(96,n)));
       hint=Number(meta.match(/<!>\s*(\d{2,5})/)?.[1]||0);
     }
     p=a+n+(n&1);
   }
   if((channels!==1&&channels!==2)||!start||!len||stride!==channels*bits/8||
      (fmt===1?![8,16,24,32].includes(bits):fmt!==3||![32,64].includes(bits))||len%stride)fail(invalid);
   const count=len/stride;
   if(count<32)fail('A cycle needs at least 32 samples.');
   const sample=fmt===3 ? (bits===32 ? i=>b.getFloat32(i,true) : i=>b.getFloat64(i,true)) :
     bits===8 ? i=>(b.getUint8(i)-128)/128 :
     bits===16 ? i=>b.getInt16(i,true)/32768 :
     bits===24 ? i=>((u16(i)|(b.getInt8(i+2)<<16))/8388608) : i=>b.getInt32(i,true)/2147483648;
   function cycle(frame,n){
     const x=new Float64Array(n);
     for(let i=0,p=start+frame*n*stride;i<n;i++,p+=stride){
       const v=channels===2?(sample(p)+sample(p+bits/8))*.5:sample(p);
       if(!Number.isFinite(v)||Math.abs(v)>1024)fail('Invalid audio values in the WAV file.');
       x[i]=v;
     }
     return x;
   }
   return {count,channels,hint,cycle};
 }
 function guess(wav,name){
   if(wav.hint>=32&&wav.hint<=8192&&wav.count%wav.hint===0)return wav.hint;
   if(wav.count===16384||wav.count===2048&&/^WT-(SineSaw|Vowel|Bend|Reso)\.wav$/i.test(name))return 256;
   if(wav.count<=2048)return wav.count;
   return [2048,1024,512,256,128,64].find(n=>wav.count%n===0)||(wav.count<=8192?wav.count:0);
 }
 // Measure only the 48 harmonics that the bass tables can reproduce.
 function analyse(x,align){
   const n=x.length,kmax=Math.min(48,(n-1)>>1),pairs=new Float64Array(98);
   let energy=0;
   for(let k=1;k<=kmax;k++){
     const a=tau*k/n,cs=Math.cos(a),sn=Math.sin(a);
     let c=1,s=0,re=0,im=0;
     for(let i=0;i<n;i++){
       re+=x[i]*c;im+=x[i]*s;
       const next=c*cs-s*sn;s=c*sn+s*cs;c=next;
     }
     re*=2/n;im*=2/n;
     energy+=re*re+im*im;pairs[2*k]=re;pairs[2*k+1]=im;
   }
   if(align){
     // Reject an empty band instead of normalizing a quantization residual.
     const mean=x.reduce((s,v)=>s+v,0)/n;
     const power=x.reduce((s,v)=>s+(v-mean)**2,0)/n;
     if(energy<1e-14||energy<2e-5*power)return pairs.fill(0);
   }
   // Match the fundamental phase of neighbouring frames before blending.
   if(align && pairs[2]**2+pairs[3]**2>energy*1e-5){
     const offset=Math.atan2(pairs[2],pairs[3]);
     for(let k=1;k<=kmax;k++){
       const c=Math.cos(k*offset),s=Math.sin(k*offset),a=pairs[2*k],b=pairs[2*k+1];
       pairs[2*k]=a*c-b*s;pairs[2*k+1]=a*s+b*c;
     }
   }
   return pairs;
 }
 function synth(pairs,low,high,x){
   for(let k=low;k<=high;k++){
     const a=pairs[k*2],b=pairs[k*2+1];
     for(let j=0;j<size;j++)x[j]+=a*sin[(j*k+64)&255]+b*sin[j*k&255];
   }
   return x;
 }
 function gain(x){
   let peak=0,sum=0;
   for(const v of x){peak=Math.max(peak,Math.abs(v));sum+=v*v;}
   return peak<1e-7 ? 0 : Math.min(.96/peak,.44/Math.sqrt(sum/size));
 }
 function pack(wav,n){
   if(!Number.isInteger(n)||n<32||n>8192||wav.count%n)fail('Choose a cycle length that divides the WAV evenly.');
   const frames=wav.count/n;
   if(frames>4096)fail('Choose a shorter table with up to 4096 cycles.');
   const cache=new Map();
   const get=k=>{
     if(!cache.has(k)){
       const x=synth(analyse(wav.cycle(k,n),true),1,48,new Float64Array(size));
       const g=gain(x);
       for(let j=0;j<size;j++)x[j]*=g;
       cache.set(k,x);
     }
     return cache.get(k);
   };
   const pcm=new Int16Array(size*8);
   for(let i=0;i<8;i++){
     const p=i*(frames-1)/7,k=Math.floor(p),t=p-k;
     const a=get(k),b=t?get(k+1):a;
     for(let j=0;j<size;j++)pcm[i*size+j]=Math.round((a[j]+(b[j]-a[j])*t)*32768);
   }
   if(!pcm.some(v=>v))fail('No usable harmonics. Try another cycle length or WAV.');
   return {frames,n,pcm:btoa(String.fromCharCode(...new Uint8Array(pcm.buffer)))};
 }
 function sanitize(w){
   if(!w||typeof w.name!=='string'||!w.name.trim()||w.name.length>64||
      !Number.isInteger(w.n)||w.n<32||w.n>8192||!Number.isInteger(w.frames)||w.frames<1||w.frames>4096||
      typeof w.pcm!=='string'||w.pcm.length!==5464)fail('Invalid wavetable.');
   const raw=bytes(w.pcm);
   if(raw.length!==4096||!raw.some(v=>v))fail('Invalid wavetable cycles.');
   return {name:w.name.trim(),n:w.n,frames:w.frames,pcm:w.pcm};
 }
 function prepare(entry){
   const input=new Int16Array(bytes(entry.pcm).buffer),out=new Int16Array(limits.length*8*width);
   const preview=[];
   for(let i=0;i<8;i++){
     const wave=Float64Array.from(input.subarray(i*size,(i+1)*size),v=>v/32768);
     const z=analyse(wave,false),values=new Float64Array(size);
     let first=1;
     for(let tier=limits.length-1;tier>=0;tier--){
       synth(z,first,limits[tier],values);first=limits[tier]+1;
       // A higher tier can lose all the actual signal. Keep the gain from
       // the original frame and only attenuate peaks that would clip.
       const offset=(tier*8+i)*width,scale=Math.min(1,gain(values))*32768;
       for(let j=0;j<size;j++)out[offset+j]=Math.round(values[j]*scale);
       out[offset+size]=out[offset];
     }
     preview.push(Array.from({length:128},(_,j)=>out[i*width+j*2]/256));
   }
   return {out,preview};
 }
 return {readWave,guess,pack,sanitize,prepare};
})();
