// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once
#include "ports.hpp"
#include "step_generator.h"
#include "wave.h"
#include <algorithm>
#include <cmath>
#include <cstdint>

namespace hb {
// Global modulation source within one synth instance. Keep the stream apart
// from voice noise and the two original LFOs, even when no route selects it.
struct Lfo3 {
    uint32_t state=0x9e3779b9u;
    int wave=11, sync=4, division=8;
    bool resetOnNote=true, started=false;
    double phase=0;
    float hz=2, depth=1, old=0, target=0;

    template<class Read>
    void configure(Read read) {
        wave=std::lround(read(mono_lfo_3_waveform));
        depth=read(mono_lfo_3_amplitude);
        sync=std::lround(read(mono_lfo_3_sync));
        division=std::lround(read(mono_lfo_3_tempo));
        hz=read(mono_lfo_3_frequency);
        resetOnNote=read(mono_lfo_3_retrigger)>=.5f;
    }

    float draw() {
        state^=state<<13;
        state^=state>>17;
        state^=state<<5;
        return float(state>>8)*(1.f/8388608.f)-1.f;
    }

    float advance(unsigned frames, double rate, float bpm, int noteOffset,
                  const mopo::StepGenerator& steps) {
        bool jump=false;
        if (sync==4) {
            phase=steps.phase();
            jump=steps.edge();
        } else {
            if (resetOnNote && noteOffset>=0) {
                phase=0;
                jump=true;
                frames-=std::min(frames,unsigned(noteOffset));
            }
            const double modifier=sync==2 ? 2./3. : sync==3 ? 1.5 : 1.;
            const double frequency=sync==0 ? double(hz) : double(bpm)/60.*(1u<<division)/128.*modifier;
            phase+=frames*frequency/rate;
            if (phase>=1.) {
                phase-=std::floor(phase);
                jump=true;
            }
        }
        if (!started) {
            old=draw();
            target=draw();
            started=true;
        } else if (jump) {
            old=target;
            target=draw();
        }
        if (wave<11) return depth*float(mopo::Wave::wave(static_cast<mopo::Wave::Type>(wave),phase));
        if (wave==11) return depth*target;
        return depth*(old+(target-old)*float(.5-.5*std::cos(mopo::PI*phase)));
    }
};

// The fixed reference assumes JT Live, transpose +24, Osc 1 +11 and
// Steps to Pitch +24. Other routings can still use the raw control signal.
struct StaticFollow {
    bool enabled=false;
    int root=0, scale=0;

    template<class Read>
    bool configure(Read read, bool live, mopo::StepGenerator& steps) {
        enabled=live && read(sf_on)>=.5f;
        uint32_t mask=0;
        int newScale=0, newRoot=0;
        if (enabled) {
            const int policy=std::lround(read(sf_policy));
            if (policy==0)
                mask=uint32_t(std::lround(read(sf_mask_lo))) | (uint32_t(std::lround(read(sf_mask_hi)))<<16);
            else if (policy==2) mask=UINT32_MAX;
            if (std::lround(read(shift))==24 && std::lround(read(osc_1_transpose))==11 &&
                read(mx_pitch_steps)==24.f) {
                newScale=std::lround(read(sf_scale));
                newRoot=std::lround(read(sf_root));
            }
        }
        steps.setFollowMask(mask);
        const bool changed=root!=newRoot || scale!=newScale;
        root=newRoot;
        scale=newScale;
        return changed;
    }

    // Only called on edits. Keep the unfiltered values at the host so
    // changing the key, scale or routing is reversible. Ties go down.
    float snap(float value) const {
        if (!scale) return value;
        // Pitch class masks in sf_scale order, with bit zero at the root.
        static constexpr uint16_t masks[] = {
            0xfff, 0xab5, 0x5ad, 0x6ad, 0x5ab, 0xad5, 0x6b5,
            0x56b, 0x9ad, 0xaad, 0x295, 0x4a9, 0x4e9
        };
        const float note=66.f+24.f*value;
        float distance=50.f;
        int best=42;
        for (int n=42; n<=90; ++n) {
            if (!(masks[scale] & (1u<<((n-root)%12)))) continue;
            const float d=std::abs(note-n);
            if (d>=distance) break;
            distance=d;
            best=n;
        }
        return float(best-66)/24.f;
    }
};
}
