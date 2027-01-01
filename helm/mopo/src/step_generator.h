/* Copyright 2013-2017 Matt Tytel
 *
 * mopo is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * mopo is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with mopo.  If not, see <http://www.gnu.org/licenses/>.
 */

#pragma once
#ifndef STEP_GENERATOR_H
#define STEP_GENERATOR_H

#include "processor.h"
#include <cstdint>

#define DEFAULT_MAX_STEPS 128

namespace mopo {

  class StepGenerator : public Processor {
    public:
      enum Inputs {
        kFrequency,
        kNumSteps,
        kReset,
        kSteps,
        kNumInputs
      };

      enum Outputs {
        kValue,
        kStep,
        kNumOutputs
      };

      StepGenerator(int max_steps = DEFAULT_MAX_STEPS);

      virtual Processor* clone() const override {
        return new StepGenerator(*this);
      }

      void process() override;
      void correctToTime(mopo_float samples);

      // A set bit selects the live sample instead of that step's stored
      // value. Hold it until the next edge, including a one-step pattern.
      void setFollowMask(uint32_t mask) {
        if (mask != follow_mask_) latched_step_ = -1;
        follow_mask_ = mask;
      }
      void setFollowSample(mopo_float sample) { follow_sample_ = sample; }
      mopo_float phase() const { return offset_; }
      bool edge() const { return step_edge_; }

    protected:
      uint32_t follow_mask_ = 0;
      int latched_step_ = -1;
      mopo_float follow_sample_ = 0, latched_ = 0;
      bool step_edge_ = false;
      unsigned int max_steps_;
      mopo_float offset_;
      unsigned int current_step_;
  };
} // namespace mopo

#endif // STEP_GENERATOR_H
