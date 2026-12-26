// SPDX-License-Identifier: GPL-3.0-or-later
// Exercise the actual LV2 tracker, including the low-E mute that used to retrigger.
#include <lv2/core/lv2.h>
#include <lv2/urid/urid.h>
#include <lv2/atom/atom.h>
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
    float ports[33][256]{};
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

int main(int argc, char** argv) {
    if (argc!=2) return 2;
    void* so=dlopen(argv[1],RTLD_NOW|RTLD_LOCAL);
    check(so, "JT library");
    auto get=reinterpret_cast<LV2_Descriptor_Function>(dlsym(so,"lv2_descriptor"));
    check(get && get(0) && std::string(get(0)->URI)=="urn:jt-bassmidi-cv:mod-dwarf-fast", "JT descriptor");
    for (int rate : {48000, 44100, 96000}) {
        test(get(0),rate,256,28,1);
        for (Change c : {Change::fade,Change::overlap,Change::up,Change::down})
            octave(get(0),rate,c);
        for (int key : {23,28,33}) test(get(0),rate,127,key,2);
    }
    dlclose(so);
    std::puts("PASS JT low notes, mute, repluck and octave tracking at 44.1/48/96 kHz");
}
