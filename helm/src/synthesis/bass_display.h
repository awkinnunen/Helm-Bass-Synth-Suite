// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once
#include <algorithm>
#include <cstdint>
#include <cmath>

namespace mopo {
// A completed cycle is read atomically between audio renders. Use the
// phase of the main unison voice to keep the picture still as pitch changes.
struct ScopeCycle {
  static constexpr unsigned bins = 128;
  float data[2][bins]{};
  unsigned page=0, next=0;
  bool ready=false, aligned=false;
  void reset(bool atStart=false) { page=next=0; ready=false; aligned=atStart; }
  void capture(unsigned base, const int* offsets, const mopo_float* signal,
               float scale, int count) {
    for (int i=0; i<count; ++i) {
      const unsigned bin = (base + unsigned(offsets[i])) >> 25;
      // Use the first sample in a bin. Interpolate skipped bins at high pitches.
      if (bin+1 == next) continue;
      if (bin < next) {
        // Toggling monitoring mid-note may leave only the end of a cycle.
        if (aligned) {
          std::fill(data[page]+next, data[page]+bins, data[page][next-1]);
          page ^= 1;
          ready=true;
        }
        aligned=true;
        next=0;
      }
      const float y = float(signal[i])*scale;
      if (bin==next) { data[page][next++]=y; continue; }
      const float start = next ? data[page][next-1] : y;
      const float increment = (y-start)/float(bin+1-next);
      for (unsigned j=next;j<bin;++j) data[page][j]=start+(j-next+1)*increment;
      data[page][bin]=y;
      next=bin+1;
    }
  }
};

// Shared only by the voices of one instrument. No LV2 ports or MIDI messages.
struct BassDisplay {
  bool enabled=false;
  const ScopeCycle* oscillators=nullptr;
  Output* hz=nullptr;
  Output* resonance=nullptr;
  static constexpr unsigned controls=14;
  Output* sources[controls]{};
  static constexpr unsigned path=20+2*ScopeCycle::bins;
  float values[path+2]{};

  template<class Engine>
  void bind(Engine& engine) {
    const char* names[]={
      "amp_envelope_phase","amp_envelope_amp","fil_envelope_phase","fil_envelope_amp",
      "mod_envelope_phase","mod_envelope_amp","mono_lfo_1_phase","mono_lfo_1",
      "mono_lfo_2_phase","mono_lfo_2","poly_lfo_phase","poly_lfo_amp",
      "step_sequencer_step","step_sequencer"
    };
    static_assert(sizeof(names)/sizeof(*names)==controls,"Update web frame layout");
    for(unsigned i=0;i<controls;++i) sources[i]=engine.getModulationSource(names[i]);
  }
  float* read(int voices,float mix,float position,float progress) {
    values[path]=position;
    values[path+1]=progress;
    for(unsigned i=0;i<controls;++i)
      values[i] = sources[i] ? float(sources[i]->buffer[0]) : 0.f;
    values[14]=float(voices);
    values[15]=voices ? float(hz->buffer[0]) : 0.f;
    values[16]=voices ? float(resonance->buffer[0]) : 0.f;
    values[17]=mix;
    for(unsigned j=0;j<2;++j) {
      const bool valid=voices && oscillators && oscillators[j].ready;
      values[18+j]=valid;
      if (valid) {
        const auto& cycle=oscillators[j];
        std::copy_n(cycle.data[1-cycle.page],ScopeCycle::bins,values+20+j*ScopeCycle::bins);
      }
    }
    return values;
  }
};
}
