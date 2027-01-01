// SPDX-License-Identifier: GPL-3.0-or-later
// Exercise the actual LV2 tracker, including the low-E mute that used to retrigger.
#include <lv2/core/lv2.h>
#include <lv2/urid/urid.h>
#include <lv2/atom/atom.h>
#include <lv2/atom/util.h>
#include <dlfcn.h>
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <map>
#include <string>
#include <vector>

static void check(bool ok, const char* what) {
    if (!ok) { std::fprintf(stderr, "FAIL %s\n", what); std::exit(1); }
}
static LV2_URID mapURI(void*, const char* uri) {
    static std::map<std::string, unsigned> ids;
    return ids.emplace(uri, ids.size()+1).first->second;
}

struct Tracker {
    const LV2_Descriptor* d;
    LV2_URID_Map mapper{nullptr, mapURI};
    LV2_Feature feature{LV2_URID__map, &mapper};
    const LV2_Feature* features[2]{&feature, nullptr};
    LV2_Handle h;
    float ports[40][256]{};
    alignas(8) unsigned char memory[4096]{};
    LV2_Atom_Sequence* seq=reinterpret_cast<LV2_Atom_Sequence*>(memory);

    Tracker(const LV2_Descriptor* descriptor, int rate) : d(descriptor),
        h(d->instantiate(d, rate, "./", features)) {
        check(h, "JT instance");
        for (unsigned i=0; i<33; ++i) d->connect_port(h, i, ports[i]);
        d->connect_port(h, 2, seq);
        ports[3][0]=ports[4][0]=ports[5][0]=1; // enabled, thru, channel
        ports[7][0]=-70.148148f;
        ports[8][0]=.7f;
        ports[9][0]=2;
        ports[17][0]=2.5f;
        ports[18][0]=5;
        ports[20][0]=1;
        ports[21][0]=1.481481f;
        ports[22][0]=100; // maximum Repluck
        if (d->activate) d->activate(h);
    }
    void run(int n) {
        seq->atom.size=sizeof(memory)-sizeof(LV2_Atom);
        d->run(h,n);
    }
    ~Tracker() {
        if (d->deactivate) d->deactivate(h);
        d->cleanup(h);
    }
};

static void test(const LV2_Descriptor* d, int rate, int block, int key, int strikes) {
    Tracker jt(d,rate);
    auto& ports=jt.ports;
    const double duration=.31321, pi=3.141592653589793;
    const double hz=key==28 ? 41.2 : 440*std::exp2((key-69)/12.);
    const int start=std::lround(1.24*rate), length=std::lround(duration*rate);
    const int interval=length+std::lround(.016*rate);
    const int end=start+strikes*interval+rate/2;
    std::vector<int> attacks, locks;
    bool high=false, locked=false;
    for (int base=0; base<end; base+=block) {
        const int n=std::min(block,end-base);
        for (int i=0; i<n; ++i) {
            const int age=base+i-start;
            ports[0][i]=0;
            if (age<0 || age>=strikes*interval || age%interval>=length) continue;
            const double t=double(age%interval)/rate, w=2*pi*hz*t;
            const double mute=.5-.5*std::cos(pi*std::min(1., (duration-t)/.008));
            ports[0][i]=.22*(std::sin(w+.22)+.12*std::sin(2*w+.03))*
                        std::min(1.,t/.005)*std::exp(-2*t)*mute;
        }
        jt.run(n);
        for (int i=0; i<n; ++i) {
            const float pitch=ports[14][i]*12;
            const bool pulse=ports[16][i]>1;
            check(std::isfinite(pitch) && std::isfinite(ports[15][i]), "finite CV");
            if (pulse && !high) attacks.push_back(base+i);
            if (pitch>1 && !locked) {
                locks.push_back(base+i);
                check(std::abs(pitch-key)<.7, "initial low-note pitch");
            }
            high=pulse;
            locked=pitch>1;
        }
    }
    check(int(attacks.size())==strikes, "one pulse per pluck, none at mute");
    check(int(locks.size())==strikes && !locked, "pitch lock and release");
    for (int i=0; i<strikes; ++i) {
        const int onset=start+i*interval;
        check(attacks[i]>=onset && attacks[i]<onset+.015*rate, "timely repluck");
        check(locks[i]>=attacks[i] && locks[i]<onset+.090*rate, "timely lock");
    }
}

static void synthFade(const LV2_Descriptor* d, int rate, float ms, bool crossfade=true) {
    Tracker jt(d,rate);
    auto& ports=jt.ports;
    ports[29][0]=crossfade ? 1.f : 0.f;
    ports[30][0]=ms;
    const int ramp=std::lround(.001*rate*std::max(2.f,ms));
    int elapsed=0;
    for (int base=0; base<rate/3; base+=127) {
        for (int i=0; i<127; ++i) {
            double t=double(base+i)/rate-.05;
            ports[0][i]=t<0 ? 0.f : .2*std::sin(2*3.141592653589793*55*t)*std::min(1.,t/.005);
        }
        jt.run(127);
        for (int i=0; i<127; ++i) {
            if (ports[14][i]>.1f) ++elapsed;
            const double x=crossfade ? std::min(1.,double(elapsed)/ramp) : 0.;
            check(std::abs(ports[32][i]-10*x*x*(3-2*x))<.00001,"Synth Fade In curve");
            if (elapsed>=ramp) return;
        }
    }
    check(false,"pitch lock long enough to finish the synth fade");
}

enum class Change { fade, overlap, up, down };

static void octave(const LV2_Descriptor* d, int rate, Change change) {
    Tracker jt(d,rate);
    auto& ports=jt.ports;
    const bool legato=change==Change::up || change==Change::down;
    if (legato) ports[22][0]=0;
    const int first=(change==Change::down || change==Change::fade) ? 45 : 33;
    const int last=change==Change::down ? 33 : 45;
    const double pi=3.141592653589793, hz=first==33 ? 55. : 110.;
    int attacks=0,locks=0;
    bool high=false,locked=false;
    const int end=std::lround((change==Change::fade ? 1.65 : .86)*rate);
    for (int base=0; base<end; base+=127) {
        int n=std::min(127,end-base);
        for (int i=0; i<n; ++i) {
            double t=double(base+i)/rate, w=2*pi*hz*t;
            double x=0;
            if (change==Change::fade) {
                // A2 decays faster than its second partial. No new attack.
                x=.13*(std::sin(w)*std::exp(-6*t)+.76*std::sin(2*w+.26)*std::exp(-1.7*t));
            } else if (change==Change::overlap) {
                // A1's third partial still rings under the new A2.
                double r=std::min(1.,std::max(0.,(t-.520)/.004));
                x=.08*std::sin(w)*std::exp(-5*t)+.03*std::sin(3*w+.3)
                  +r*(.035*std::sin(2*w+.2)+.052*std::sin(4*w+.5)+.043*std::sin(6*w));
            } else {
                // Change octaves under a falling envelope, without a new pluck.
                double r=std::min(1.,std::max(0.,(t-.520)/.018));
                double v=w*(change==Change::up ? 2. : .5)+.8;
                x=.11*std::exp(-2*t)*((1-r)*(std::sin(w)+.30*std::sin(2*w+.1)+.14*std::sin(3*w))
                    +r*(std::sin(v)+.23*std::sin(2*v)+.24*std::sin(3*v)));
            }
            ports[0][i]=x*std::min(1.,t/.005);
        }
        jt.run(n);
        for (int i=0; i<n; ++i) {
            double t=double(base+i)/rate;
            float key=ports[14][i]*12;
            bool pulse=ports[16][i]>1;
            if (pulse && !high) ++attacks;
            if (key>1 && !locked) {
                ++locks;
                check(std::abs(key-(t<.520 ? first : last))<.7,"first octave lock");
            }
            if (t>.110 && (change==Change::fade || t<.51 || t>.65))
                check(std::abs(key-(t<.520 ? first : last))<.7,"stable octave on CV");
            high=pulse;
            locked=key>1;
        }
        if (base>.68*rate) check(ports[11][0]==last,"stable octave on MIDI");
    }
    check(attacks==(change==Change::overlap ? 2 : 1),"octave attack count");
    check(locks==attacks,"octave lock count");
}

// Use a 33-port host for the existing cases. Connect the optional Tie
// control here and inspect both the CV path to Helm and the MIDI stream.
static void tieTest(const LV2_Descriptor* d, int rate, int key, int nextKey,
                    int muteMs, bool enabled, bool sync, bool predict, bool bypass=false, bool legato=false) {
    Tracker jt(d,rate);
    auto& p=jt.ports;
    float tie=enabled;
    d->connect_port(jt.h,33,&tie);
    if(legato){
        for(int k=34;k<40;k++)d->connect_port(jt.h,k,p[k]);
        p[34][0]=1;p[35][0]=200;p[37][0]=150;
    }
    p[7][0]=-59.388889f;
    p[19][0]=sync;
    p[20][0]=predict;
    p[22][0]=55;
    p[29][0]=1;
    p[30][0]=10;
    p[31][0]=156;
    const int first=rate/20, len=rate*315/1000, second=first+len+rate*muteMs/1000;
    const int end=second+len+rate/2;
    const bool joined=!bypass && (legato ? muteMs<350 : enabled && key==nextKey && muteMs<=40);
    int hits=0, ons=0, offs=0;
    float dip=10, peak=0;
    bool high=false;
    for(int base=0, block=0; base<end; ++block){
        const int n=std::min(block%2 ? 256 : 127,end-base);
        const bool passing=bypass && base>first+len && base<second-rate/200;
        p[3][0]=!passing;
        for(int i=0; i<n; ++i) {
            const int pos=base+i, age=pos>=second ? pos-second : pos-first;
            p[0][i]=0;
            if(age<0 || age>=len) continue;
            const double t=double(age)/rate, pi=3.141592653589793;
            const double w=2*pi*440*std::exp2(((pos>=second?nextKey:key)-69)/12.)*t;
            const double mute=(muteMs || pos>=second)
                ? .5-.5*std::cos(pi*std::min(1.,(len-age)/(.008*rate))) : 1.;
            p[0][i]=.22*(std::sin(w+.22)+.12*std::sin(2*w+.03))
                 *std::min(1.,t/.005)*std::exp(-(muteMs?2:6)*t)*mute;
        }
        jt.run(n);
        LV2_ATOM_SEQUENCE_FOREACH(jt.seq,e) {
            const auto* msg=reinterpret_cast<const uint8_t*>(&e->body+1);
            if((msg[0]&240)==144 && msg[2]) ++ons;
            if((msg[0]&240)==128 || ((msg[0]&240)==144 && !msg[2])) ++offs;
        }
        for(int i=0; i<n; ++i) {
            const int pos=base+i;
            const bool pulse=p[16][i]>1;
            if(pulse && !high) ++hits;
            high=pulse;
            if(passing || pos>end-rate/20)
                check(!pulse && p[14][i]==0 && p[32][i]==0,"Tie release");
            if(joined && pos>=first+len-rate/20 && pos<second+rate/8) {
                check(p[14][i]>.1f && p[32][i]>(legato && muteMs>200 ? .1f : 9.99f),"Tie pitch and fade continuity");
                if(pos<second) dip=std::min(dip,p[15][i]);
                else peak=std::max(peak,p[15][i]);
            }
            if(pos==second+rate/5) check(std::abs(p[14][i]*12-nextKey)<.5f,"Tie second pitch");
        }
        base+=n;
    }
    check(!joined || peak>dip+.2f,"Tie keeps envelope dynamics");
    check(hits==(joined?1:2) && ons==(joined && key==nextKey?1:2) && ons==offs,"Tie trigger and MIDI count");
}

// Measure from the actual falling edge of Pitch Lock. During the gap the
// detector can be unlocked while pitch CV still holds the last good key.
static void legatoClock(const LV2_Descriptor* d,int rate,int div,float bpm,
                        int gapMs,int fadeMs,bool xf,bool cable=true) {
    Tracker jt(d,rate);
    auto& p=jt.ports;
    for(int k=33;k<40;k++)d->connect_port(jt.h,k,p[k]);
    if(!cable)d->connect_port(jt.h,32,nullptr);
    p[29][0]=xf;p[30][0]=10;p[31][0]=120;
    p[34][0]=1;p[35][0]=gapMs;p[36][0]=div;p[37][0]=fadeMs;p[38][0]=bpm;
    const bool host=bpm>=20 && bpm<=300;
    const int gap=std::lrint((div?15.*(1<<(div-1))/(host?bpm:120.):gapMs*.001)*rate);
    const int fade=cable ? std::lrint(.001*fadeMs*rate) : 0;
    const int len=rate*315/1000, end=len+gap+fade+rate/3;
    int loss=-1,zero=-1,hits=0,ons=0,offs=0;
    float prev=0;
    bool locked=false,high=false;
    for(int base=0;base<end;){
        int n=std::min(127,end-base);
        if(base>len-rate/40 && loss<0 && base<len+rate/10)n=1;
        for(int i=0;i<n;++i){
            const int pos=base+i;
            const double w=2*3.141592653589793*55*pos/rate;
            p[0][i]=pos<len ? .22*(std::sin(w)+.12*std::sin(2*w)) : 0;
        }
        jt.run(n);
        if(loss<0)check(p[39][0]==(host?bpm:0),"Legato host clock");
        if(locked && !p[27][0] && loss<0){
            check(n==1,"Legato mute timing");
            loss=base;
            // Captured durations must not move during an existing pause.
            p[38][0]=73;p[35][0]=990;p[37][0]=40;
        }
        locked=p[27][0]!=0;
        LV2_ATOM_SEQUENCE_FOREACH(jt.seq,e) {
            const auto* msg=reinterpret_cast<const uint8_t*>(&e->body+1);
            if((msg[0]&240)==144 && msg[2]) ++ons;
            if((msg[0]&240)==128) ++offs;
        }
        for(int i=0;i<n;i++){
            const int pos=base+i;
            const bool pulse=p[16][i]>1;
            if(pulse && !high)++hits;
            high=pulse;
            if(loss<0 || pos<loss)continue;
            const int age=pos-loss;
            if(p[14][i]<=.1 && zero<0)zero=pos;
            if(age<gap+fade)check(p[14][i]>.1,"Legato gap pitch");
            else check(!p[14][i],"Legato release pitch");
            const float fad=p[32][i];
            if(cable && fade){
                if(age<gap)check(fad>9.999,"Legato silent gap level");
                else if(age<gap+fade){
                    check(fad>0 && fad<=prev && prev-fad<.02,"Legato smooth fade");
                    if(age==gap+fade/2)check(std::abs(fad-5)<.01,"Legato half fade");
                }else check(fad==0,"Legato fade end");
            }
            prev=fad;
        }
        base+=n;
    }
    check(loss>0 && zero==loss+gap+fade && hits==1 && ons==1 && offs==1,"Legato end and MIDI balance");
}

int main(int argc, char** argv) {
    if (argc!=2) return 2;
    void* so=dlopen(argv[1],RTLD_NOW|RTLD_LOCAL);
    check(so, "JT library");
    auto get=reinterpret_cast<LV2_Descriptor_Function>(dlsym(so,"lv2_descriptor"));
    check(get && get(0) && std::string(get(0)->URI)=="urn:jt-bassmidi-cv:mod-dwarf-fast", "JT descriptor");
    for (int rate : {48000, 44100, 96000}) {
        for (float ms : {0.f, 1.5f, 2.f, 10.f, 120.f}) synthFade(get(0),rate,ms);
        synthFade(get(0),rate,0.f,false);
        test(get(0),rate,256,28,1);
        tieTest(get(0),rate,33,33,16,false,false,true);
        tieTest(get(0),rate,33,33,16,true,false,true,true);
        legatoClock(get(0),rate,0,120,200,150,false);
        legatoClock(get(0),rate,0,120,20,0,true);
        legatoClock(get(0),rate,0,120,1000,2000,true);
        legatoClock(get(0),rate,0,120,240,150,false,false);
        for(int div=1;div<=4;++div)legatoClock(get(0),rate,div,96,200,150,true);
        legatoClock(get(0),rate,1,NAN,200,150,true);
        legatoClock(get(0),rate,4,0,200,150,true);
        legatoClock(get(0),rate,4,20,200,150,false);
        tieTest(get(0),rate,33,33,125,false,true,true,true,true);
        for(bool sync : {false,true}) {
            tieTest(get(0),rate,28,28,125,false,sync,true,false,true);
            tieTest(get(0),rate,28,29,125,true,sync,true,false,true);
            tieTest(get(0),rate,33,45,125,false,sync,false,false,true);
            tieTest(get(0),rate,28,31,255,false,sync,true,false,true);
            tieTest(get(0),rate,28,31,420,false,sync,true,false,true);
            tieTest(get(0),rate,28,28,0,true,sync,true);
            tieTest(get(0),rate,23,23,30,true,sync,true);
            tieTest(get(0),rate,33,33,16,true,sync,false);
            tieTest(get(0),rate,28,29,16,true,sync,true);
            tieTest(get(0),rate,33,45,30,true,sync,false);
            tieTest(get(0),rate,33,33,80,true,sync,true);
        }
        for (Change c : {Change::fade,Change::overlap,Change::up,Change::down})
            octave(get(0),rate,c);
        for (int key : {23,28,33}) test(get(0),rate,127,key,2);
    }
    std::puts("PASS Legato repeated and changing pitch, bypass, MIDI, Gap divisions, tempo fallback and FAD timing");
    dlclose(so);
    std::puts("PASS JT synth fade, low notes, mute, Tie, repluck and octave tracking at 44.1/48/96 kHz");
}
