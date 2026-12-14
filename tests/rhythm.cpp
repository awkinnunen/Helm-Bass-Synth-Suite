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
    fill(mode,0);fill(env_amp,0);fill(wave1,0);fill(osc2,0);fill(sub,0);
    fill(cut,110);fill(sweep,0);fill(release,4);fill(filter_on,0);
    d->activate(h);
    auto render=[&](int size) {
        std::vector<float> out;
        while(size>0) {
            int n=std::min(size,127);
            process(n);
            out.insert(out.end(),p[left],p[left]+n);
            size-=n;
        }
        return out;
    };
    auto energy=[](const std::vector<float>& audio,int start,int stop) {
        double e=0;
        for(int i=start;i<stop;++i) e+=audio[i]*audio[i];
        return std::sqrt(e/(stop-start));
    };
    auto tone=[&](const std::vector<float>& audio,int start,int stop,double goal) {
        int first=-1,last=-1,edges=0;
        for(int i=start+1;i<stop;++i) if(audio[i-1]<0 && audio[i]>=0) {
            if(first<0) first=i;
            ++edges;
            last=i;
        }
        double hz=edges>1 ? 48000.*(edges-1)/(last-first) : 0;
        std::printf("window %d got %.2f expected %.2f Hz\n",start,hz,goal);
        check(energy(audio,start,stop)>.0005 && std::abs(hz-goal)<.035*goal,"arp / modulation pitch");
    };
    // Two held notes, first press at the exact block that enables the arp.
    fill(arp_on,1);fill(arp_tempo,8);fill(arp_gate,.8);fill(arp_octaves,2);
    send(0x90,45,120);process(1);send(0x90,52,120);
    auto chord=render(48000);
    tone(chord,1700,8000,110);
    tone(chord,13700,20000,164.81);
    tone(chord,25700,32000,220);
    tone(chord,37700,44000,329.63);
    send(0xb0,64,127);process(10);
    send(0x80,45,0);process(1);send(0x80,52,0);
    auto held=render(16000);
    check(energy(held,1800,7200)>.001,"arp sustain");
    send(0xb0,64,0);
    auto tail=render(18000);
    check(energy(tail,14000,18000)<.0001,"arp pedal release");
    // Transfer a held MIDI key both ways without asking for another note-on.
    send(0x90,45,120);
    tone(render(6500),1800,6000,110);
    fill(arp_on,0);
    tone(render(8000),2200,7600,110);
    fill(arp_on,1);
    tone(render(20000),14000,19500,220);
    send(0x80,45,0);
    auto off=render(15000);
    check(energy(off,10000,15000)<.0001,"held transfer release");
    // Monophonic JT with external crossfade, 120 BPM sixteenths.
    fill(mode,3);fill(arp_tempo,9);fill(arp_pattern,2);
    fill(pitch,45.f/12);fill(env,10);fill(synth_fade,10);fill(blend,1);
    fill(filter_lock,1);p[trig][0]=10;
    process(1);fill(trig,0);
    auto jt=render(18000);
    tone(jt,1550,4450,110);tone(jt,7500,10450,220);tone(jt,13550,16450,110);
    fill(arp_on,0);fill(mod_sustain,1);fill(num_steps,2);fill(step_seq_00,1);fill(step_seq_01,-1);
    fill(step_sequencer_tempo,8);fill(mx_pitch_steps,12);
    auto steps=render(23500);
    tone(steps,3000,10600,220);tone(steps,15000,22600,55);
    fill(mx_pitch_steps,0);fill(mx_pitch_mod,12);
    tone(render(12000),4000,11400,220);
    fill(mx_pitch_mod,0);
    for(auto port:{mx_pitch_lfo1,mx_pitch_lfo2,mx_pitch_poly}) {
        fill(port,12);
        auto lfo=render(50000);
        int slow=0,fast=0,last=-1;
        for(int i=501;i<50000;++i) if(lfo[i-1]<0 && lfo[i]>=0) {
            if(last>0) { slow+=i-last>620; fast+=i-last<325; }
            last=i;
        }
        std::printf("LFO port %d slow %d fast %d\n",port,slow,fast);
        check(slow && fast,"bipolar LFO");
        fill(port,0);
    }
    // Capture a non-periodic fraction of the held note then repeat it.
    fill(stutter_on,1);fill(stutter_softness,.12);fill(stutter_tempo,3);
    fill(stutter_resample_tempo,7);
    auto loop=render(23000);
    double diff=0;
    for(int i=1500;i<4600;++i) diff+=std::abs(loop[6000+i]-loop[12000+i]);
    std::printf("stutter delta %.7f\n",diff/3100);
    check(energy(loop,7500,10600)>.001 && diff/3100<.0005,"stutter repeat");
    fill(stutter_on,0);
    tone(render(9000),2000,8400,110);
    fill(filter_on,1);
    fill(distortion_on,1);fill(distortion_drive,15);
    for (int i=0;i<1300;++i) {
        fill(arp_on,(i/70)%2);fill(arp_pattern,(i/37)%5);
        fill(stutter_on,(i/140)%2);fill(stutter_tempo,(i/20)%6);
        fill(stutter_sync,(i/19)%4);fill(stutter_frequency,1+i%128);
        fill(stutter_resample_tempo,i%12);fill(filter_style,(i/51)%3);
        fill(filter_shelf,(i/40)%3);fill(filter_blend,(i%100)*.02f);
        fill(distortion_type,(i/30)%4);fill(distortion_mix,(i%80)/80.f);
        fill(mx_cut_lfo1,30);fill(mx_res_poly,-.2);fill(mx_cross_mod,.3);
        process(1+(i*37)%N);
    }
    d->deactivate(h);
    d->cleanup(h);
    dlclose(so);
    std::puts("PASS Rhythm, JT, MIDI, matrix and live switching");
}
