// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once
#include "common.h"
#include <algorithm>
#include <cmath>
#include <cstring>

namespace mopo {
// Shared control ramps are evaluated once per render segment and read by all
// voices. Channel convention is M=(L+R)/2, S=(R-L)/2.
struct StereoMix {
  enum { Osc1, Osc2, Sub, Noise, Bass, Spread, Arp, Width, Ping, Level, Low, Count };
  struct Ramp {
    double last=0, step=0, begin=0;
    double get(int i) const { return begin+i*step; }
    bool running() const { return last!=0 || begin!=0; }
    void set(double target,int n,double limit,bool first) {
      begin=first ? target : last;
      double delta=target-begin;
      last=std::abs(delta)<=limit*n ? target : begin+std::copysign(limit*n,delta);
      step=(last-begin)/n;
    }
  } r[Count];
  int wtBank[2]={-1,-1};
  Ramp wtPos[2]; // frame number, shared by every voice
  bool first=true, voices=false, spread=false, effect=false, arpOn=false;
  float previous[Count]{};
  bool steady=false;
  int tail=0;
  double lowHz=0, b0=1, a1=0, a2=0;
  void prepare(const float* values,int n,double rate,bool arp) {
    if(steady && arp==arpOn && !std::memcmp(values,previous,sizeof(previous)))return;
    std::copy_n(values,Count,previous);
    arpOn=arp;
    steady=true;
    double limit=1.0/(rate*.004);
    bool active=false;
    for(int k=0;k<Low;++k) {
      double value=std::max(k<=Bass || k==Arp ? -1. : 0.,
                            std::min(k==Width ? 2. : 1.,values[k]*(k==Level ? 1. : .01)));
      if(k==Arp && !arp)value=0;
      r[k].set(value,n,limit,first);
      steady &= r[k].step==0.;
      if(k<=Spread)active |= r[k].running();
    }
    const double hz=values[Low];
    r[Low].set(hz>0 ? 1. : 0.,n,limit,first);
    if(hz>0 && hz!=lowHz) {
      lowHz=hz;
      const double k=std::tan(3.141592653589793*hz/rate);
      b0=1./(1.+std::sqrt(2.)*k+k*k);
      a1=2.*(k*k-1.)*b0;
      a2=(1.-std::sqrt(2.)*k+k*k)*b0;
    }
    first=false;
    spread=r[Spread].running();
    if(active)tail=int(rate*.04);
    else tail=std::max(0,tail-n);
    steady &= r[Low].step==0. && (active || tail==0);
    voices=active||tail;
    effect=voices||r[Arp].running()||r[Ping].running();
  }
};
}
