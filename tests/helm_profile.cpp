// SPDX-License-Identifier: GPL-3.0-or-later
// Standalone LV2 comparison host. No JACK client or device output.
// Usage: profile library.so frames blocks [warmup] < rows.txt
// Each row is a preset label followed by the control values from the bundle.
#include "ports.hpp"
#include <lv2/core/lv2.h>
#include <lv2/urid/urid.h>
#include <lv2/atom/atom.h>
#include <dlfcn.h>
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>
#include <time.h>
#include <unistd.h>
using namespace hb;
static long long cpuTime() {
    timespec ts{};
    clock_gettime(CLOCK_THREAD_CPUTIME_ID,&ts);
    return ts.tv_sec*1000000000LL+ts.tv_nsec;
}
static LV2_URID ids(void*, const char*) { return 42; }
int main(int argc,char** argv) {
    if (argc<4) return 2;
    const int frames=std::atoi(argv[2]), n=std::atoi(argv[3]), warm=argc>4?std::atoi(argv[4]):96;
    if (frames<1 || frames>512 || n<1 || warm<0) return 2;
    auto* so=dlopen(argv[1],RTLD_NOW|RTLD_LOCAL);
    if (!so) { std::cerr<<dlerror();return 3; }
    auto get=reinterpret_cast<LV2_Descriptor_Function>(dlsym(so,"lv2_descriptor"));
    if (!get || !get(0) || std::strcmp(get(0)->URI,uri)) return 4;
    auto* d=get(0);
    LV2_URID_Map mapper{nullptr,ids};
    LV2_Feature feature{LV2_URID__map,&mapper};
    const LV2_Feature* features[]={&feature,nullptr};
    const bool trace=std::getenv("HELM_TRACE"), dump=std::getenv("HELM_DUMP");
    float data[hb::count][512]{};
    struct Packet { LV2_Atom_Sequence seq; LV2_Atom_Event event; uint8_t bytes[8]; } msg{};
    msg.event.body={3,42};
    std::string line,label;
    LV2_Handle h=nullptr;
    while (std::getline(std::cin,line)) {
        std::istringstream row(line);
        if (!(row>>label)) continue;
        std::srand(987);
        if(!h)h=d->instantiate(d,48000,"./",features);
        if(!h)return 5;
        for(int i=1;i<hb::count;i++){
            if (i>=mode) data[i][0]=ranges[i-mode].def;
            if (i>=mode && i<view && i!=synth_fade && i!=morph_monitor && (i<clock_source || i>=delay_sync)) {
                if(!(row>>data[i][0]))return 6;
            }
            if(i>=formant_on && !row.fail()) row>>data[i][0];
            if (i!=view) d->connect_port(h,i,data[i]);
        }
        d->connect_port(h,midi,&msg.seq);
        d->activate(h);
        std::vector<double> cost(n);
        double total=0, energy=0;
        const double pct=1.e-7*48000/frames;
        for(int b=-warm;b<n;++b) {
            const int tick=b+warm;
            const int pos=tick*frames % 12032;
            const bool play=label!="idle" && (pos<10112);
            const bool attack=play && pos<frames;
            const bool off=!play && pos>=10112 && pos<10112+frames;
            msg.seq.atom.size=sizeof(msg.seq.body);
            if (attack||off) {
                msg.seq.atom.size=sizeof(msg)-sizeof(LV2_Atom);
                msg.bytes[0]=attack?0x90:0x80;msg.bytes[1]=40;msg.bytes[2]=104;
            }
            std::fill_n(data[pitch],frames,play?40.f/12:0);
            std::fill_n(data[env],frames,play?7.f:0);
            std::fill_n(data[trig],frames,attack?10.f:0);
            std::fill_n(data[synth_fade],frames,play?10.f:0);
            for (int i=0;i<frames;++i) data[audio_in][i]=play?.1f*std::sin((tick*frames+i)*.01078):0.f;
            if (trace && b>=0 && ::write(2,"HELMBEGIN\n",10)!=10) return 8;
            const auto t=cpuTime();
            d->run(h,frames);
            const auto used=cpuTime()-t;
            if (trace && b>=0 && ::write(2,"HELMEND\n",8)!=8) return 8;
            if (b<0) continue;
            total+=(cost[b]=used*pct);
            for (int c:{left,right}) {
                for (int j=0;j<frames;++j) energy+=data[c][j]*data[c][j];
                if (dump) std::fwrite(data[c],sizeof(float),frames,stdout);
            }
        }
        if (!std::isfinite(energy)) return 7;
        std::sort(cost.begin(),cost.end());
        if (!dump) std::printf("%s %.6f %.6f %.6f %.6g\n",label.c_str(),total/n,cost[99*n/100],cost.back(),energy);
        d->deactivate(h);
        if (!trace) { d->cleanup(h); h=nullptr; }
    }
    if (h) d->cleanup(h);
    dlclose(so);
}
