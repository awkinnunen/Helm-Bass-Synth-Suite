// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once
#include "stereo_mix.h"
#include "delay.h"
#include "dc_filter.h"
#include <vector>

namespace mopo {
// Use the actual note event, including its offset, rather than a second
// free-running clock. Opposite steps exchange left and right.
class ArpPosition final : public Processor {
 public:
  explicit ArpPosition(const StereoMix* m) : Processor(3,2), mix(m) {}
  Processor* clone() const override { return new ArpPosition(*this); }
  void process() override {
    auto* step=input(2)->source;
    auto* mid=output(0)->buffer;
    auto* side=output(1)->buffer;
    auto* mono=input(0)->source->buffer;
    auto* diff=input(1)->source->buffer;
    int n=buffer_size_;
    if(!mix->arpOn)direction=0;
    if(!mix->r[StereoMix::Arp].running() && pan==0) {
      if(step->triggered)direction=step->trigger_value;
      utils::copyBuffer(mid,mono,n);
      if(mix->voices)utils::copyBuffer(side,diff,n);
      else utils::zeroBuffer(side,n);
      return;
    }
    const double limit=1./(.0015*sample_rate_);
    for(int i=0;i<n;++i) {
      if(step->triggered && i==step->trigger_offset) direction=step->trigger_value;
      const double target=direction*mix->r[StereoMix::Arp].get(i);
      pan+=std::max(-limit,std::min(limit,target-pan));
      const double g=1.-.5*std::abs(pan),s=mix->voices?diff[i]:0.;
      mid[i]=g*mono[i]+.5*pan*s;
      side[i]=g*s+.5*pan*mono[i];
    }
  }
 private:
  const StereoMix* mix;
  double direction=0,pan=0;
};

// One common delay. Preserve the original mid line including its feedback,
// fractional read heads and smoothing. The difference line uses the same
// period and a negative feedback sign for alternating echoes.
class StereoDelay final : public Delay {
 public:
  StereoDelay(int size,const StereoMix* m) : Delay(size), mix(m), diff(memory_->getSize()) {
    addInput();
    addOutput();
  }
  Processor* clone() const override { return new StereoDelay(*this); }
  bool active() const { return valid!=0; }
  void process() override {
    double period=current_period_,feedback=current_feedback_,wet=current_wet_,dry=current_dry_;
    Delay::process();
    auto* out=output(1)->buffer;
    const int n=buffer_size_;
    if(!mix->effect && !valid) {
      utils::zeroBuffer(out,n);
      return;
    }
    const double dp=(current_period_-period)/n,df=(current_feedback_-feedback)/n,
                 dw=(current_wet_-wet)/n, dd=(current_dry_-dry)/n;
    const unsigned mask=unsigned(diff.size()-1);
    auto* side=input(Delay::kNumInputs)->source->buffer;
    auto* mono=input(kAudio)->source->buffer;
    double peak=0.;
    for(int i=0;i<n;++i) {
      period+=dp;feedback+=df;wet+=dw;dry+=dd;
      const double ping=mix->r[StereoMix::Ping].get(i);
      const unsigned ago=unsigned(period);
      const double near=ago<=valid?diff[(write-ago)&mask]:0.;
      const double far=ago<valid?diff[(write-ago-1)&mask]:0.;
      const double tap=near+(period-ago)*(far-near);
      diff[write]=float(side[i]-ping*(mono[i]+side[i])+tap*feedback*(1.-2.*ping));
      peak=std::max(peak,std::abs(double(diff[write])));
      write=(write+1)&mask;
      valid=std::min(mask,valid+1);
      out[i]=dry*side[i]+wet*tap;
    }
    if(mix->effect || peak>1e-12) quiet=0;
    else if((quiet+=n)>mask) quiet=valid=0;
  }
 private:
  const StereoMix* mix;
  std::vector<float> diff;
  unsigned valid=0,write=0,quiet=0;
};

// Reverb receives the common mono send. Its stereo return and the direct
// difference signal are width-adjusted together. A 12 dB/octave high pass
// acts on the difference alone, leaving mono playback unchanged.
class StereoMaster final : public Processor {
 public:
  enum Inputs { Left,Right,VoiceSide,EchoSide,DelayOn,ReverbOn,Wet,Volume,NumInputs };
  StereoMaster(const StereoMix* m,const StereoDelay* d) : Processor(NumInputs,2), mix(m), echo(d) {}
  Processor* clone() const override { return new StereoMaster(*this); }
  void process() override {
    const bool delay=input(DelayOn)->at(0)!=0, verb=input(ReverbOn)->at(0)!=0;
    const auto* side=input(delay?EchoSide:VoiceSide)->source->buffer;
    auto* left=output(0)->buffer;
    auto* right=output(1)->buffer;
    const auto* l=input(Left)->source->buffer;
    const auto* r=input(Right)->source->buffer;
    const auto* volume=input(Volume)->source->buffer;
    const double next=verb?std::sqrt(1.-utils::clamp(input(Wet)->at(0),0.,1.)):1.;
    const double inc=(next-dry)/buffer_size_;
    const auto& width=mix->r[StereoMix::Width];
    const auto& low=mix->r[StereoMix::Low];
    const bool echoes=delay && echo->active();
    if(!mix->effect && !hadSide && !echoes && width.begin==1 && width.last==1 && !low.running()) {
      for(int i=0;i<buffer_size_;++i) {
        left[i]=l[i]*volume[i];
        right[i]=r[i]*volume[i];
      }
    } else {
      const double dc=1.-COEFFICIENT_TO_SR_CONSTANT/sample_rate_;
      double peak=0.;
      for(int i=0;i<buffer_size_;++i) {
        double d=side[i]-x1+dc*y1;
        x1=side[i]; y1=d;
        peak=std::max(peak,std::abs(d));
        double mid=.5*(l[i]+r[i]);
        d=.5*(r[i]-l[i])+(verb?dry+i*inc:1.)*d;
        if(low.running()) {
          double hp=mix->b0*d+z1;
          z1=-2.*mix->b0*d-mix->a1*hp+z2;
          z2=mix->b0*d-mix->a2*hp;
          d+=low.get(i)*(hp-d);
        }
        d*=width.get(i);
        left[i]=(mid-d)*volume[i];
        right[i]=(mid+d)*volume[i];
      }
      hadSide=peak>1.e-10;
      if(!hadSide)x1=y1=0.;
      if(!low.running())z1=z2=0.;
    }
    if(verb)dry=next;
  }
 private:
  const StereoMix* mix;
  const StereoDelay* echo;
  bool hadSide=false;
  double x1=0,y1=0,z1=0,z2=0,dry=0;
};
}
