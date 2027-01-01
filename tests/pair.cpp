// SPDX-License-Identifier: GPL-3.0-or-later
// Native LV2 host for the five-cable JT -> Helm path. Interleaved float frames in/out.
#include "ports.hpp"
#include <lv2/core/lv2.h>
#include <lv2/urid/urid.h>
#include <lv2/atom/atom.h>
#include <lv2/atom/util.h>
#include <lv2/patch/patch.h>
#include <dlfcn.h>
#include <algorithm>
#include <chrono>
#if defined(DWARF_PROFILE) || defined(CPU_PROFILE)
#include <sched.h>
#include <time.h>
struct ThreadClock {
    static std::chrono::nanoseconds now() {
        timespec t{};
        clock_gettime(CLOCK_THREAD_CPUTIME_ID,&t);
        return std::chrono::seconds(t.tv_sec)+std::chrono::nanoseconds(t.tv_nsec);
    }
};
#endif
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <map>
#include <string>
#include <vector>

static void check(bool ok, const char* message) {
    if (!ok) { std::fprintf(stderr,"FAIL %s\n",message);std::exit(1); }
}
static LV2_URID mapURI(void*,const char* uri) {
    static std::map<std::string,unsigned> ids;
    return ids.emplace(uri,ids.size()+1).first->second;
}
struct Plugin {
    LV2_URID_Map mapper{nullptr,mapURI};
    LV2_Feature feature{LV2_URID__map,&mapper};
    const LV2_Feature* features[2]={&feature,nullptr};
    void* so;
    const LV2_Descriptor* d;
    LV2_Handle h;
    Plugin(const char* path,const char* uri) {
        so=dlopen(path,RTLD_NOW|RTLD_LOCAL);
        if (!so) { std::fprintf(stderr,"%s\n",dlerror());std::exit(1); }
        auto get=reinterpret_cast<LV2_Descriptor_Function>(dlsym(so,"lv2_descriptor"));
        check(get && get(0) && !get(1) && !std::strcmp(get(0)->URI,uri),"LV2 descriptor");
        d=get(0);
        h=d->instantiate(d,48000,"./",features);
        check(h,"instantiate");
    }
    void port(int i,void* p){ d->connect_port(h,i,p); }
    void start(){ if (d->activate) d->activate(h); }
    void run(int n){ d->run(h,n); }
    ~Plugin(){ if (d->deactivate) d->deactivate(h);d->cleanup(h);dlclose(so); }
};
int main(int argc,char** argv){
    if(argc!=4) return 2;
    constexpr int n=128;
    Plugin jt(argv[1],"urn:jt-bassmidi-cv:mod-dwarf-fast"), helm(argv[2],hb::uri);
    float cv[40][n]{}, p[hb::count][n]{};
    alignas(8) unsigned char memory[4096]{};
    auto seq=reinterpret_cast<LV2_Atom_Sequence*>(memory);
    for(int k=0;k<40;++k) jt.port(k,cv[k]);
    jt.port(2,seq);
    FILE* settings=std::fopen(argv[3],"r");
    check(settings,"settings");
    for(int i=0;i<40;++i) check(std::fscanf(settings,"%f",cv[i])==1,"JT value");
    for(int i=1;i<hb::count;++i) {
        if(i!=hb::view)helm.port(i,p[i]);
        check(std::fscanf(settings,"%f",p[i])==1,"Helm value");
    }
    std::fclose(settings);
    helm.port(hb::audio_in,cv[1]);helm.port(hb::pitch,cv[14]);helm.port(hb::env,cv[15]);
    helm.port(hb::trig,cv[16]);helm.port(hb::synth_fade,cv[32]);
    alignas(8) unsigned char storage[4096]{};
    auto* out=reinterpret_cast<LV2_Atom_Sequence*>(storage);
    const bool live=std::getenv("HELM_METER");
    const char* dump=std::getenv("HELM_FRAMES");
    FILE* frames=dump?std::fopen(dump,"w"):nullptr;
    check(!dump||frames,"open frame log");
    if(live)helm.port(hb::view,out);
    int packets=0,cycles=0;
    std::vector<double> times;
    jt.start();helm.start();
#ifdef DWARF_PROFILE
    using Clock=ThreadClock;
    cpu_set_t cpu; CPU_ZERO(&cpu); CPU_SET(3,&cpu);
    check(sched_setaffinity(0,sizeof(cpu),&cpu)==0,"test CPU affinity");
    helm.port(0,seq); // Include the optional MIDI connection on the example board.
#elif defined(CPU_PROFILE)
    using Clock=ThreadClock;
    helm.port(0,seq);
#else
    using Clock=std::chrono::steady_clock;
#endif
    double tracker=0,synth=0;
    int blocks=0;
    const bool crossfade=cv[29][0]>.5f;
    const bool externalFade=crossfade || (cv[34][0]>.5f && cv[37][0]>0);
    const bool morph=p[hb::morph_mode][0]!=0;
    bool locked=false, faded=false, heard=false, captured=false;
    while(std::fread(cv[0],sizeof(float),n,stdin)==n) {
        seq->atom.size=sizeof(memory)-sizeof(LV2_Atom);
        out->atom.size=sizeof(storage)-sizeof(LV2_Atom);
        auto a=Clock::now();
        jt.run(n);
        auto b=Clock::now();
        helm.run(n);
        auto c=Clock::now();
        tracker+=std::chrono::duration<double>(b-a).count();
        synth+=std::chrono::duration<double>(c-b).count();
        ++blocks;
        times.push_back(std::chrono::duration<double>(c-a).count());
        if(live){
            auto id=[](const char* uri){return mapURI(nullptr,uri);};
            check(out->atom.type==id(LV2_ATOM__Sequence) && out->atom.size<=sizeof(storage)-8,"sequence");
            LV2_ATOM_SEQUENCE_FOREACH(out,event){
                check(event->time.frames>=0 && event->time.frames<n,"packet time");
                const auto* obj=reinterpret_cast<const LV2_Atom_Object*>(&event->body);
                check(obj->atom.type==id(LV2_ATOM__Object) && obj->body.otype==id(LV2_PATCH__Set),"patch set");
                const LV2_Atom *prop=nullptr,*val=nullptr;
                lv2_atom_object_get(obj,id(LV2_PATCH__property),&prop,id(LV2_PATCH__value),&val,0);
                check(prop && prop->type==id(LV2_ATOM__URID) &&
                    reinterpret_cast<const LV2_Atom_URID*>(prop)->body==id("urn:helm-bass:mod-dwarf:live-fast#graphs"),"display key");
                auto* vec=reinterpret_cast<const LV2_Atom_Vector*>(val);
                check(val && val->type==id(LV2_ATOM__Vector) && val->size==8+4*137 &&
                    vec->body.child_type==id(LV2_ATOM__Int) && vec->body.child_size==4,"meter vector");
                const auto* data=reinterpret_cast<const int32_t*>(vec+1);
                ++packets;
                if(data[18] && data[19])++cycles;
                if(frames)for(int j=0;j<137;++j)std::fprintf(frames,"%d%c",data[j],j==136?'\n':':');
            }
        }
        captured |= p[hb::morph_monitor][0]>=0;
        float trace[n][7];
        for(int i=0;i<n;++i) {
            float frame[]={p[hb::left][i],p[hb::right][i],cv[14][i],cv[15][i],cv[16][i],cv[32][i],cv[1][i]};
            for(float x:frame) check(std::isfinite(x),"finite output");
            check(std::abs(frame[0])<.99999 && std::abs(frame[1])<.99999,"overload");
            check(frame[5]>=0 && frame[5]<=10,"fade voltage");
            locked|=frame[2]>.1;
            faded|=frame[5]>=9.99 && std::abs(frame[6])<.00001;
            if (!externalFade) check(frame[5]==0,"No active fade sends zero FAD");
            heard|=(externalFade ? frame[5]>=9.99 : frame[2]>.1) && std::abs(frame[0])>.001;
            std::copy_n(frame,7,trace[i]);
        }
        check(std::fwrite(trace,sizeof(trace),1,stdout)==1,"write trace");
    }
    check(locked && heard && (!crossfade || faded),"audible tracked synth and completed fade");
    check(captured==morph,"Morph capture status");
    if(frames)std::fclose(frames);
    if(live) check(cycles>0 && packets<=2+blocks*n/3000,"missing oscillator cycles or excess frames");
    double pct=100.*48000/(blocks*n);
#if defined(CPU_PROFILE) || defined(DWARF_PROFILE)
    std::sort(times.begin(),times.end());
    std::fprintf(stderr,"%.5f %.5f %.5f %.5f %d\n",tracker*pct,synth*pct,
        times[times.size()*99/100]*pct*blocks,times.back()*pct*blocks,packets);
#else
    std::fprintf(stderr,"%.5f %.5f\n",tracker*pct,synth*pct);
#endif
}
