// SPDX-License-Identifier: GPL-3.0-or-later
// LV2 host. Read the expected values independently from the packaged TTL.
#include "ports.hpp"
#include "control-input-port-change-request.h"
#include <lv2/atom/atom.h>
#include <lv2/midi/midi.h>
#include <lv2/urid/urid.h>
#include <dlfcn.h>
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <iostream>
#include <string>
using namespace hb;
namespace {
void check(bool ok, const char* message) {
    if (!ok) { std::fprintf(stderr, "FAIL %s\n",message);std::exit(1); }
}
constexpr unsigned N=256;
constexpr unsigned midiId=7;
const LV2_Descriptor* d;
float bank[48][hb::count]{};
bool isSound(unsigned i) {
    return i>=formant_on || (i>mode && i<morph_monitor && i!=synth_fade && (i<clock_source || i>=delay_sync));
}
struct Host {
    LV2_Handle h;
    float p[hb::count][N]{};
    struct Event { LV2_Atom_Event header; uint8_t bytes[8]; };
    struct Input { LV2_Atom_Sequence seq; Event events[5]; } in{};
    unsigned n=0, notifications=0;
    LV2_URID_Map map{nullptr,[](void*,const char* uri)->LV2_URID {
        return std::strcmp(uri,LV2_MIDI__MidiEvent)==0 ? midiId : 1;
    }};
    static LV2_ControlInputPort_Change_Status changed(void* handle,uint32_t i,float value) {
        auto& self=*static_cast<Host*>(handle);
        check(isSound(i) && std::isfinite(value),"only sound controls can be requested");
        check(++self.notifications<=8,"bounded parameter feedback");
        self.p[i][0]=value;
        return LV2_CONTROL_INPUT_PORT_CHANGE_SUCCESS;
    }
    LV2_ControlInputPort_Change_Request callback{this,changed};
    Host(unsigned input,bool feedback=true,double rate=48000) {
        LV2_Feature a{LV2_URID__map,&map}, b{LV2_CONTROL_INPUT_PORT_CHANGE_REQUEST_URI,&callback};
        const LV2_Feature* f[]={&a,feedback?&b:nullptr,nullptr};
        h=d->instantiate(d,rate,".",f);
        check(h,"instantiate");
        d->connect_port(h,midi,&in);
        for(unsigned i=1;i<hb::count;++i) {
            if(i==view) continue;
            if(i>=mode && i!=synth_fade) p[i][0]=ranges[i-mode].def;
            d->connect_port(h,i,p[i]);
        }
        p[mode][0]=input;
        p[clock_source][0]=1;
        p[host_bpm][0]=111;
        d->activate(h);
    }
    ~Host() {d->deactivate(h);d->cleanup(h);}
    void add(unsigned t,unsigned status,unsigned number,unsigned size=2,unsigned vel=113) {
        check(n<5,"test packet capacity");
        auto& e=in.events[n++];
        e.header.time.frames=t;
        e.header.body={size,midiId};
        e.bytes[0]=status;e.bytes[1]=number;e.bytes[2]=vel;
    }
    void process(unsigned frames=N) {
        in.seq.atom.size=sizeof(in.seq.body)+n*sizeof(Event);
        notifications=0;
        d->run(h,frames);
        n=0;
        for(auto ch:{left,right})for(unsigned j=0;j<frames;++j)
            check(std::isfinite(p[ch][j]) && std::abs(p[ch][j])<=1.00001,"finite bounded output");
    }
    void verify(unsigned pc,unsigned input) {
        check(p[mode][0]==input && p[host_bpm][0]==111 && p[clock_source][0]==1,"input and clock");
        check(p[pc_monitor][0]==pc,"last PC");
        for(unsigned i=mode;i<hb::count;++i) if(isSound(i) && p[i][0]!=bank[pc][i]) {
            std::fprintf(stderr,"PC %u port %u got %.9g expected %.9g\n",pc,i,p[i][0],bank[pc][i]);
            check(false,"factory bank match");
        }
    }
};
void playBank(unsigned input) {
    Host host(input);
    for (unsigned pc=0;pc<48;++pc) {
        auto& p=host.p;
        // Recall a PC program with the formant and all route slots in use.
        for(unsigned i=formant_on;i<hb::count;++i) p[i][0]=ranges[i-mode].hi;
        host.add(0,0xc0+(pc%16),pc);
        if(input==0)host.add(0,0x90,40,3);
        double energy=0;
        for(unsigned block=0;block<66;++block) {
            if(block==46 && !input)host.add(0,0x80,40,3);
            const bool on=block<46;
            std::fill_n(p[trig],N,block==0?10.f:0.f);
            std::fill_n(p[pitch],N,on?40.f/12:0.f);
            std::fill_n(p[env],N,on?8.f:0.f);
            host.process();
            if(block>1 && on)for(float x:p[left]) energy+=x*x;
        }
        host.verify(pc,input);
        check(energy>1.e-6,"sound output");
    }
    std::printf("PASS 48 programs on input %u, audio and 230 controls per sound\n",input);
}
void routing() {
    for(unsigned input=0;input<=3;++input) {
        Host h(input);
        h.p[pc_channel][0]=16;
        h.add(0,0xc0,10);h.add(1,0xcf,48);h.add(2,0xcf,127);
        h.add(3,0xcf,1,1);h.add(4,0xcf,2,3);
        h.process(64);
        check(h.p[pc_monitor][0]==-1 && h.notifications==0,"ignore wrong channel, range and size");
        h.p[pc_channel][0]=17;
        h.add(0,0xcf,9);h.process(1);
        check(h.p[pc_monitor][0]==-1,"Off");
        h.p[pc_channel][0]=16;
        h.add(0,0xcf,0);h.add(15,0xcf,8);h.add(126,0xcf,33);h.process(127);
        h.add(0,0xcf,9);h.process();
        for(unsigned k=0;k<24;++k)h.process();
        h.verify(9,input);
        check(h.p[pc_channel][0]==16,"retain channel");
        h.p[cut][0]=43.5f;
        h.process();
        check(h.p[cut][0]==43.5f,"manual change");
        h.add(0,0xcf,9);h.process();
        h.verify(9,input);
    }
    std::puts("PASS four inputs, Omni, channel, Off, repeated, rapid and malformed messages");
}
void fallback() {
    // Neither instance has a port-change extension. Compare a real PC with
    // the same factory controls set by the host. A note follows at frame 31.
    std::array<float,24*N> reference{};
    for(int pc=0;pc<2;++pc){
        std::srand(5);
        Host h(0,false);
        if(pc)h.add(31,0xc5,8);
        else {
            // Host automation at frame 31 splits the reference block there.
            h.process(31);
            for(unsigned i=mode;i<hb::count;++i)if(isSound(i))h.p[i][0]=bank[8][i];
        }
        h.add(pc?31:0,0x95,45,3);
        float initial=h.p[cut][0];
        for(unsigned block=0;block<24;++block) {
            unsigned skip=(!pc && !block)?31:0;
            h.process(N-skip);
            for(unsigned k=0;k<N-skip;++k) {
                if(!pc)reference[N*block+k+skip]=h.p[left][k];
                else check(std::abs(reference[N*block+k]-h.p[left][k])<1.e-6f,"PC vs panel audio");
            }
        }
        check(h.p[cut][0]==initial,"never write host inputs");
    }
    std::puts("PASS host without feedback, MIDI note and PC at frame 31");
}
}
int main(int argc,char** argv) {
    if(argc!=2)return 2;
    auto so=dlopen(argv[1],RTLD_NOW|RTLD_LOCAL);
    check(so,"dlopen");
    auto get=reinterpret_cast<LV2_Descriptor_Function>(dlsym(so,"lv2_descriptor"));
    check(get && get(0) && !std::strcmp(get(0)->URI,uri),"descriptor");
    d=get(0);
    for(auto& row:bank) {
        std::string label;
        check(bool(std::cin>>label),"missing factory sound");
        for(unsigned i=formant_on;i<hb::count;++i)row[i]=ranges[i-mode].def;
        for(unsigned i=mode;i<formant_on;++i)if(i==mode || isSound(i))
            check(bool(std::cin>>row[i]),"bad factory settings");
    }
    routing();
    playBank(3);
    playBank(0);
    fallback();
    dlclose(so);
}
