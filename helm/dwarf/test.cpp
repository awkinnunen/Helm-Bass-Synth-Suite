// SPDX-License-Identifier: GPL-3.0-or-later
#include "ports.hpp"
#include <lv2/core/lv2.h>
#include <lv2/urid/urid.h>
#include <lv2/atom/atom.h>
#include <dlfcn.h>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <algorithm>
#include <vector>
using namespace hb;
static void check(bool ok,const char* why) {
    if (!ok) { std::fprintf(stderr,"FAIL %s\n",why); std::exit(1); }
}
static LV2_URID mapURI(void*,const char*) { return 42; }
int main(int argc,char** argv) {
    std::setbuf(stdout,nullptr);
    if (argc<2) return 2;
    void* so=dlopen(argv[1],RTLD_NOW|RTLD_LOCAL);
    if (!so) { std::fprintf(stderr,"%s\n",dlerror());return 2; }
    auto get=reinterpret_cast<LV2_Descriptor_Function>(dlsym(so,"lv2_descriptor"));
    check(get && get(0) && !get(1),"descriptor");
    auto d=get(0);
    LV2_URID_Map mapper{nullptr,mapURI};
    LV2_Feature feature{LV2_URID__map,&mapper};
    const LV2_Feature* features[]={&feature,nullptr};
    auto h=d->instantiate(d,48000,"./",features);
    check(h,"instantiate");
    constexpr unsigned N=512;
    float p[hb::count][N]{};
    for (unsigned i=1;i<hb::count;i++) {
        if (i>=mode) p[i][0]=ranges[i-mode].def;
        d->connect_port(h,i,p[i]);
    }
    struct Packet { LV2_Atom_Sequence seq; LV2_Atom_Event event; uint8_t bytes[8]; } msg{};
    msg.seq.atom.size=sizeof(msg.seq.body);
    d->connect_port(h,midi,&msg.seq);
    auto send=[&](uint8_t status,uint8_t a,uint8_t b,int t=0) {
        msg.seq.atom.size=sizeof(msg)-sizeof(LV2_Atom);
        msg.event.time.frames=t; msg.event.body={3,42};
        msg.bytes[0]=status; msg.bytes[1]=a; msg.bytes[2]=b;
    };
    auto fill=[&](Port id,float val){ std::fill_n(p[id],N,val); };
    auto process=[&](unsigned n) {
        d->run(h,n);
        msg.seq.atom.size=sizeof(msg.seq.body);
        for (auto k:{left,right}) for(unsigned i=0;i<n;++i)
            check(std::isfinite(p[k][i]) && std::abs(p[k][i])<=1,"finite audio");
    };
    auto measure=[&](const char* name,double hz) {
        double power=0;
        int first=-1,last=-1,edges=0;
        float prev=0;
        for(int block=0;block<220;++block) {
            process(128);
            if(block<70) continue;
            for(int i=0;i<128;++i) {
                float v=p[left][i];
                power+=v*v;
                if(prev<0 && v>=0) {
                    last=block*128+i;
                    if(first<0) first=last;
                    ++edges;
                }
                prev=v;
            }
        }
        double freq=edges>1 ? 48000.*(edges-1)/(last-first) : 0;
        double rms=std::sqrt(power/19200.);
        std::printf("%s %.3f Hz rms %.6f\n",name,freq,rms);
        if(hz) check(rms>.001 && std::abs(freq-hz)<.012*hz,name);
        else check(rms<.0001,name);
        return rms;
    };
    fill(mode,0);fill(env_amp,0);
    d->activate(h);
    process(0); process(1); process(257);
    measure("idle",0);
    fill(wave1,0);fill(osc2,0);fill(sub,0);fill(cut,110);fill(sweep,0);
    fill(release,10);
    send(0x90,45,125,75);process(128);
    for(int i=0;i<75;i++) check(std::abs(p[left][i])<.00001,"note early");
    measure("MIDI A2",110);
    send(0xe0,127,127);
    measure("MIDI bend",123.47);
    send(0x80,45,0);
    measure("note off",0);
    // A bend must survive idle blocks and stay on its MIDI channel.
    send(0xe1,0,64);process(128);
    send(0x90,45,125);process(128);
    measure("MIDI bend after silence",123.47);
    send(0x80,45,0);
    measure("MIDI release",0);
    send(0x91,45,125);process(128);
    measure("MIDI channel 2",110);
    send(0x81,45,0);
    measure("MIDI channel 2 off",0);
    fill(mode,1);fill(pitch,23.f/12);fill(trig,10);fill(env,10);fill(env_amp,1);
    measure("CV low B",30.868);
    fill(pitch,33.f/12);
    double a=measure("CV A1",55);
    fill(pitch,45.f/12);
    measure("CV octave",110);
    fill(pitch,33.5f/12);
    measure("CV half semitone",56.612);
    fill(pitch,33.f/12);fill(env,5);
    double b=measure("CV envelope",55);
    check(std::abs(b/a-.5)<.02,"envelope ratio");
    fill(trig,0);measure("gate closed",0);
    fill(mode,2);fill(length,800);fill(env_amp,0);
    p[trig][45]=10;
    process(128);fill(trig,0);
    measure("one sample trigger",55);
    for(int j=0;j<120;++j) process(128);
    measure("trigger expires",0);
    fill(mode,0);send(0x90,57,110);
    measure("return to MIDI",220);
    send(0xb0,123,0);
    measure("all notes off",0);
    for(int i=0;i<500;i++) {
        if (i%2) send(0x80,40,0); else send(0x90,40,127);
        process(1+(i*37)%N);
    }
    d->deactivate(h);
    d->cleanup(h);
    dlclose(so);
    std::puts("PASS");
}