// SPDX-License-Identifier: GPL-3.0-or-later
// MOD sends a decoded atom:Vector with each read-only patch:Set.
// The browser never has to poll the host or write to a pedalboard.
function attachMeter(root,state){
 const strip=root.querySelector('.hb-strip');
 strip.insertAdjacentHTML('beforeend',
   '<div class="hbm-panel" role="group" aria-label="Helm output">'+
   '<div class="hbm-head"><button type="button" class="hbm-toggle" title="Show live synth cycles, filter response and modulation. Switch off for a still view.">Live graphs</button>'+
   '<span class="hbm-peak" title="Highest level across both output channels in dBFS">−∞ dB</span></div>'+
   '<canvas class="hbm-scope" width="510" height="120" role="img" aria-label="Helm left output waveform" title="Last 40 ms of the left output, scaled to show quiet notes"></canvas>'+
   '<div class="stereo" title="Output levels for the left and right channels"><span aria-hidden="true">L<br>R</span>'+
   '<span class="hbm-meter" role="img" aria-label="Stereo output levels"><i></i><i></i></span></div></div>');
 const button=strip.querySelector('.hbm-toggle'), canvas=strip.querySelector('.hbm-scope');
 const readout=strip.querySelector('.hbm-peak'),bars=strip.querySelectorAll('.hbm-meter i');
 const graphs=createGraphs(root,button,{canvas});
 const frame=new Float32Array(278),samples=new Float32Array(80);
 let expiry,held=0,until=0;
 function levels(l,r){
   const peak=Math.max(l,r),now=performance.now();
   if(!peak||peak>=held||now>until){
     held=peak;until=now+350;
     readout.textContent=peak?(20*Math.log10(peak)).toFixed(1)+' dB':'−∞ dB';
     readout.classList.toggle('hot',peak>=1);
   }
   [l,r].forEach((x,i)=>bars[i].style.width=Math.max(0,Math.min(100,100+40*Math.log10(x)))+'%');
 }
 function reset(){
   levels(0,0);graphs.scope(null);graphs.paint(null,0);
 }
 reset();
 state.drawGraph=graphs.draw;
 state.receive=function(data){
   if(!data||data.length!==137||!data.every(Number.isFinite))return;
   clearTimeout(expiry);
   if(!data[22]&&!data[23]){reset();return}
   expiry=setTimeout(reset,450); // Bypass or host disconnect without a final packet.
   levels(data[22]/10000,data[23]/10000);
   if(!graphs.active())return;
   for(let i=0;i<20;i++)frame[i]=data[i]/10000;
   frame[276]=data[20]/10000;frame[277]=data[21]/10000;
   for(let i=0;i<336;i++){
     const y=(((data[25+Math.floor(i/3)]>>>(8*(i%3)))&255)-128)/127;
     if(i<256)frame[20+i]=2*y;
     else samples[i-256]=y;
   }
   graphs.paint({display:frame,env:data[24]/10000,peak:Math.max(data[22],data[23])/10000},0);
   graphs.scope(samples);
 };
}
