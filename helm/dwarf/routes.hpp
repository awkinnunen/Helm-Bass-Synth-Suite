// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once
#include "ports.hpp"
#include "helm_engine.h"
#include "value_switch.h"
#include <cstring>

namespace hb {
// Resolve names once. Each active destination reads at most eight sources.
// No graph edit, map, allocation, or lock when routing changes in run().
struct Routes {
    using Sum = mopo::cr::VariableAdd;
    static constexpr int originalCount=sizeof(routeSources)/sizeof(*routeSources);
    static constexpr int sourceCount=originalCount+1;
    mopo::Output lfo3Signal{1};
    static constexpr int targetCount=sizeof(routeTargets)/sizeof(*routeTargets);
    static constexpr int effectCount=targetCount-(bass_level-osc_1_pan+1);
    static_assert(effectCount==49, "Original route target order");
    static_assert(targetCount==59,"WT destinations follow the mixer");
    unsigned tableSlots=0;
    float tablePosition(int osc, float pos) const {
        for (unsigned bits=tableSlots;bits;bits&=bits-1) {
            const auto& slot=previous[__builtin_ctz(bits)];
            if (slot.target!=targetCount+1+osc) continue;
            const float m=sources[slot.source-1].output->buffer[0];
            if (std::isfinite(m)) pos+=m*slot.depth*.01f;
        }
        return std::max(0.f,std::min(1.f,pos));
    }
    unsigned mixSlots=0;
    // Mixer targets sit after the individual voices. Like global Helm
    // destinations they use the latest voice for polyphonic sources.
    void mixValues(float* v) const {
        for (unsigned bits=mixSlots;bits;bits&=bits-1) {
            const auto& slot=previous[__builtin_ctz(bits)];
            const float m=sources[slot.source-1].output->buffer[0];
            if (std::isfinite(m)) v[slot.target-effectCount-1]+=m*slot.depth*(routeSpans[slot.target-1]*.01f);
        }
    }
    struct Source { const mopo::Output* output; bool perVoice; };
    struct Target {
        mopo::ValueSwitch *global, *local;
        Sum *mono, *poly;
        void apply() {
            const bool usePoly=poly && poly->routes().size;
            global->set(mono->routes().size || usePoly);
            if (local) local->set(usePoly);
        }
        void clear() {
            mono->routes().size=0;
            if (poly) poly->routes().size=0;
        }
    };
    struct Slot { int source=0, target=0; float depth=0; };
    Source sources[sourceCount]{};
    Target targets[targetCount]{};
    Slot previous[routeCount]{};
    mopo::Output envelope{1};
    // Helm's global modulation multipliers run after the voice subgraph.
    // Keep that one-control-block offset, and only copy sources in use.
    mopo::cr::Output held[sourceCount];
    const mopo::Output* actual[sourceCount]{};
    unsigned active=0;
    void finishBlock() {
        for (unsigned bits=active;bits;bits&=bits-1) {
            unsigned s=__builtin_ctz(bits);
            held[s].buffer[0]=actual[s]->buffer[0];
        }
    }
    bool usesEnvelope=false;

    bool bind(mopo::HelmEngine& engine) {
        static_assert(routeCount==Sum::Routing::capacity, "modulation slots");
        static_assert(route_8_depth-route_1_source+1==routeCount*3, "route ports");
        for (int i=0;i<originalCount-1;++i) {
            const auto* out=engine.getModulationSource(routeSources[i]);
            if (!out) return false;
            sources[i]={out, out->owner->isPolyphonic()};
            if (!sources[i].perVoice) {
                actual[i]=out;
                sources[i].output=&held[i];
            }
        }
        sources[originalCount-1]={&envelope,false};
        sources[originalCount]={&lfo3Signal,false};
        for (int i=0;i<effectCount;++i) {
            const char* name=routeTargets[i];
            auto& t=targets[i];
            t.global=engine.getMonoModulationSwitch(name);
            t.local=engine.getPolyModulationSwitch(name);
            t.mono=static_cast<Sum*>(engine.getMonoModulationDestination(name));
            t.poly=static_cast<Sum*>(engine.getPolyModulationDestination(name));
            if (!t.mono || !t.global || bool(t.local)!=bool(t.poly)) return false;
            // Keep feedback / extreme combinations bounded in the native units.
            const auto& limits=mopo::Parameters::getDetails(name);
            // The original engine adds depth before skew, even when a
            // modulation carries a knob past its manual range. Keep a
            // finite span on either side while protecting feedback paths.
            const bool bounded=!std::strcmp(name,"delay_feedback") ||
                !std::strcmp(name,"arp_octaves") || !std::strcmp(name,"arp_pattern") ||
                !std::strcmp(name,"formant_x") || !std::strcmp(name,"formant_y") ||
                !std::strcmp(name,"stutter_frequency") || std::strstr(name,"lfo_1_frequency") ||
                std::strstr(name,"lfo_2_frequency") || !std::strcmp(name,"poly_lfo_frequency");
            const double extra=bounded ? 0. : routeSpans[i];
            t.mono->routes().low=limits.min-extra;
            t.mono->routes().high=limits.max+extra;
            if(t.poly) {
                t.poly->routes().low=-routeSpans[i];
                t.poly->routes().high=routeSpans[i];
                // Order per-voice sources before the destinations that
                // would otherwise read a different voice's scratch buffer.
                // These edges describe scheduling only. The eight signed
                // multipliers below are the sole contribution to the sum.
                t.poly->routes().baseInputs=t.poly->numInputs();
                auto* graph=t.poly->router();
                for (int index : routeOrder) {
                    const auto& source=sources[index];
                    if (!source.perVoice || graph->areOrdered(source.output->owner,t.poly) ||
                        graph->isDownstream(t.poly,source.output->owner)) continue;
                    t.poly->plugNext(source.output);
                }
            }
        }
        return true;
    }

    template<class Read>
    void configure(Read read) {
        Slot slots[routeCount];
        bool dirty=false;
        for (int i=0;i<routeCount;++i) {
            int k=route_1_source+i*3;
            Slot& slot=slots[i];
            slot.source=std::lround(read(Port(k)));
            if (slot.source) {
                slot.target=std::lround(read(Port(k+1)));
                slot.depth=read(Port(k+2));
            }
            const auto& old=previous[i];
            dirty |= slot.source!=old.source || slot.target!=old.target || slot.depth!=old.depth;
        }
        if (!dirty) return;
        for (const auto& old:previous)
            if (old.target && old.target<=effectCount) targets[old.target-1].clear();
        const unsigned enabled=active;
        active=0;
        mixSlots=0;
        tableSlots=0;
        usesEnvelope=false;
        for (const auto& slot:slots) {
            if (!slot.target || !slot.depth) continue;
            const int s=slot.source-1;
            const auto& source=sources[s];
            if (actual[s]) {
                active |= 1U<<s;
                if (!(enabled & (1U<<s))) held[s].buffer[0]=actual[s]->buffer[0];
            }
            usesEnvelope |= source.output==&envelope;
            if (slot.target>targetCount) {
                tableSlots |= 1U<<(&slot-slots);
                continue;
            }
            if (slot.target>effectCount) {
                mixSlots |= 1U<<(&slot-slots);
                continue;
            }
            auto& t=targets[slot.target-1];
            auto& sum=(source.perVoice && t.poly ? t.poly : t.mono)->routes();
            auto& input=sum.entries[sum.size++];
            input.source=source.output;
            input.amount=slot.depth*.01*routeSpans[slot.target-1];
        }
        for (int i=0;i<routeCount;++i) {
            if (previous[i].target && previous[i].target<=effectCount) targets[previous[i].target-1].apply();
            if (slots[i].target!=previous[i].target && slots[i].target && slots[i].target<=effectCount)
                targets[slots[i].target-1].apply();
            previous[i]=slots[i];
        }
    }
};
}
