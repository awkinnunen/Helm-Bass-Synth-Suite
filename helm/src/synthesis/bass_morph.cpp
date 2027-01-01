// SPDX-License-Identifier: GPL-3.0-or-later
#include "bass_morph.h"
#include "fixed_point_wave.h"
#include "wt_tables.h"
#include <algorithm>
#include <cmath>

namespace mopo {
namespace {
constexpr int N = BassMorph::N, K = BassMorph::K;
struct Pair {
  float c, s;
  float magnitude() const { return std::sqrt(c*c+s*s); }
};
struct Basis {
  float co[K][N], si[K][N];
  struct Target { Pair bins[K]; float rms; };
  Target targets[FixedPointWaveLookup::kWhiteNoise];
  Pair analyse(const float* samples, int h) const {
    float x=0, y=0;
    for (int j=0;j<N;++j) {
      x += samples[j]*co[h][j];
      y += samples[j]*si[h][j];
    }
    return {x*(2.f/N),y*(2.f/N)};
  }
  Basis() {
    for (int h=0;h<K;++h) for (int j=0;j<N;++j) {
      double angle=(h+1)*j*(2*PI/N);
      co[h][j]=std::cos(angle);
      si[h][j]=std::sin(angle);
    }
    // Read the same tables as Osc 1. This runs once at instantiation.
    for (int w=0;w<FixedPointWaveLookup::kWhiteNoise;++w) {
      const auto* table=FixedPointWave::getBuffer(w,1);
      float values[N], energy=0;
      for (int j=0;j<N;++j) {
        values[j]=table[j*(FixedPointWaveLookup::FIXED_LOOKUP_SIZE/N)];
        energy+=values[j]*values[j];
      }
      targets[w].rms=std::sqrt(energy/N);
      for (int h=0;h<K;++h) targets[w].bins[h]=analyse(values,h);
    }
  }
};
const Basis& basis() { static const Basis b; return b; }
float clip(float x) { return std::max(0.f,std::min(1.f,x)); }
bool differs(const BassMorph::Settings& a,const BassMorph::Settings& b) {
  if (a.mode!=b.mode || a.wave!=b.wave) return true;
  if (a.table!=b.table || a.generation!=b.generation || (a.table>=0 && a.position!=b.position)) return true;
  if (a.mode==BassMorph::Waveform) return a.phase!=b.phase;
  return a.split!=b.split || a.partials!=b.partials ||
         a.balance!=b.balance || a.tilt!=b.tilt;
}
}

BassMorph::BassMorph() { (void)basis(); }
void BassMorph::reset() {
  settings_={};
  active_=captured_=false;
  pluck();
}

void BassMorph::configure(const Settings& s,float rate) {
  if (!s.mode) {
    if (enabled()) reset();
    return;
  }
  rate_=rate;
  smoothing_=1.f-std::exp(-1.f/(.003f*rate));
  step_=s.duration>0 ? 1000.f/(rate*s.duration) : 1.f;
  if (captured_ && differs(s,settings_)) dirty_=true;
  settings_=s;
}

void BassMorph::pluck() {
  head_=written_=delay_=0;
  progress_=level_=0;
  position_=settings_.start;
  locked_=false;
  if (!settings_.freeze) {
    captured_=ready_=busy_=switching_=dirty_=false;
    budget_=0;
  }
}

void BassMorph::capture(float period) {
  if (!(period>=8 && period<=Ring-3 && written_>=period+2)) return;
  auto past=[&](float back) {
    int i=int(back);
    float v=ring_[(head_-1-i)&(Ring-1)];
    return v+(back-i)*(ring_[(head_-2-i)&(Ring-1)]-v);
  };
  // Close the seam and remove DC before normalizing the single cycle.
  float slope=(past(0)-past(period))/N, mean=0, energy=0;
  for (int j=0;j<N;++j) {
    cycle_[j]=past(period*(1-j*(1.f/N)))-slope*j;
    mean+=cycle_[j];
  }
  mean/=N;
  for (auto& x:cycle_) { x-=mean; energy+=x*x; }
  if (energy<N*1.e-8f) {
    // Limit silent-input retries even for hosts supplying tiny buffers.
    delay_=std::lround(.002f*rate_);
    return;
  }
  gain_=std::min(48.f,std::sqrt(N/energy));
  captured_=dirty_=true;
}

void BassMorph::beginTable() {
  dirty_=false;
  building_=settings_;
  Table& dest=tables_[1-current_];
  dest.wave=building_.mode==Waveform;
  dest.bins=dest.wave ? N/2 : building_.partials;
  dest.offset=0;
  const auto& target=basis().targets[building_.wave];
  // Capture the manual WT position only when building a new Morph target.
  // Continuous LFO movement never triggers repeated harmonic analysis.
  if (building_.table>=0) {
    const float p=building_.position*7.f;
    const int k=std::min(6,int(p));
    const auto& band=wt::band(building_.table,0);
    float sum=0;
    for(int j=0;j<N;++j) {
      const float a=band[k][2*j], b=band[k+1][2*j];
      wtCycle_[j]=(a+(p-k)*(b-a))*(1.f/32768.f);
      sum+=wtCycle_[j]*wtCycle_[j];
    }
    wtRms_=std::sqrt(sum/N);
  }
  if (dest.wave) {
    // Match the fundamental phases before the user adds a rotation.
    Pair b=basis().analyse(cycle_,0), t=target.bins[0];
    float rms=target.rms;
    if (building_.table>=0) { t=basis().analyse(wtCycle_,0); rms=wtRms_; }
    double angle=std::atan2(b.s,b.c)-std::atan2(t.s,t.c);
    double turns=angle/(2*PI)+building_.phase/360.;
    dest.offset=static_cast<unsigned>(std::llround(turns*4294967296.));
    float scale=gain_*rms;
    for (int j=0;j<N;++j) dest.bass[j]=cycle_[j]*scale;
    finishTable();
  } else {
    std::fill_n(dest.bass,N,0.f);
    std::fill_n(dest.delta,N,0.f);
    bin_=budget_=0;
    busy_=true;
  }
}

void BassMorph::buildPartial() {
  auto& dest=tables_[1-current_];
  const auto& math=basis();
  const auto& target=math.targets[building_.wave];
  const int h=bin_++;
  Pair bass=math.analyse(cycle_,h), synth=target.bins[h];
  float rms=target.rms;
  if (building_.table>=0) { synth=math.analyse(wtCycle_,h); rms=wtRms_; }
  float b=bass.magnitude(), s=synth.magnitude();
  // Shared phase keeps opposing partials from cancelling halfway through.
  Pair phase=s>.0001f ? Pair{synth.c/s,synth.s/s} :
             b>.000001f ? Pair{bass.c/b,bass.s/b} : Pair{0,1};
  float balance=building_.balance;
  float shape=1.f-std::max(0.f,(h&1) ? -balance : balance);
  shape*=std::pow(float(h+1),building_.tilt/6.0206f);
  float begin=shape*b*gain_*rms;
  float delta=h<building_.split ? 0.f : shape*s-begin;
  for (int j=0;j<N;++j) {
    const float v=phase.c*math.co[h][j]+phase.s*math.si[h][j];
    dest.bass[j]+=v*begin;
    dest.delta[j]+=v*delta;
  }
  if (bin_==dest.bins) finishTable();
}

void BassMorph::setBandwidth() {
  int bins=tables_[current_].bins;
  if (switching_) bins=std::max(bins,tables_[1-current_].bins);
  cutoff_=bins*(20.f/4294967296.f);
}
void BassMorph::finishTable() {
  auto& dest=tables_[1-current_];
  // One common peak trim preserves the relationship between endpoints.
  float peak=2.f;
  for (int j=0;j<N;++j) {
    peak=std::max(peak,std::abs(dest.bass[j]));
    if (!dest.wave) peak=std::max(peak,std::abs(dest.bass[j]+dest.delta[j]));
  }
  float scale=2.f/peak;
  for (int j=0;j<N;++j) {
    dest.bass[j]*=scale;
    dest.delta[j]*=scale;
  }
  dest.bass[N]=dest.bass[0];
  dest.delta[N]=dest.delta[0];
  busy_=false;
  if (ready_) { switching_=true; change_=0; }
  else { current_=1-current_; ready_=true; }
  setBandwidth();
}

void BassMorph::prepare(const float* input,const float* env,unsigned n,float pitch) {
  // Do not swap a table until all voices have finished the previous block.
  if (switching_ && change_>=1) {
    current_=1-current_;
    switching_=false;
    setBandwidth();
  }
  bool valid=pitch>.1f;
  if (valid && !locked_) {
    delay_=std::lround(settings_.delay*.001f*rate_);
    progress_=0;
    position_=settings_.start;
  }
  locked_=valid;
  if (valid && !captured_ && !delay_ && input) {
    float key=12*(pitch-settings_.octave);
    capture(rate_/440.f*std::exp2((69.f-key)/12.f));
  }
  if (dirty_ && !busy_ && !switching_) beginTable();
  if (busy_) {
    // Bound work per audio block, including fragmented trigger/CV blocks.
    budget_+=n;
    while (busy_ && budget_>=8) { budget_-=8; buildPartial(); }
  }
  changing_=switching_;
  active_=ready_;
  for (unsigned j=0;j<n;++j) {
    if (!captured_ && input) {
      float x=input[j];
      ring_[head_]=std::isfinite(x) ? std::max(-2.f,std::min(x,2.f)) : 0;
      head_=(head_+1)&(Ring-1);
      written_=std::min(written_+1,int(Ring));
      if (delay_>0) --delay_;
    }
    if (!ready_) continue;
    if (switching_) {
      change_=std::min(1.f,change_+250.f/rate_);
      transition_[j]=change_;
    }
    if (valid) {
      level_=std::min(1.f,level_+500.f/rate_);
      progress_=std::min(1.f,progress_+step_);
      float u=progress_, c=settings_.curve;
      u+=c*u*(1-u);
      float envV=env && std::isfinite(env[j]) ? clip(env[j]*.1f) : 0;
      float goal=settings_.start+(settings_.end-settings_.start)*u + settings_.envelope*envV;
      if (level_<=500.f/rate_) position_=clip(goal);
      position_+=smoothing_*(clip(goal)-position_);
    }
    mix_[j]=level_;
    amounts_[j]=position_;
  }
}
}
