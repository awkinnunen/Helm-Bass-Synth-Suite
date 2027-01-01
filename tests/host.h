#pragma once
// SPDX-License-Identifier: GPL-3.0-or-later
// Drive the shipping LV2 descriptor, including changes while notes are held.
#include "ports.hpp"
#include <lv2/core/lv2.h>
#include <lv2/urid/urid.h>
#include <lv2/atom/atom.h>
#include <dlfcn.h>
#include <algorithm>
#include <cmath>
#include <cstdlib>
#include <cstring>
#include <iostream>
#include <string>
#include <vector>
using namespace hb;
static void check(bool ok,const char* msg) {
    if (!ok) {std::cerr<<"FAIL "<<msg<<"\n";std::exit(1);}
}
static const LV2_Descriptor* desc;
struct Host {
    LV2_Handle instance;
    float p[hb::count][256]{};
    struct Packet { LV2_Atom_Sequence seq; LV2_Atom_Event event; uint8_t bytes[8]; } msg{};
    LV2_URID_Map mapper{nullptr,[](void*,const char*)->LV2_URID{return 42;}};
    LV2_Feature feature{LV2_URID__map,&mapper};
    const LV2_Feature* features[2]{&feature,nullptr};
    Host() {
        std::srand(987);
        instance=desc->instantiate(desc,48000,"./",features);
        check(instance,"instantiate");
        for (int id=1;id<hb::count;++id) {
            if (id>=mode) p[id][0]=ranges[id-mode].def;
            if (id!=view) desc->connect_port(instance,id,p[id]);
        }
        desc->connect_port(instance,midi,&msg.seq);
        msg.seq.atom.size=sizeof(msg.seq.body);
        p[mode][0]=0;
        p[env_amp][0]=0;
        desc->activate(instance);
    }
    void send(int status,int a,int b=0) {
        msg.seq.atom.size=sizeof(msg)-sizeof(LV2_Atom);
        msg.event.body={uint32_t(status==0xd0 || status==0xc0 ? 2 : 3),42};
        msg.bytes[0]=status;
        msg.bytes[1]=a;
        msg.bytes[2]=b;
    }
    void process(unsigned n) {
        desc->run(instance,n);
        msg.seq.atom.size=sizeof(msg.seq.body);
        for(int ch:{left,right}) for(unsigned i=0;i<n;++i)
            check(std::isfinite(p[ch][i]) && std::abs(p[ch][i])<=1,"finite stereo");
    }
    ~Host() { desc->deactivate(instance);desc->cleanup(instance); }
};
