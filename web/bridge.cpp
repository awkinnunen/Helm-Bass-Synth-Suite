// SPDX-License-Identifier: GPL-3.0-or-later
// A small static LV2 host. JT and Helm share planar audio/CV buffers and an atom sequence.
#include "ports.hpp"
#include <lv2/core/lv2.h>
#include <lv2/urid/urid.h>
#include <lv2/atom/atom.h>
#include <cstring>
#include <cstdlib>
#include <cmath>
#include <algorithm>
#include "wave.h"
#include "wt_tables.h"

extern "C" const LV2_Descriptor* jt_descriptor(uint32_t);
extern "C" const LV2_Descriptor* helm_descriptor(uint32_t);

extern "C" float web_jt_thru[256];

namespace {
constexpr int N = 256;
static_assert(hb::view == 191 && hb::count == 246, "Review Helm port table");
const LV2_Descriptor *jt, *helm;
LV2_Handle j, h;
constexpr int jtPorts=40, jtHost=38;
static_assert(32+hb::mode > jtHost, "Web control IDs overlap");
float jp[jtPorts][N], hp[hb::count][N];
alignas(8) unsigned char memory[4096];
const char* ids[128];
uint32_t countIds;
LV2_URID mapUri(void*,const char* uri) {
    for (unsigned i=0;i<countIds;i++) if (!std::strcmp(uri,ids[i])) return i+1;
    if (countIds==128) return 0;
    ids[countIds]=uri;
    return ++countIds;
}
LV2_URID_Map mapper{nullptr,mapUri};
LV2_Feature feature{LV2_URID__map,&mapper};
const LV2_Feature* features[]={&feature,nullptr};
}
#define API(n) extern "C" __attribute__((export_name(#n)))
// LFO 3 lives in the audio reactor. It shares Helm's wave functions but keeps
// its own random state so an unused oscillator cannot alter noise or LFO 1/2.
namespace {
struct Lfo3 {
    uint32_t state=0x9e3779b9u;
    int wave=11, sync=4, division=8, reset=1;
    double phase=0, stepPhase=0;
    float hz=2, depth=1, old=0, target=0, out=0;
    bool started=false, stepEdge=false;
    float draw(){
        state^=state<<13;state^=state>>17;state^=state<<5;
        return float(state>>8)*(1.f/8388608.f)-1.f;
    }
    void set(int id,float v){
        switch(id){
            case 1002:wave=int(std::round(std::clamp(v,0.f,12.f)));break;
            case 1003:depth=std::clamp(v,-1.f,1.f);break;
            case 1004:sync=int(std::round(std::clamp(v,0.f,4.f)));break;
            case 1005:division=int(std::round(std::clamp(v,0.f,11.f)));break;
            case 1006:hz=std::clamp(v,1.f/128.f,64.f);break;
            case 1007:reset=int(std::round(std::clamp(v,0.f,2.f)));break;
        }
    }
    float advance(unsigned frames,double rate,float bpm,int noteOffset){
        bool jump=false;
        if(sync==4){
            // Exact phase and edge of Helm's step generator, also for one step.
            phase=stepPhase;
            jump=stepEdge;
        }else{
            if(reset==1&&noteOffset>=0){
                phase=0;jump=true;
                frames-=std::min(frames,unsigned(noteOffset));
            }
            const double modifier=sync==2?2./3.:sync==3?1.5:1.;
            const double frequency=sync==0?double(hz):double(bpm)/60.*(1u<<division)/128.*modifier;
            phase+=frames*frequency/rate;
            if(phase>=1.){phase-=std::floor(phase);jump=true;}
        }
        stepEdge=false;
        if(!started){old=draw();target=draw();started=true;}
        else if(jump){old=target;target=draw();}
        if(wave<11)out=float(mopo::Wave::wave(static_cast<mopo::Wave::Type>(wave),phase));
        else if(wave==11)out=target;
        else out=old+(target-old)*float(.5-.5*std::cos(mopo::PI*phase));
        return out*=depth;
    }
};
Lfo3 lfo3;
}
extern "C" float webLfo3Block(unsigned frames,double rate,float bpm,int noteOffset){
    return lfo3.advance(frames,rate,bpm,noteOffset);
}
extern "C" void webLfo3Step(double phase,bool edge){
    lfo3.stepPhase=phase;lfo3.stepEdge|=edge;
}
API(lfo3Value) float lfo3Value(){return lfo3.out;}
API(lfo3Phase) float lfo3Phase(){return float(lfo3.phase);}

// Browser step tracking. Each WASM instance owns one JT/Helm pair.
// Hold the bass pitch sampled on the step edge so that the player can
// prepare the next note through the rest of the beat.
namespace {
bool splitOn=false, sampleNext=false;
unsigned followBits=0;
int bassNote=31, playingStep=-1;
float latched=0.f;
}
API(ryConfig) void ryConfig(int on, unsigned bits){
    if (splitOn!=bool(on) || bits!=followBits) sampleNext=true;
    splitOn=(on!=0); followBits=bits;
}
API(ryIndex) int ryIndex(){ return splitOn?playingStep:-1; }
extern "C" float ryPitch(float input, float transposed, float shift){
    if(!splitOn)return transposed;
    bassNote=int(std::round(input));
    // Keep the oscillator reference fixed to G1 irrespective of the fret.
    return 31.f+std::round(shift);
}
extern "C" float ryStep(int index, float stored, int edge){
    if(!splitOn || index<0 || index>=32)return stored;
    if(edge || playingStep!=index || sampleNext){
        // This bank uses MIDI 66 at step zero displacement and +/-24 semitones.
        const float delta=float(bassNote+24-66)/24.f;
        latched=delta < -1.f?-1.f:delta > 1.f?1.f:delta;
        playingStep=index; sampleNext=false;
    }
    return (followBits & (1u<<index)) ? latched : stored;
}
API(start) int start(){
    lfo3=Lfo3{};
    splitOn=false; sampleNext=true; followBits=0; bassNote=31; playingStep=-1; latched=0.f;
    if (j) jt->cleanup(j);
    if (h) helm->cleanup(h);
    countIds=0;
    std::memset(jp,0,sizeof jp);
    std::memset(hp,0,sizeof hp);
    jt=jt_descriptor(0);
    helm=helm_descriptor(0);
    j=jt->instantiate(jt,48000,"./",features);
    h=helm->instantiate(helm,48000,"./",features);
    if (!j || !h) return 0;
    for (int i=0;i<jtPorts;i++) jt->connect_port(j,i,jp[i]);
    for (int i=1;i<hb::view;i++) helm->connect_port(h,i,hp[i]);
    for (int i=hb::formant_on;i<hb::count;i++) helm->connect_port(h,i,hp[i]);
    jt->connect_port(j,2,memory);
    helm->connect_port(h,hb::midi,memory);
    helm->connect_port(h,hb::audio_in,jp[1]);
    helm->connect_port(h,hb::pitch,jp[14]);
    helm->connect_port(h,hb::env,jp[15]);
    helm->connect_port(h,hb::trig,jp[16]);
    helm->connect_port(h,hb::synth_fade,jp[32]);
    return 1;
}
extern "C" void helmTable(LV2_Handle, int, float);
extern "C" float* helm_display(LV2_Handle, bool);
API(display) float* display(int enable) { return helm_display(h,enable!=0); }
API(userTable) int16_t* userTable(unsigned osc) {
    if (osc>=2) return nullptr;
    ++mopo::wt::generation[osc];
    return &mopo::wt::user[osc][0][0][0];
}
API(activate) void activate(){
    jt->activate(j);
    helm->activate(h);
}
API(setValue) void setValue(int index,float v){
    if (!std::isfinite(v)) return;
    if (index>=1002 && index<=1007){lfo3.set(index,v);return;}
    if (index==1008 || index==1009){helmTable(h,index-1008+2,v);return;}
    if (index==32+hb::wave1 || index==32+hb::wave2) {
        const int osc=index-32-hb::wave1;
        const int bank=v>=15 ? 4+osc : int(std::round(std::clamp(v,0.f,14.f)))-11;
        helmTable(h,osc,float(std::max(-1,bank)));
        // A bank index must never enter Helm's fixed waveform arrays.
        if (bank>=0) v=0;
    }
    if ((index>2 && index<32) || (index>=33 && index<jtHost)) jp[index][0]=v;
    else if (index>=32+hb::mode && (index<32+hb::view || (index>=32+hb::formant_on && index<32+hb::count))) hp[index-32][0]=v;
}
API(buffer) float* buffer(int channel){
    switch(channel){
    case 0:return jp[0]; case 1:return hp[hb::left]; case 2:return hp[hb::right];
    case 3:return jp[14]; case 4:return jp[16]; case 5:return jp[15];
    case 6:return hp[hb::morph_monitor]; case 7:return web_jt_thru;
    case 8:return jp[11]; case 9:return jp[23]; case 10:return jp[26];
    case 11:return jp[27]; case 12:return hp[hb::clock_monitor];
    default:return nullptr;
    }
}
API(track) void track(unsigned n){
    if (n==0 || n>N) return;
    auto* seq=reinterpret_cast<LV2_Atom_Sequence*>(memory);
    seq->atom.size=sizeof(memory)-sizeof(LV2_Atom);
    // The tracker also runs alone for the overview. Share Rhythm's
    // selected clock even when the synth is bypassed.
    const float host=hp[hb::host_bpm][0];
    jp[jtHost][0]=hp[hb::clock_source][0]>=.5f && host>=20 && host<=300
        ? host : hp[hb::beats_per_minute][0];
    jt->run(j,n);
}
API(process) void process(unsigned n){
    if (n==0 || n>N) return;
    track(n);
    helm->run(h,n);
}
