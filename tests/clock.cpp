// SPDX-License-Identifier: GPL-3.0-or-later
#include "ports.hpp"
#include <lv2/core/lv2.h>
#include <lv2/urid/urid.h>
#include <lv2/atom/atom.h>
#include <lv2/atom/forge.h>
#include <lv2/midi/midi.h>
#include <lv2/time/time.h>
#include <string>
#include <limits>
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
static LV2_URID mapURI(void*,const char* uri) {
    static std::vector<std::string> uris;
    auto it=std::find(uris.begin(),uris.end(),uri);
    if(it!=uris.end()) return 1+(it-uris.begin());
    uris.push_back(uri);
    return uris.size();
}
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
        msg.event.time.frames=t; msg.event.body={3,mapURI(nullptr,LV2_MIDI__MidiEvent)};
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
    static_assert(clock_source==171 && host_bpm==172 && clock_monitor==173,"append-only clock");
    fill(arp_on,1);fill(arp_tempo,9);fill(arp_gate,.95);fill(arp_octaves,2);
    fill(host_bpm,60);
    auto monitor=[&](float expected) {
        std::printf("available host %.3f, expected %.3f\n",p[clock_monitor][0],expected);
        check(std::abs(p[clock_monitor][0]-expected)<.001f,"tempo monitor");
        check(p[beats_per_minute][0]==120,"manual BPM overwritten");
    };
    // Default remains Internal. At 120 BPM the second sixteenth starts at 6000.
    send(0x90,45,120);
    tone(render(11500),7550,10600,220);
    monitor(60);
    send(0x80,45,0);render(5000);
    // MOD's dedicated input works without MIDI and without transport rolling.
    fill(mode,3);fill(pitch,45.f/12);fill(env,10);fill(synth_fade,10);fill(clock_source,1);
    auto pluck=[&]() {p[trig][0]=10;process(1);fill(trig,0);};
    pluck();
    tone(render(11999),7500,10600,110);
    fill(host_bpm,120);
    auto faster=render(11500);
    tone(faster,1800,4900,220);
    tone(faster,7600,10400,110);
    fill(host_bpm,97.5f);process(33);monitor(97.5f);
    fill(host_bpm,std::numeric_limits<float>::quiet_NaN());
    pluck();monitor(0);
    tone(render(11500),7500,10600,220);
    // A real, timestamped LV2 object in the same sequence as MIDI.
    auto position=[&](double tempo,int offset,bool withNote,bool asDouble) {
        alignas(8) uint8_t bytes[1024]{};
        LV2_Atom_Forge f;lv2_atom_forge_init(&f,&mapper);
        lv2_atom_forge_set_buffer(&f,bytes,sizeof(bytes));
        LV2_Atom_Forge_Frame seq,obj;
        lv2_atom_forge_sequence_head(&f,&seq,0);
        lv2_atom_forge_frame_time(&f,offset);
        lv2_atom_forge_object(&f,&obj,0,mapURI(nullptr,LV2_TIME__Position));
        lv2_atom_forge_key(&f,mapURI(nullptr,LV2_TIME__speed));
        lv2_atom_forge_float(&f,0.f);
        lv2_atom_forge_key(&f,mapURI(nullptr,LV2_TIME__beatsPerMinute));
        if(asDouble) lv2_atom_forge_double(&f,tempo); else lv2_atom_forge_float(&f,tempo);
        lv2_atom_forge_pop(&f,&obj);
        if(withNote) {
            uint8_t note[3]={0x90,45,120};
            lv2_atom_forge_frame_time(&f,offset+5);
            lv2_atom_forge_atom(&f,3,mapURI(nullptr,LV2_MIDI__MidiEvent));
            lv2_atom_forge_write(&f,note,3);
        }
        lv2_atom_forge_pop(&f,&seq);
        d->connect_port(h,midi,bytes);
        process(128);
        d->connect_port(h,midi,&msg.seq);
    };
    d->connect_port(h,host_bpm,nullptr);
    position(60,63,false,false);monitor(60);
    pluck();tone(render(11500),7500,10600,110);
    fill(mode,0);position(60,30,true,true);monitor(60);
    tone(render(11500),7500,10600,110);
    send(0x80,45,0);render(5000);
    position(91.25,8,false,true);monitor(91.25f);
    position(0,22,false,true);monitor(0);
    fill(mode,1);fill(trig,10);position(60,11,false,false);
    tone(render(11500),7400,10400,110);
    fill(trig,0);render(5000);
    fill(clock_source,0);fill(trig,10);
    tone(render(11500),7400,10400,220);
    fill(trig,0);render(5000);
    // Hz mode is independent of host tempo.
    fill(clock_source,1);fill(arp_sync,0);fill(arp_frequency,8);fill(trig,10);
    tone(render(11500),7400,10400,220);
    d->deactivate(h);
    d->cleanup(h);
    // Fully wet delay, no feedback. Wait out the DSP's rate smoothing before
    // sending a short sine burst. Measure the first echo at two host tempi.
    for (auto bpm : {120.f, 60.f}) {
        h=d->instantiate(d,48000,"./",features);
        check(h,"delay instantiate");
        for (unsigned i=1;i<hb::count;i++) {
            fill(static_cast<Port>(i), i>=mode ? ranges[i-mode].def : 0.f);
            d->connect_port(h,i,p[i]);
        }
        d->connect_port(h,midi,&msg.seq);
        d->activate(h);
        fill(mode,0);fill(env_amp,0);fill(wave1,0);fill(osc2,0);fill(sub,0);
        fill(filter_on,0);fill(release,1);
        fill(clock_source,1);fill(host_bpm,bpm);
        fill(delay_on,1);fill(delay_sync,2);fill(delay_tempo,9);
        fill(delay_feedback,0);fill(delay_dry_wet,1);fill(delay_frequency,500);
        render(192000);
        send(0x90,57,120);render(1800);
        send(0x80,57,0);
        auto echoes=render(23000);
        const int offset=int(48000*60/bpm*1.5/4)-1800;
        double before=energy(echoes,offset-2000,offset-500);
        double echo=energy(echoes,offset+350,offset+1600);
        std::printf("Dotted delay at %.1f BPM, sample %d: silence %.6f echo %.6f\n",bpm,offset+1800,before,echo);
        check(before<.0005 && echo>.001,"host dotted delay");
        d->deactivate(h);
        d->cleanup(h);
    }
    dlclose(so);
    std::puts("PASS Clock: local, MOD input, LV2 Position, MIDI, CV, JT, tempo changes, fallback, Hz and delay");
}
