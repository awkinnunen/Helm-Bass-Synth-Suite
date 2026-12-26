// SPDX-License-Identifier: GPL-3.0-or-later
// A small static LV2 host. JT and Helm share planar audio/CV buffers and an atom sequence.
#include "ports.hpp"
#include <lv2/core/lv2.h>
#include <lv2/urid/urid.h>
#include <lv2/atom/atom.h>
#include <cstring>
#include <cstdlib>
#include <cmath>

extern "C" const LV2_Descriptor* jt_descriptor(uint32_t);
extern "C" const LV2_Descriptor* helm_descriptor(uint32_t);

extern "C" float web_jt_thru[256];

namespace {
constexpr int N = 256;
static_assert(hb::count == 192, "Review Helm port table");
const LV2_Descriptor *jt, *helm;
LV2_Handle j, h;
float jp[33][N], hp[hb::count][N];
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
API(start) int start(){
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
    for (int i=0;i<33;i++) jt->connect_port(j,i,jp[i]);
    for (int i=1;i<hb::view;i++) helm->connect_port(h,i,hp[i]);
    jt->connect_port(j,2,memory);
    helm->connect_port(h,hb::midi,memory);
    helm->connect_port(h,hb::audio_in,jp[1]);
    helm->connect_port(h,hb::pitch,jp[14]);
    helm->connect_port(h,hb::env,jp[15]);
    helm->connect_port(h,hb::trig,jp[16]);
    helm->connect_port(h,hb::synth_fade,jp[32]);
    return 1;
}
extern "C" float* helm_display(LV2_Handle, bool);
API(display) float* display(int enable) { return helm_display(h,enable!=0); }
API(activate) void activate(){
    jt->activate(j);
    helm->activate(h);
}
API(setValue) void setValue(int index,float v){
    if (!std::isfinite(v)) return;
    if (index>2 && index<32) jp[index][0]=v;
    else if (index>=32+hb::mode && index<32+hb::view) hp[index-32][0]=v;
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
    jt->run(j,n);
}
API(process) void process(unsigned n){
    if (n==0 || n>N) return;
    track(n);
    helm->run(h,n);
}
