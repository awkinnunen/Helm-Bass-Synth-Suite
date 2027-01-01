// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once
#include <lv2/atom/forge.h>
#include <lv2/patch/patch.h>

#if defined(__linux__) && defined(__aarch64__) && !defined(HELM_BASS_SYNC_DISPLAY)
#define HELM_BASS_ASYNC_DISPLAY
#include <arm_neon.h>
#endif
#ifdef HELM_BASS_ASYNC_DISPLAY
#include <errno.h>
#include <pthread.h>
#include <semaphore.h>
#endif

namespace hb {
// A job is an immutable copy of the active voice taps and trace. The worker
// never holds engine, port, forge or host pointers. Both paths use one codec.
struct DisplayJob {
    float taps[278],trace[80],peakL,peakR,env;
};
struct DisplayResult { int32_t data[137]; };
struct DisplayState {};
static inline bool display_compute(DisplayState*,const DisplayJob* job,DisplayResult* out,bool) {
    auto* data=out->data;
    const auto* v=job->taps;
    auto fixed=[](float x){return int32_t(std::max(-200000.f,std::min(200000.f,x))*10000.f);};
    for(unsigned i=0;i<20;++i)data[i]=fixed(v[i]);
    data[20]=fixed(v[276]);data[21]=fixed(v[277]);
    data[22]=fixed(job->peakL);data[23]=fixed(job->peakR);data[24]=fixed(job->env*.1f);
    const float gain=1.f/std::max(.065f,job->peakL);
    auto sample=[&](unsigned i){
        const float y=i<256 ? v[20+i]*.5f : job->trace[i-256]*gain;
        return int(128.f+std::max(-127.f,std::min(127.f,127.f*y))+.5f);
    };
    // MOD uses a 16-byte field. Pack three samples in each integer.
    for(unsigned i=0;i<336;i+=3)
        data[25+i/3]=int32_t(sample(i)|(sample(i+1)<<8)|(sample(i+2)<<16));
    return true;
}
#ifdef HELM_BASS_ASYNC_DISPLAY
enum { DISPLAY_SLOTS=4 };
#include "display_queue.h"
#endif

// One optional patch:Set at 16 Hz. LV2 atom writes stay in run().
struct DisplayOutput {
#ifdef HELM_BASS_ASYNC_DISPLAY
    DisplayQueue queue{};
    bool threaded=false;
    ~DisplayOutput() { if(threaded)display_stop(&queue); }
#endif
    LV2_Atom_Forge forge{};
    LV2_Atom_Forge_Frame sequence{}, object{};
    LV2_URID set, property, value, key;
    unsigned clock=0, interval=3000, stride=24, cursor=0, skip=0;
    float peakL=0,peakR=0, trace[80]{};
    bool sent=false;
    void prepare(const LV2_URID_Map& ids,double rate) {
        auto map=ids;
        lv2_atom_forge_init(&forge,&map);
        set=ids.map(ids.handle,LV2_PATCH__Set);
        property=ids.map(ids.handle,LV2_PATCH__property);
        value=ids.map(ids.handle,LV2_PATCH__value);
        key=ids.map(ids.handle,"urn:helm-bass:mod-dwarf:live-fast#graphs");
        interval=unsigned(rate/16+.5);
        stride=unsigned(rate/2000+.5);
#ifdef HELM_BASS_ASYNC_DISPLAY
        threaded=display_start(&queue);
#endif
        reset();
    }
    void reset() {
#ifdef HELM_BASS_ASYNC_DISPLAY
        if(threaded)display_cancel(&queue);
#endif
        clock=interval;skip=cursor=0;peakL=peakR=0;sent=false;
        std::fill_n(trace,80,0.f);
    }
    bool begin(void* output) {
        if(!output)return false;
        auto* seq=static_cast<LV2_Atom_Sequence*>(output);
        const uint32_t capacity=seq->atom.size;
        if(capacity<sizeof(seq->body))return false;
        lv2_atom_forge_set_buffer(&forge,reinterpret_cast<uint8_t*>(seq),capacity+sizeof(LV2_Atom));
        lv2_atom_forge_sequence_head(&forge,&sequence,0);
        if(capacity>=640)return true;
        lv2_atom_forge_pop(&forge,&sequence);
        return false;
    }
    void emit(unsigned n,const DisplayResult& result) {
        lv2_atom_forge_frame_time(&forge,n-1);
        lv2_atom_forge_object(&forge,&object,0,set);
        lv2_atom_forge_key(&forge,property);
        lv2_atom_forge_urid(&forge,key);
        lv2_atom_forge_key(&forge,value);
        lv2_atom_forge_vector(&forge,sizeof(int32_t),forge.Int,137,result.data);
        lv2_atom_forge_pop(&forge,&object);
    }
    template<class Engine>
    void finish(unsigned n,Engine& engine,const float* l,const float* r,float env) {
        unsigned j=0;
#if defined(HELM_BASS_ASYNC_DISPLAY) && defined(__aarch64__)
        if(n>=4) {
            float32x4_t a=vdupq_n_f32(peakL),b=vdupq_n_f32(peakR);
            for(;j<=n-4;j+=4) {
                a=vmaxnmq_f32(a,vabsq_f32(vld1q_f32(l+j)));
                b=vmaxnmq_f32(b,vabsq_f32(vld1q_f32(r+j)));
            }
            peakL=vmaxvq_f32(a);peakR=vmaxvq_f32(b);
        }
#endif
        for(;j<n;++j) {
            peakL=std::max(peakL,std::abs(l[j]));
            peakR=std::max(peakR,std::abs(r[j]));
        }
        while(skip<n) {
            trace[cursor]=l[skip];
            if(++cursor==80)cursor=0;
            skip+=stride;
        }
        skip-=n;
        clock+=n;
        DisplayResult frame;
        bool ready=false;
#ifdef HELM_BASS_ASYNC_DISPLAY
        if(threaded&&sent)ready=display_latest(&queue,&frame);
#endif
        if(clock>=interval) {
            clock%=interval;
            if(std::max(peakL,peakR)>1.e-6f) {
                DisplayJob local;
                DisplayJob* job=&local;
#ifdef HELM_BASS_ASYNC_DISPLAY
                if(threaded)job=display_reserve(&queue);
#endif
                if(job) {
                    auto& live=engine.liveInput();
                    const auto* v=live.monitor.read(engine.getNumActiveVoices(),
                        live.active?live.mix[0]:1.f,live.morph.position(),live.morph.progress());
                    std::copy_n(v,278,job->taps);
                    std::copy_n(trace+cursor,80-cursor,job->trace);
                    std::copy_n(trace,cursor,job->trace+80-cursor);
                    job->peakL=peakL;job->peakR=peakR;job->env=env;
#ifdef HELM_BASS_ASYNC_DISPLAY
                    if(threaded)display_commit(&queue,true);
                    else
#endif
                    ready=display_compute(nullptr,job,&frame,false);
                    sent=true;
                }
            } else if(sent) {
                // A late worker reply must never relight a silent display.
#ifdef HELM_BASS_ASYNC_DISPLAY
                if(threaded)display_cancel(&queue);
#endif
                frame={};ready=true;sent=false;
            }
            peakL=peakR=0;
        }
        if(ready)emit(n,frame);
        lv2_atom_forge_pop(&forge,&sequence);
    }
};
}
