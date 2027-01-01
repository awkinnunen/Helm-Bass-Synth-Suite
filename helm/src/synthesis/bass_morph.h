// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once
#include <cstdint>

namespace mopo {

// One capture per monophonic JT input, shared by all oscillator clones.
// The wrapper prepares up to 64 samples before rendering each Live block.
class BassMorph {
 public:
  enum { N = 128, K = 32, Ring = 16384 };
  enum Mode { Off, Waveform, Harmonic };
  struct Settings {
    int mode, wave, octave;
    int table=-1;
    unsigned generation=0;
    float position=0;
    bool freeze;
    float delay, start, end, duration, curve, envelope, phase;
    int split, partials;
    float balance, tilt;
  };
  explicit BassMorph();
  void reset();
  void configure(const Settings& settings, float rate);
  void pluck();
  bool enabled() const { return settings_.mode != Off; }
  void prepare(const float* input, const float* env, unsigned n, float pitch);
  float position() const { return captured_ ? position_*100.f : -1.f; }
  float progress() const { return progress_; }
  bool playing() const { return active_; }

  // At extreme transpositions let Helm's band-limited wave take over before
  // a table can fold back. Includes unison detuning and arp pitch changes.
  float bandwidth(int increment) const {
    float x = 10.f - float(increment) * cutoff_;
    return x <= 0 ? 0 : x >= 1 ? 1 : x;
  }
  inline double sample(unsigned phase, int i, double original, float safe) const {
    const float weight = mix_[i]*safe;
    if (weight <= 0) return original;
    const auto& a = tables_[current_];
    float result = a.at(phase, amounts_[i], original);
    if (changing_) {
      float b = tables_[1-current_].at(phase, amounts_[i], original);
      result += (b-result)*transition_[i];
    }
    return original + (result-original)*weight;
  }

 private:
  struct Table {
    float bass[N+1], delta[N+1];
    bool wave;
    unsigned offset;
    int bins;
    float at(unsigned phase, float t, float original) const {
      phase += offset;
      unsigned j = phase >> 25;
      float f = float(phase & 0x1ffffffu) * (1.f / 33554432.f);
      float v = bass[j] + f*(bass[j+1]-bass[j]);
      if (wave) return v + t*(original-v);
      return v + t*(delta[j] + f*(delta[j+1]-delta[j]));
    }
  };
  void capture(float period);
  void beginTable();
  void buildPartial();
  void finishTable();
  void setBandwidth();

  float wtCycle_[N]{}, wtRms_=0;
  Settings settings_{}, building_{};
  Table tables_[2]{};
  float ring_[Ring]{}, cycle_[N]{};
  float amounts_[64]{}, mix_[64]{}, transition_[64]{};
  float rate_=48000, gain_=0, position_=0, progress_=0, cutoff_=0;
  float change_=0, level_=0, step_=0, smoothing_=0;
  int written_=0, head_=0, delay_=0, bin_=0, current_=0, budget_=0;
  bool captured_=false, ready_=false, dirty_=false, busy_=false;
  bool switching_=false, changing_=false, active_=false, locked_=false;
};
}
