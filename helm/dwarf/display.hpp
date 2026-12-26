// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once
#include <lv2/atom/forge.h>
#include <lv2/patch/patch.h>

namespace hb {
// One optional patch:Set at 16 Hz. MOD forwards read-only vectors to the
// panel. No GET polling, persistent parameters, worker, strings or heap in run.
struct DisplayOutput {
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
        reset();
    }
    void reset() {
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
    static int byte(float y) {
        return int(128.f+std::max(-127.f,std::min(127.f,127.f*y))+.5f);
    }
    template<class Engine>
    void finish(unsigned n,Engine& engine,const float* l,const float* r,float env) {
        auto& live=engine.liveInput();
        for(unsigned j=0;j<n;++j) {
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
        if(clock>=interval) {
            clock%=interval;
            const bool active=std::max(peakL,peakR)>1.e-6f;
            if(active||sent) {
                // Values 0..21 are the envelope/LFO/step taps, voice count,
                // filter, crossfade, valid cycles and Morph. The next three
                // carry output peaks and the JT envelope. Pack three signed
                // 8-bit samples per integer. MOD formats each element into
                // a 16-byte field. Large floats would truncate the separator.
                int32_t data[137]{};
                if(active) {
                    const auto* v=live.monitor.read(engine.getNumActiveVoices(),
                        live.active?live.mix[0]:1.f,live.morph.position(),live.morph.progress());
                    auto fixed=[](float x){return int32_t(std::max(-200000.f,std::min(200000.f,x))*10000.f);};
                    for(unsigned i=0;i<20;++i)data[i]=fixed(v[i]);
                    data[20]=fixed(v[276]);data[21]=fixed(v[277]);
                    data[22]=fixed(peakL);data[23]=fixed(peakR);data[24]=fixed(env*.1f);
                    const float gain=1.f/std::max(.065f,peakL);
                    auto sample=[&](unsigned i){
                        return byte(i<256 ? v[20+i]*.5f : trace[(cursor+i-256)%80]*gain);
                    };
                    for(unsigned i=0;i<336;i+=3)
                        data[25+i/3]=int32_t(sample(i)|(sample(i+1)<<8)|(sample(i+2)<<16));
                }
                lv2_atom_forge_frame_time(&forge,n-1);
                lv2_atom_forge_object(&forge,&object,0,set);
                lv2_atom_forge_key(&forge,property);
                lv2_atom_forge_urid(&forge,key);
                lv2_atom_forge_key(&forge,value);
                lv2_atom_forge_vector(&forge,sizeof(int32_t),forge.Int,137,data);
                lv2_atom_forge_pop(&forge,&object);
                sent=active;
            }
            peakL=peakR=0;
        }
        lv2_atom_forge_pop(&forge,&sequence);
    }
};
}
