// SPDX-License-Identifier: GPL-3.0-or-later
#include "ports.hpp"
#include <lv2/core/lv2.h>
#include <lv2/urid/urid.h>
#include <lv2/atom/atom.h>
#include <algorithm>
#include <cstdio>
#include <cmath>
#include <dlfcn.h>
#include <iostream>
#include <string>

using namespace hb;
int main(int argc, char **argv) {
    const bool sustain = argc==3 && std::string(argv[2])=="--sustain";
    const bool original=argc==3 && (std::string(argv[2])=="--original" || std::string(argv[2])=="--original-midi");
    if (argc!=2 && !sustain && !original) return 1;
    void* so = dlopen(argv[1], RTLD_NOW|RTLD_LOCAL);
    if (!so) { std::cerr << dlerror(); return 1; }
    auto get = reinterpret_cast<LV2_Descriptor_Function>(dlsym(so,"lv2_descriptor"));
    if (!get || std::string(get(0)->URI) != uri) return 1;
    auto d = get(0);
    LV2_URID_Map mapper{nullptr, [](void*, const char*) -> LV2_URID {return 42;}};
    LV2_Feature feature{LV2_URID__map, &mapper};
    const LV2_Feature* features[] = {&feature,nullptr};
    constexpr int n=128;
    float p[hb::count][n]{};
    struct Packet { LV2_Atom_Sequence seq; LV2_Atom_Event event; uint8_t bytes[8]; } msg{};
    msg.event.body={3,42};
    int total=0;
    std::string name;
    while (std::cin >> name) {
        // Isolate releases and effect tails from the preceding patch.
        auto h = d->instantiate(d,48000,"./",features);
        if (!h) return 2;
        for (int id=1; id<hb::count; ++id) {
            if (id!=view) d->connect_port(h,id,p[id]);
            if (id>=formant_on) {
                p[id][0]=ranges[id-mode].def;
                if (original && !(std::cin >> p[id][0])) return 3;
            }
            if (id>=mode && id<view && id!=synth_fade && id!=morph_monitor && (id<clock_source || id>=delay_sync)
                         && !(std::cin >> p[id][0])) return 3;
        }
        d->connect_port(h,midi,&msg.seq);
        if (original && std::string(argv[2])=="--original-midi") p[mode][0]=0;
        d->activate(h);
        float peak=0;
        double energy=0;
        int clipping=0;
        const int length = sustain ? 192000 : (original ? 96000 : 48000);
        const int gate = sustain ? 168960 : (original ? 75264 : 33024);
        if (sustain) {
            p[clock_source][0]=1;
            p[host_bpm][0]=97.5f;
        }
        for (int key : {23,28,43,55}) {
            float notePeak=0;
            double noteEnergy=0;
            for (int pos=0; pos<length; pos+=n) {
                bool on=pos<gate;
                msg.seq.atom.size=sizeof(msg.seq.body);
                if (pos==0 || pos==gate) {
                    msg.seq.atom.size=sizeof(msg)-sizeof(LV2_Atom);
                    msg.bytes[0]=on?0x90:0x80;
                    msg.bytes[1]=key;
                    msg.bytes[2]=116;
                }
                for (int i=0; i<n; ++i) {
                    int t=pos+i;
                    p[trig][i]=(p[mode][0]==1?on:t<96)?10:0;
                    p[env][i]=on?(sustain?10:7):0;
                    p[pitch][i]=(p[mode][0]==3 && (!on || t<1200))?0:key/12.f;
                    if (sustain && p[mode][0]==3)
                        p[synth_fade][i]=on && t>=1200 ? 10 : 0;
                    // Keep the DI silent so an audible result requires the synth.
                    p[audio_in][i]=0;
                }
                d->run(h,n);
                for (int ch : {left,right}) for (float sample : p[ch]) {
                    if (!std::isfinite(sample)) return 4;
                    if (std::abs(sample)>.999f) ++clipping;
                    notePeak=std::max(notePeak,std::abs(sample));
                    energy+=sample*sample;
                    noteEnergy+=sample*sample;
                }
            }
            if (!original && (notePeak < .0001f || noteEnergy < .000001)) { std::cerr<<name<<" silent at "<<key<<"\n";return 5; }
            peak=std::max(peak,notePeak);
        }
        if (original && peak < (p[filter_lock][0]==2 ? .01f : 1.e-6f)) { std::cerr<<name<<" silent\n";return 6; }
        printf("%s peak=%.4f rms=%.4f clips=%d\n",name.c_str(),peak,
               std::sqrt(energy/(length*8)),clipping);
        d->deactivate(h);
        d->cleanup(h);
        ++total;
    }
    dlclose(so);
    printf("PASS %d\n",total);
    return total==(original ? 274 : 48)?0:6;
}
