// SPDX-License-Identifier: GPL-3.0-or-later
// Exercise the real LV2, with JT-style audio, envelope and a delayed pitch lock.
#include "ports.hpp"
#include <lv2/core/lv2.h>
#include <lv2/urid/urid.h>
#include <lv2/atom/atom.h>
#include <dlfcn.h>
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <vector>

using namespace hb;
static_assert(morph_mode==176 && morph_monitor==190,"Stable LV2 port indices");
static void check(bool ok, const char* message) {
    if (!ok) { std::fprintf(stderr,"FAIL %s\n",message); std::exit(1); }
}
static LV2_URID mapURI(void*,const char*) { return 42; }
constexpr double tau=6.283185307179586;
int main(int argc,char** argv) {
    if (argc!=2) return 2;
    void* so=dlopen(argv[1],RTLD_NOW|RTLD_LOCAL);
    if (!so) { std::fprintf(stderr,"%s\n",dlerror());return 2; }
    auto get=reinterpret_cast<LV2_Descriptor_Function>(dlsym(so,"lv2_descriptor"));
    check(get && get(0),"descriptor");
    auto d=get(0);
    LV2_URID_Map mapper{nullptr,mapURI};
    LV2_Feature feature{LV2_URID__map,&mapper};
    const LV2_Feature* features[]={&feature,nullptr};
    for (int sr:{48000,44100,96000}) {
        auto h=d->instantiate(d,sr,"./",features);
        check(h,"instantiate");
        float p[hb::count][256]{};
        for (unsigned i=1;i<hb::count;i++) {
            if (i>=mode) p[i][0]=ranges[i-mode].def;
            d->connect_port(h,i,p[i]);
        }
        LV2_Atom_Sequence seq{};
        seq.atom.size=sizeof(seq.body);
        d->connect_port(h,midi,&seq);
        auto set=[&](Port id,float v){ p[id][0]=v; };
        set(mode,3);set(level,.45);set(osc_1_volume,.6);set(amp_sustain,1);
        for (auto k:{env_amp,wave1,osc2,sub,cross,noise_volume,filter_on,
                     sweep,attack,space,direct,blend,distortion_on,shift,morph_split})
            set(k,0);
        set(fade,0); set(morph_time,0);set(morph_amount,0);
        d->activate(h);
        int elapsed=0,block=0;
        auto play=[&](int ms,bool pluck,int partial=2,float key=45.f) {
            if (pluck) elapsed=0;
            std::vector<float> output;
            const int lengths[]={127,1,63,256,32,55};
            const int size=sr*ms/1000;
            for (int offset=0;offset<size;) {
                int n=std::min(size-offset,lengths[block++%6]);
                for(int j=0;j<n;++j,++elapsed) {
                    const double a=tau*110.*elapsed/sr+.63;
                    p[audio_in][j]=partial ? .25*(std::sin(a)+.55*std::sin(partial*a+.1)) : 0;
                    p[trig][j]=elapsed<8 ? 10 : 0;
                    p[env][j]=5;
                    p[pitch][j]=elapsed<sr/25 ? 0 : key/12;
                }
                d->run(h,n);
                for (auto k:{left,right}) for(int j=0;j<n;++j)
                    check(std::isfinite(p[k][j]) && std::abs(p[k][j])<=1,"finite audio");
                output.insert(output.end(),p[left],p[left]+n);
                offset+=n;
            }
            return output;
        };
        auto mag=[&](const std::vector<float>& audio,int harmonic) {
            // Last 100 ms = 11 complete periods, even at 44.1 kHz.
            double real=0,imag=0;
            int n=sr/10;
            for (int i=0;i<n;++i) {
                double a=tau*110.*harmonic*i/sr;
                float x=audio[audio.size()-n+i];
                real+=std::cos(a)*x;imag+=std::sin(a)*x;
            }
            return std::hypot(real,imag)/n;
        };
        auto ratio=[&](const std::vector<float>& audio,int harmonic=2,int base=1) {
            double fundamental=mag(audio,base);
            check(fundamental>.0005,"fundamental");
            return mag(audio,harmonic)/fundamental;
        };
        auto monitor=[&](){return p[morph_monitor][0];};
        check(ratio(play(240,true))<.02 && monitor()<0,"bypass");
        for (int kind:{1,2}) {
            set(morph_mode,kind);set(morph_amount,0);
            play(32,true);check(monitor()<0,"wait for pitch");
            double captured=ratio(play(210,false));
            check(captured>.48 && captured<.62 && monitor()==0,"capture harmonic content");
            if (kind==1) {
                set(morph_phase,180);
                auto inverted=play(200,false);
                set(morph_phase,0);
                auto restored=play(200,false);
                double correlation=0;
                for (int j=sr/10;j<sr/5;++j) correlation+=inverted[j]*restored[j];
                check(correlation<0,"waveform phase rotates the source");
            }
            set(morph_amount,100);
            check(ratio(play(160,false))<.02 && monitor()>99,"sine target");
            set(morph_amount,0);set(morph_freeze,1);
            check(ratio(play(200,true,3))>.48,"frozen second harmonic");
            set(morph_freeze,0);
            check(ratio(play(200,true,3),3)>.48,"new pluck recaptures third");
            set(morph_delay,70);set(morph_time,200);set(morph_amount,100);
            play(100,true);check(monitor()<0,"capture delay");
            play(110,false);check(monitor()>40 && monitor()<52,"timed sweep");
            set(morph_curve,1);play(210,true);
            check(monitor()>62 && monitor()<80,"early curve");
            set(morph_curve,-1);play(210,true);
            check(monitor()>15 && monitor()<28,"late curve");
            set(morph_curve,0);set(morph_delay,0);set(morph_time,0);set(morph_env,-80);
            play(80,true);check(std::abs(monitor()-60)<.1,"envelope offset");
            set(morph_env,0);set(morph_amount,0);
            set(morph_octave,2);
            check(ratio(play(230,true,2,57),4,2)>.48,"JT octave compensation");
            set(morph_octave,1);
            check(ratio(play(230,true,0))<.02 && monitor()<0,"silent input fallback");
        }
        set(morph_start,100);set(morph_time,120);
        play(50,true);check(monitor()>87,"reverse sweep starts at synth");
        play(145,false);check(monitor()<1,"reverse sweep ends at bass");
        set(morph_start,0);set(morph_time,0);
        set(morph_split,2);set(morph_amount,100);
        check(ratio(play(200,true))>.48,"protect two bass partials");
        set(morph_partials,1);
        check(ratio(play(200,false))<.02,"partial count");
        set(morph_partials,32);set(morph_balance,-1);
        check(ratio(play(200,false))<.02,"odd only");
        set(morph_balance,0);set(morph_tilt,3);
        check(ratio(play(200,false))>.69,"spectral tilt");
        set(morph_tilt,0);set(morph_amount,0);
        check(ratio(play(200,true,32),32)>.25,"32nd partial");
        set(mode,0);play(30,false);check(monitor()<0,"leaving JT Live clears capture");
        d->cleanup(h);
        std::printf("PASS waveform and 32-partial harmonic morph at %d Hz\n",sr);
    }
    dlclose(so);
}
