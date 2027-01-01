// SPDX-License-Identifier: GPL-3.0-or-later
#include "host.h"
static std::vector<float> sample(int target,int source=0,int status=0,bool move=false) {
    Host h;
    h.p[formant_on][0]=1;
    h.p[route_1_target][0]=target;
    h.p[route_1_source][0]=source;
    h.p[route_1_depth][0]=35;
    h.p[filter_on][0]=0;
    h.p[wave1][0]=4;
    h.p[formant_x][0]=.32;
    h.p[formant_y][0]=.15;
    h.send(0x90,44,104);
    std::vector<float> result;
    for(int i=0;i<130;++i) {
        if(i==32) {
            if (status==0xb0) h.send(status,1,122);
            if (status==0xd0) h.send(status,30);
            if (status==0xa0) h.send(status,44,30);
            if (source==11 && move) std::fill_n(h.p[env],256,9.f);
            if (!source && move) h.p[target==1 ? formant_x : formant_y][0]=.81;
        }
        h.process(128);
        if(i>34) result.insert(result.end(),h.p[left],h.p[left]+128);
    }
    return result;
}
int main(int argc,char** argv){
    if(argc!=2)return 2;
    void* so=dlopen(argv[1],RTLD_NOW|RTLD_LOCAL);
    check(so,"dlopen");
    auto get=reinterpret_cast<LV2_Descriptor_Function>(dlsym(so,"lv2_descriptor"));
    check(get && get(0) && std::strcmp(get(0)->URI,uri)==0,"descriptor");
    desc=get(0);
    for(int t:{1,2}) {
        check(sample(t)!=sample(t,0,0,true),"X/Y manual");
        check(sample(t,9)!=sample(t,9,0xb0),"CC1 to vowel");
        check(sample(t,10)!=sample(t,10,0xa0),"poly pressure to vowel");
        check(sample(t,10)!=sample(t,10,0xd0),"channel pressure to vowel");
        check(sample(t,11)!=sample(t,11,0,true),"envelope CV to vowel");
    }
    std::cout<<"PASS both formant axes, MIDI CC1, channel and note pressure, envelope CV\n"<<std::flush;
    {
        Host h;
        int n=0;
        std::string label;
        while (std::cin>>label) {
            for(int i=mode;i<hb::count;++i) {
                if(i==synth_fade || (i>=clock_source && i<delay_sync) ||
                   (i>=morph_monitor && i<formant_on)) continue;
                check(bool(std::cin>>h.p[i][0]),"read program");
            }
            h.p[mode][0]=0;
            h.send(0x90,40+n%11,95);
            for(unsigned frames:{1,64,127,128,256,256,256,256})h.process(frames);
            h.send(0x80,40+n%11);
            h.process(128);
            ++n;
        }
        check(n==274,"bank size");
        std::cout<<"PASS 274 consecutive preset changes with variable block sizes\n";
    }
    {
        // Use a clean MIDI instance so no program overrides mask host values.
        Host h;
        h.p[mode][0]=0;
        h.p[arp_on][0]=0;
        h.p[voices][0]=20;
        h.p[formant_on][0]=1;
        for(int i=0;i<20;++i){h.send(0x90,32+i,88);h.process(64);}
        for(int target=1;target<=int(ranges[route_1_target-mode].hi);++target) {
            for(int src=1;src<=int(ranges[route_1_source-mode].hi);++src) {
                h.p[route_1_source][0]=src;
                h.p[route_1_target][0]=target;
                for(float amount:{100.f,-100.f,0.f}) {
                    h.p[route_1_depth][0]=amount;
                    h.process(64);
                }
            }
        }
        for(int i=0;i<20;++i){h.send(0x80,32+i);h.process(64);}
        h.send(0xb0,123,0);
        h.process(256);
    }
    dlclose(so);
    std::cout<<"PASS live route changes including both depth extremes\n";
}
