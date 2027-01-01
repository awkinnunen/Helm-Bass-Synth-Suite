// SPDX-License-Identifier: GPL-3.0-or-later
#include "host.h"

// Exercise the exported LV2 descriptor, without linking the engine into this host.
static_assert(mono_bass==231 && mono_lfo_3_waveform==232 &&
              wt_1_position==238 && sf_on==240 && hb::count==246,
              "Preserve the old port prefix and append the new controls");
using Samples=std::vector<float>;

static void tone(Host& h) {
    auto& p=h.p;
    p[wave1][0]=p[wave2][0]=p[tune][0]=0;
    p[sub][0]=p[osc2][0]=p[filter_on][0]=p[sweep][0]=0;
    p[osc_1_volume][0]=.6f;
    p[level][0]=.3f;
    p[attack][0]=1;
}

static void block(Host& h,unsigned n) {
    for (auto ch:{left,right}) std::fill_n(h.p[ch],256,2.f);
    h.process(n); // Host also rejects unwritten, non-finite and out-of-range samples.
    for (auto ch:{left,right}) for (unsigned i=n;i<256;++i)
        check(h.p[ch][i]==2.f,"output past block end");
}

static void legacy() {
    Host old, current;
    for (int id=mono_lfo_3_waveform;id<hb::count;++id)
        desc->connect_port(old.instance,id,nullptr);
    for (auto h:{&old,&current}) {
        tone(*h);
        block(*h,0);
        h->send(0x90,45,110);
    }
    double energy=0,stereo=0;
    for (int pass=0;pass<2;++pass) {
        if (pass) {
            // Only the second instance gets LFO 3 to oscillator pan.
            auto& p=current.p;
            p[mono_lfo_3_sync][0]=p[mono_lfo_3_waveform][0]=0;
            p[mono_lfo_3_frequency][0]=4;
            p[route_1_source][0]=12;
            p[route_1_target][0]=50;
            p[route_1_depth][0]=100;
        }
        for (int cycle=0;cycle<20;++cycle) for (unsigned n:{1,7,127,255,256,0}) {
            block(old,n);
            block(current,n);
            for (unsigned i=0;i<n;++i) {
                check(old.p[left][i]==old.p[right][i],"isolated legacy instance");
                if (!pass) for (auto ch:{left,right})
                    check(old.p[ch][i]==current.p[ch][i],"disconnected inputs match defaults");
                energy+=old.p[left][i]*old.p[left][i];
                stereo+=std::abs(current.p[left][i]-current.p[right][i]);
            }
        }
    }
    check(energy>.01 && stereo>.01,"audible legacy tone and independent LFO 3 pan");
}

static Samples table(int osc,int bank,float pos,int target=0,int shape=0) {
    Host h;
    tone(h);
    auto& p=h.p;
    if (osc) {
        p[osc_1_volume][0]=0;
        p[osc2][0]=.6f;
    }
    p[wave1+osc][0]=bank;
    p[wt_1_position+osc][0]=pos;
    if (target) {
        p[mono_lfo_3_waveform][0]=shape;
        p[mono_lfo_3_sync][0]=shape==11 ? 4 : 0;
        p[mono_lfo_3_frequency][0]=6;
        p[route_1_source][0]=12;
        p[route_1_target][0]=target;
        p[route_1_depth][0]=50;
    }
    h.send(0x90,45,110);
    Samples out;
    double energy=0;
    for (int b=0;b<96;++b) {
        h.process(127);
        if (b<12) continue;
        for (unsigned i=0;i<127;++i) {
            out.push_back(p[left][i]);
            energy+=p[left][i]*p[left][i];
        }
    }
    check(energy>.01,"audible wavetable tone");
    return out;
}

static double distance(const Samples& a,const Samples& b) {
    double d=0;
    for (unsigned i=0;i<a.size();++i) d+=std::abs(a[i]-b[i]);
    return d/a.size();
}

static void tables() {
    for (int osc:{0,1}) {
        for (int bank=11;bank<=14;++bank)
            check(distance(table(osc,bank,0),table(osc,bank,1))>.0001,"WT position");
        auto flat=table(osc,11,.5f);
        auto scan=table(osc,11,.5f,60+osc);
        check(distance(scan,flat)>.0001,"LFO 3 scans wavetable");
        check(scan==table(osc,11,.5f,osc ? 20 : 14),"wave route follows active bank");
        auto held=table(osc,11,.5f,60+osc,11);
        auto smooth=table(osc,11,.5f,60+osc,12);
        check(distance(held,flat)>.0001 && distance(held,smooth)>.0001,
              "step random and smooth random modulation");
    }
}

static void frequency(const Samples& a,unsigned begin,unsigned end,double expected) {
    int first=-1,last=-1,cycles=0;
    for (unsigned i=begin+1;i<end;++i) if (a[i-1]<0 && a[i]>=0) {
        if (first<0) first=i;
        else ++cycles;
        last=i;
    }
    double hz=cycles ? 48000.*cycles/(last-first) : 0;
    if (std::abs(hz-expected)>.015*expected)
        std::cerr<<"at frame "<<begin<<" expected "<<expected<<" Hz, got "<<hz<<" Hz\n";
    check(std::abs(hz-expected)<=.015*expected,"Static/Follow pitch");
}

static void follow() {
    Host h;
    tone(h);
    auto& p=h.p;
    p[mode][0]=3;
    p[blend][0]=1;
    p[shift][0]=p[mx_pitch_steps][0]=24;
    p[osc_1_transpose][0]=11;
    p[num_steps][0]=32;
    p[step_sequencer_sync][0]=0;
    p[step_frequency][0]=16; // 3000 frames per step at 48 kHz
    p[sf_on][0]=p[sf_scale][0]=1;
    p[sf_mask_lo][0]=6;
    p[sf_mask_hi][0]=32768;
    for (auto port:{env,synth_fade}) std::fill_n(p[port],256,10.f);
    p[trig][0]=10;
    Samples out;
    auto until=[&](unsigned end,float key) {
        std::fill_n(p[pitch],256,key/12);
        while (out.size()<end) {
            unsigned n=std::min<unsigned>(127,end-out.size());
            h.process(n);
            p[trig][0]=0;
            out.insert(out.end(),p[left],p[left]+n);
        }
    };
    // All stored controls are zero. C major rounds the midpoint down.
    // A changed CV must wait for the next edge and bypass the scale on F.
    until(3900,45);
    until(96000,46);
    frequency(out,1000,2650,349.23);
    frequency(out,4200,5650,440);
    frequency(out,7000,8650,466.16);
    frequency(out,91000,92500,349.23);
    frequency(out,94000,95500,466.16);
    p[sf_policy][0]=2;
    until(99000,46);
    frequency(out,97000,98500,466.16);
    p[sf_policy][0]=1;
    p[sf_scale][0]=0;
    until(102000,46);
    frequency(out,100000,101500,369.99);
    check(p[step_seq_01][0]==0,"scale leaves the host value intact");
}

int main(int argc,char** argv) {
    if (argc!=2) return 2;
    auto so=dlopen(argv[1],RTLD_NOW|RTLD_LOCAL);
    check(so,"dlopen");
    auto get=reinterpret_cast<LV2_Descriptor_Function>(dlsym(so,"lv2_descriptor"));
    check(get && get(0) && !get(1) && !std::strcmp(get(0)->URI,uri),"descriptor");
    desc=get(0);
    legacy();
    tables();
    follow();
    dlclose(so);
    std::cout<<"PASS optional controls, independent instances, wavetable, LFO 3 and Static/Follow\n";
}
