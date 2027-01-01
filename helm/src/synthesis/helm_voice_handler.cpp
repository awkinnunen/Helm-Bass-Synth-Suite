/* Copyright 2013-2017 Matt Tytel
 *
 * helm is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * helm is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with helm.  If not, see <http://www.gnu.org/licenses/>.
 */

#include "helm_voice_handler.h"

#include "fixed_point_oscillator.h"
#include "gate.h"
#include "ladder_filter.h"
#include "noise_oscillator.h"
#include "resonance_cancel.h"
#include "helm_lfo.h"
#include "helm_oscillators.h"
#include "trigger_random.h"
#include "value_switch.h"

#include <sstream>

#define PITCH_MOD_RANGE 12
#define MIN_GAIN_DB -24.0
#define MAX_GAIN_DB 24.0

#define MAX_FEEDBACK_SAMPLES 8000

#ifndef HELM_POOL_SIZE
#define HELM_POOL_SIZE MAX_POLYPHONY
#endif

namespace mopo {

  namespace {
    struct FormantValues {
      StaticValue<cr::Value> gain;
      StaticValue<cr::Value> resonance;
      StaticValue<cr::Value> midi_cutoff;
    };

    static const StaticValue<cr::Value> formant_filter_types[NUM_FORMANTS] = {
      {BiquadFilter::kGainedBandPass},
      {BiquadFilter::kGainedBandPass},
      {BiquadFilter::kGainedBandPass},
      {BiquadFilter::kGainedBandPass}
    };

    static const StaticValue<Value> formant_a_decibels(-4.0f);
    static const StaticValue<Value> formant_e_decibels(-2.0f);
    static const StaticValue<Value> formant_i_decibels(-2.0f);
    static const StaticValue<Value> formant_o_decibels(-4.0f);
    static const StaticValue<Value> formant_u_decibels(-2.0f);

    static const FormantValues formant_a[NUM_FORMANTS] = {
      {{24}, {10}, {75.7552343327}},
      {{18}, {12}, {84.5454706023}},
      {{17}, {16}, {100.08500317}},
      {{16}, {16}, {101.645729657}},
    };

    static const FormantValues formant_e[NUM_FORMANTS] = {
      {{24}, {10}, {67.349957715}},
      {{10}, {12}, {92.39951181}},
      {{12}, {16}, {99.7552343327}},
      {{10}, {16}, {103.349957715}},
    };

    static const FormantValues formant_i[NUM_FORMANTS] = {
      {{24}, {13}, {61.7825925179}},
      {{9}, {12}, {94.049554095}},
      {{6}, {16}, {101.03821678}},
      {{4}, {16}, {103.618371471}},
    };

    static const FormantValues formant_o[NUM_FORMANTS] = {
      {{24}, {11}, {67.349957715}},
      {{14}, {12}, {79.349957715}},
      {{12}, {16}, {99.7552343327}},
      {{12}, {16}, {101.03821678}},
    };

    static const FormantValues formant_u[NUM_FORMANTS] = {
      {{24}, {11}, {65.0382167797}},
      {{4}, {12}, {74.3695077237}},
      {{7}, {16}, {100.408607741}},
      {{10}, {16}, {101.645729657}},
    };
  } // namespace

  // The host updates two values per MIDI channel. Read the selected pair
  // once per segment instead of running 32 Value processors. The readouts
  // can be cleared on idle without clearing the stored wheel positions.
  class ChannelWheels final : public Processor {
   public:
    ChannelWheels(const mopo_float* pitch, const mopo_float* mod)
        : Processor(1, 2, true), pitch_(pitch), mod_(mod) {}
    Processor* clone() const override { return new ChannelWheels(*this); }
    void process() override {
      const int channel = utils::iclamp(static_cast<int>(input()->at(0)), 0, NUM_MIDI_CHANNELS - 1);
      output(0)->buffer[0] = pitch_[channel];
      output(1)->buffer[0] = mod_[channel];
    }
   private:
    const mopo_float* pitch_;
    const mopo_float* mod_;
  };

  // One dot product per destination per control block. Poly LFO and
  // envelope signals are read here inside each voice, never from a GUI tap.
  class BassMatrix final : public Processor {
   public:
    enum Destination { Cut, Resonance, Pitch, Cross };
    explicit BassMatrix(const BassFrame* f) : Processor(5,4,true), frame(f) {}
    Processor* clone() const override { return new BassMatrix(*this); }
    void process() override {
      for (int d=0; d<4; ++d) {
        mopo_float delta=0;
        if (frame->routed)
          for (int s=0; s<5; ++s) delta += input(s)->at(0)*frame->depth[5*d+s];
        output(d)->buffer[0]=delta;
      }
    }
   private:
    const BassFrame* frame;
  };

  class BassModulated final : public Processor {
   public:
    BassModulated(Output* base, Output* delta, mopo_float low, mopo_float high)
        : Processor(2,1,true), lo(low), hi(high) {
      plug(base,0);
      plug(delta,1);
    }
    Processor* clone() const override { return new BassModulated(*this); }
    void process() override {
      const auto d=input(1)->at(0);
      const auto base=input(0)->at(0);
      output()->buffer[0]=d ? utils::clamp(base+d,lo,hi) : base;
    }
   private:
    const mopo_float lo,hi;
  };

  // Restart only the cutoff modulation on the current JT voice. The ordinary
  // Envelope::trigger also emits a reset event, so do not call it at lock.
  class LiveFilterEnvelope final : public Envelope {
   public:
    explicit LiveFilterEnvelope(const BassFrame* f) : frame(f) {}
    Processor* clone() const override { return new LiveFilterEnvelope(*this); }
    void process() override {
      const auto* event = input(kTrigger)->source;
      if (event->triggered) {
        sounding = event->trigger_value == kVoiceOn || event->trigger_value == kVoiceReset;
        if (sounding) attackId = frame->attackId;
        if (!sounding && remaining) current_value_ = last;
        remaining = 0;
      } else if (frame->active && frame->filterLock && sounding && attackId == frame->attackId) {
        previous = state_;
        level = current_value_;
        state_ = kAttacking;
        current_value_ = 0;
        duration = remaining = std::max(1,int(sample_rate_ * .003));
      }
      Envelope::process();
      if (remaining > 0) {
        const auto nextState = state_;
        const auto nextLevel = current_value_;
        const auto fresh = output(kValue)->buffer[0];
        const auto phase = output(kPhase)->buffer[0];
        state_ = previous;
        current_value_ = level;
        Envelope::process();
        const auto original = output(kValue)->buffer[0];
        previous = state_;
        level = current_value_;
        state_ = nextState;
        current_value_ = nextLevel;
        remaining = std::max(0,remaining-int(samples_to_process_));
        double f = 1. - double(remaining)/duration;
        f *= f*(3.-2.*f);
        output(kValue)->buffer[0] = original+(fresh-original)*f;
        output(kPhase)->buffer[0] = phase;
      }
      last = output(kValue)->buffer[0];
    }
   private:
    const BassFrame* frame;
    unsigned attackId = 0;
    bool sounding = false;
    int duration = 0, remaining = 0;
    mopo_float level = 0, last = 0;
    State previous = kReleasing;
  };

  // Route the second channel independently when Stutter is bypassed.
  class StutterRouter final : public BypassRouter {
    public:
      explicit StutterRouter(const bool* active) : BypassRouter(kNumInputs+1), stereo(active) {}
      Processor* clone() const override { return new StutterRouter(*this); }
      void process() override {
        if(input(kOn)->at(0)) ProcessorRouter::process();
        else {
          utils::copyBuffer(output()->buffer,input(kAudio)->source->buffer,buffer_size_);
          if(*stereo)utils::copyBuffer(output(1)->buffer,input(kNumInputs)->source->buffer,buffer_size_);
        }
      }
    private:
      const bool* stereo;
  };

  // The left and right sources share the same phases, noise samples, control
  // signals and envelopes. A centred patch uses only the original mono path.
  class SourceMix final : public Processor {
    public:
      explicit SourceMix(const StereoMix* mixer) : Processor(4,2), mix(mixer) {}
      Processor* clone() const override { return new SourceMix(*this); }
      void process() override {
        const auto* osc=input(0)->source->buffer;
        const auto* sub=input(1)->source->buffer;
        const auto* noise=input(2)->source->buffer;
        auto* mid=output(0)->buffer;
        if(!mix->voices) {
          for(int i=0;i<buffer_size_;++i)mid[i]=osc[i]+sub[i]+noise[i];
          return;
        }
        auto* side=output(1)->buffer;
        for(int i=0;i<buffer_size_;++i) {
          const double p=.5*mix->r[StereoMix::Sub].get(i), q=.5*mix->r[StereoMix::Noise].get(i);
          mid[i]=osc[i]+(1-std::abs(p))*sub[i]+(1-std::abs(q))*noise[i];
          side[i]=input(3)->at(i)+p*sub[i]+q*noise[i];
        }
      }
    private:
      const StereoMix* mix;
  };

  // Inject the physical bass after oscillator feedback and before the filter.
  class BassSource final : public Processor {
    public:
      explicit BassSource(const BassFrame* ref,bool side=false) : Processor(2,1), frame(ref), side_(side) {}
      Processor* clone() const override { return new BassSource(*this); }
      void process() override {
        if (input(1)->source->triggered) {
          length = frame->active && frame->repeated ?
              std::max(1,int(sample_rate_ * 0.001500)) : 0;
          remaining = length;
        }
        const auto& pan=frame->stereo.r[StereoMix::Bass];
        const auto& level=frame->stereo.r[StereoMix::Level];
        if(!remaining && frame->active && !side_ && !pan.running() && level.begin==1 && level.last==1) {
          const auto* src=input(0)->source->buffer;
          for(int i=0;i<buffer_size_;++i)output()->buffer[i]=frame->audio[i]+frame->mix[i]*src[i];
          return;
        }
        for(int i=0;i<getBufferSize();++i) {
          const auto osc = getInputSample(0,i);
          if(frame->active && i<64) {
            double p=.5*pan.get(i);
            double gain=level.get(i)*(side_?p:1.-std::abs(p));
            output()->buffer[i] = gain*frame->audio[i] + frame->mix[i]*osc;
          } else output()->buffer[i]=osc;
          if (remaining > 0) {
            const float p = 1.f - float(--remaining)/length;
            output()->buffer[i] *= p*p*(3.f-2.f*p);
          }
        }
      }
    private:
      const BassFrame* frame;
      const bool side_;
      int length=0, remaining=0;
  };

  HelmVoiceHandler::HelmVoiceHandler(Output* beats_per_second) :
      ProcessorRouter(VoiceHandler::kNumInputs, 0), VoiceHandler(HELM_POOL_SIZE),
      beats_per_second_(beats_per_second) {
    output_ = new Multiply();
    registerOutput(output_->output());
    diff_=new Multiply();
    sideChannel=registerOutput(diff_->output());
  }

  void HelmVoiceHandler::init() {
    auto* wheels = new ChannelWheels(pitch_wheel_amounts_, mod_wheel_amounts_);
    wheels->plug(channel());
    getMonoRouter()->addProcessor(wheels);
    mod_sources_["pitch_wheel"] = wheels->output(0);
    mod_sources_["mod_wheel"] = wheels->output(1);

    // Create all synthesizer voice components.
    createArticulation(note(), last_note(), velocity(), voice_event());
    createModulators(amplitude_envelope_->output(Envelope::kFinished));
    matrix_=new BassMatrix(&live);
    matrix_->plug(input(1)->source,0);
    matrix_->plug(input(2)->source,1);
    matrix_->plug(mod_sources_.at("poly_lfo"),2);
    matrix_->plug(mod_sources_.at("mod_envelope"),3);
    matrix_->plug(input(3)->source,4);
    addProcessor(matrix_);
    createOscillators(current_frequency_->output(),
                      amplitude_envelope_->output(Envelope::kFinished));
    auto* bass_source = new BassSource(&live);
    bass_source->plug(osc_feedback_->output(0), 0);
    bass_source->plug(amplitude_envelope_->output(Envelope::kFinished), 1);
    addProcessor(bass_source);
    side_input_ = new BassSource(&live,true);
    side_input_->plug(side_feedback_,0);
    side_input_->plug(amplitude_envelope_->output(Envelope::kFinished),1);
    addProcessor(side_input_);
    stereo_processors_[1]=side_input_;
    createFilter(bass_source->output(0), note_from_center_->output(),
                 amplitude_envelope_->output(Envelope::kFinished));

    Value* aftertouch_value = new cr::Value();
    aftertouch_value->plug(aftertouch());

    addProcessor(aftertouch_value);
    mod_sources_["aftertouch"] = aftertouch_value->output();

    output_->plug(formant_container_, 0);
    output_->plug(amplitude_, 1);

    addProcessor(output_);
    auto* diff=diff_;
    diff->plug(side_out_,0);
    diff->plug(amplitude_,1);
    addProcessor(diff);
    stereo_processors_[4]=diff;

    setVoiceKiller(amplitude_->output());

    HelmModule::init();
    // LV2 does not consume desktop modulation readouts.
  }

  void HelmVoiceHandler::createOscillators(Output* midi, Output* reset) {
    // Pitch bend.
    Output* pitch_bend_range = createPolyModControl("pitch_bend_range", true);
    cr::Multiply* pitch_bend = new cr::Multiply();
    pitch_bend->plug(mod_sources_.at("pitch_wheel"), 0);
    pitch_bend->plug(pitch_bend_range, 1);
    auto* vibrato = new BassModulated(midi, matrix_->output(BassMatrix::Pitch), -24, 151);
    addProcessor(vibrato);
    cr::Add* bent_midi = new cr::Add();
    bent_midi->plug(vibrato, 0);
    bent_midi->plug(pitch_bend, 1);

    addProcessor(pitch_bend);
    addProcessor(bent_midi);

    // Oscillator 1.
    HelmOscillators* oscillators = new HelmOscillators();
    oscillators->mixer=&live.stereo;
    oscillators->setMorph(&live.morph);
    oscillators->setMonitor(&live.monitor);
    Output* oscillator1_waveform = createPolyModControl("osc_1_waveform", true);
    Output* oscillator1_transpose = createPolyModControl("osc_1_transpose", true);
    Output* oscillator1_tune = createPolyModControl("osc_1_tune", true);
    Output* oscillator1_unison_voices = createPolyModControl("osc_1_unison_voices", true);
    Output* oscillator1_unison_detune = createPolyModControl("osc_1_unison_detune", true);
    Value* oscillator1_unison_harmonize = createBaseControl("unison_1_harmonize");

    cr::Add* oscillator1_transposed = new cr::Add();
    oscillator1_transposed->plug(bent_midi, 0);
    oscillator1_transposed->plug(oscillator1_transpose, 1);
    cr::Add* oscillator1_midi = new cr::Add();
    oscillator1_midi->plug(oscillator1_transposed, 0);
    oscillator1_midi->plug(oscillator1_tune, 1);

    cr::MidiScale* oscillator1_frequency = new cr::MidiScale();
    oscillator1_frequency->plug(oscillator1_midi);
    cr::FrequencyToPhase* oscillator1_phase_inc = new cr::FrequencyToPhase();
    oscillator1_phase_inc->plug(oscillator1_frequency);

    LinearSmoothBuffer* oscillator1_phase_inc_smooth = new LinearSmoothBuffer();
    oscillator1_phase_inc_smooth->plug(oscillator1_phase_inc, LinearSmoothBuffer::kValue);
    oscillator1_phase_inc_smooth->plug(reset, LinearSmoothBuffer::kTrigger);

    oscillators->plug(oscillator1_waveform, HelmOscillators::kOscillator1Waveform);
    oscillators->plug(reset, HelmOscillators::kReset);
    oscillators->plug(oscillator1_phase_inc_smooth, HelmOscillators::kOscillator1PhaseInc);
    oscillators->plug(oscillator1_unison_detune, HelmOscillators::kUnisonDetune1);
    oscillators->plug(oscillator1_unison_voices, HelmOscillators::kUnisonVoices1);
    oscillators->plug(oscillator1_unison_harmonize, HelmOscillators::kHarmonize1);

    Output* cross_mod = createPolyModControl("cross_modulation", true);
    auto* cross = new BassModulated(cross_mod,matrix_->output(BassMatrix::Cross),0,.5);
    addProcessor(cross);
    oscillators->plug(cross, HelmOscillators::kCrossMod);

    addProcessor(oscillator1_transposed);
    addProcessor(oscillator1_midi);
    addProcessor(oscillator1_frequency);
    addProcessor(oscillator1_phase_inc);
    addProcessor(oscillator1_phase_inc_smooth);
    addProcessor(oscillators);

    // Oscillator 2.
    Output* oscillator2_waveform = createPolyModControl("osc_2_waveform", true);
    Output* oscillator2_transpose = createPolyModControl("osc_2_transpose", true);
    Output* oscillator2_tune = createPolyModControl("osc_2_tune", true);
    Output* oscillator2_unison_voices = createPolyModControl("osc_2_unison_voices", true);
    Output* oscillator2_unison_detune = createPolyModControl("osc_2_unison_detune", true);
    Value* oscillator2_unison_harmonize = createBaseControl("unison_2_harmonize");

    cr::Add* oscillator2_transposed = new cr::Add();
    oscillator2_transposed->plug(bent_midi, 0);
    oscillator2_transposed->plug(oscillator2_transpose, 1);
    cr::Add* oscillator2_midi = new cr::Add();
    oscillator2_midi->plug(oscillator2_transposed, 0);
    oscillator2_midi->plug(oscillator2_tune, 1);

    cr::MidiScale* oscillator2_frequency = new cr::MidiScale();
    oscillator2_frequency->plug(oscillator2_midi);
    cr::FrequencyToPhase* oscillator2_phase_inc = new cr::FrequencyToPhase();
    oscillator2_phase_inc->plug(oscillator2_frequency);

    LinearSmoothBuffer* oscillator2_phase_inc_smooth = new LinearSmoothBuffer();
    oscillator2_phase_inc_smooth->plug(oscillator2_phase_inc, LinearSmoothBuffer::kValue);
    oscillator2_phase_inc_smooth->plug(reset, LinearSmoothBuffer::kTrigger);

    oscillators->plug(oscillator2_waveform, HelmOscillators::kOscillator2Waveform);
    oscillators->plug(oscillator2_phase_inc_smooth, HelmOscillators::kOscillator2PhaseInc);
    oscillators->plug(oscillator2_unison_detune, HelmOscillators::kUnisonDetune2);
    oscillators->plug(oscillator2_unison_voices, HelmOscillators::kUnisonVoices2);
    oscillators->plug(oscillator2_unison_harmonize, HelmOscillators::kHarmonize2);

    addProcessor(oscillator2_transposed);
    addProcessor(oscillator2_midi);
    addProcessor(oscillator2_frequency);
    addProcessor(oscillator2_phase_inc);
    addProcessor(oscillator2_phase_inc_smooth);

    // Oscillator mix.
    Output* osc_1_amplitude = createPolyModControl("osc_1_volume", true);
    LinearSmoothBuffer* smooth_osc_1_amp = new LinearSmoothBuffer();
    smooth_osc_1_amp->plug(osc_1_amplitude, LinearSmoothBuffer::kValue);
    smooth_osc_1_amp->plug(reset, LinearSmoothBuffer::kTrigger);
    oscillators->plug(smooth_osc_1_amp, HelmOscillators::kOscillator1Amplitude);

    Output* osc_2_amplitude = createPolyModControl("osc_2_volume", true);
    LinearSmoothBuffer* smooth_osc_2_amp = new LinearSmoothBuffer();
    smooth_osc_2_amp->plug(osc_2_amplitude, LinearSmoothBuffer::kValue);
    smooth_osc_2_amp->plug(reset, LinearSmoothBuffer::kTrigger);
    oscillators->plug(smooth_osc_2_amp, HelmOscillators::kOscillator2Amplitude);

    addProcessor(smooth_osc_1_amp);
    addProcessor(smooth_osc_2_amp);

    // Sub Oscillator.
    cr::Add* sub_midi = new cr::Add();
    static const StaticValue<cr::Value> sub_transpose(-2 * NOTES_PER_OCTAVE);
    Value* sub_octave = createBaseControl("sub_octave");

    sub_midi->plug(bent_midi, 0);
    sub_midi->plug(&sub_transpose, 1);

    cr::MidiScale* sub_frequency = new cr::MidiScale();
    sub_frequency->plug(sub_midi);
    cr::FrequencyToPhase* sub_phase_inc = new cr::FrequencyToPhase();
    sub_phase_inc->plug(sub_frequency);

    Output* sub_waveform = createPolyModControl("sub_waveform", true);
    Output* sub_shuffle = createPolyModControl("sub_shuffle", true);
    Output* sub_volume = createPolyModControl("sub_volume", true);
    LinearSmoothBuffer* smooth_sub_volume = new LinearSmoothBuffer();
    smooth_sub_volume->plug(sub_volume, LinearSmoothBuffer::kValue);
    smooth_sub_volume->plug(reset, LinearSmoothBuffer::kTrigger);

    FixedPointOscillator* sub_oscillator = new FixedPointOscillator();
    sub_oscillator->plug(sub_phase_inc, FixedPointOscillator::kPhaseInc);
    sub_oscillator->plug(sub_shuffle, FixedPointOscillator::kShuffle);
    sub_oscillator->plug(sub_waveform, FixedPointOscillator::kWaveform);
    sub_oscillator->plug(reset, FixedPointOscillator::kReset);
    sub_oscillator->plug(sub_octave, FixedPointOscillator::kLowOctave);
    sub_oscillator->plug(smooth_sub_volume, FixedPointOscillator::kAmplitude);

    addProcessor(sub_midi);
    addProcessor(sub_frequency);
    addProcessor(sub_phase_inc);
    addProcessor(sub_oscillator);
    addProcessor(smooth_sub_volume);

    // Noise Oscillator.
    Output* noise_volume = createPolyModControl("noise_volume", true);
    NoiseOscillator* noise_oscillator = new NoiseOscillator();
    noise_oscillator->plug(reset, NoiseOscillator::kReset);
    noise_oscillator->plug(noise_volume, NoiseOscillator::kAmplitude);

    addProcessor(noise_oscillator);

    auto* oscillator_noise_sum = new SourceMix(&live.stereo);
    oscillator_noise_sum->plug(oscillators, 0);
    oscillator_noise_sum->plug(sub_oscillator, 1);
    oscillator_noise_sum->plug(noise_oscillator, 2);
    oscillator_noise_sum->plug(oscillators->output(1), 3);
    addProcessor(oscillator_noise_sum);

    // Oscillator feedback.
    Output* osc_feedback_transpose = createPolyModControl("osc_feedback_transpose", true);
    Output* osc_feedback_amount = createPolyModControl("osc_feedback_amount", true);
    Output* osc_feedback_tune = createPolyModControl("osc_feedback_tune", true);

    cr::Add* osc_feedback_transposed = new cr::Add();
    osc_feedback_transposed->plug(bent_midi, 0);
    osc_feedback_transposed->plug(osc_feedback_transpose, 1);

    cr::Add* osc_feedback_midi = new cr::Add();
    osc_feedback_midi->plug(osc_feedback_transposed, 0);
    osc_feedback_midi->plug(osc_feedback_tune, 1);

    cr::MidiScale* osc_feedback_frequency = new cr::MidiScale();
    osc_feedback_frequency->plug(osc_feedback_midi);

    cr::FrequencyToSamples* osc_feedback_samples = new cr::FrequencyToSamples();
    osc_feedback_samples->plug(osc_feedback_frequency);

    LinearSmoothBuffer* osc_feedback_samples_audio = new LinearSmoothBuffer();
    osc_feedback_samples_audio->plug(osc_feedback_samples, LinearSmoothBuffer::kValue);
    osc_feedback_samples_audio->plug(reset, LinearSmoothBuffer::kTrigger);
    addProcessor(osc_feedback_transposed);
    addProcessor(osc_feedback_midi);
    addProcessor(osc_feedback_frequency);
    addProcessor(osc_feedback_samples);
    addProcessor(osc_feedback_samples_audio);

    cr::Clamp* osc_feedback_amount_clamped = new cr::Clamp();
    osc_feedback_amount_clamped->plug(osc_feedback_amount);

    LinearSmoothBuffer* osc_feedback_amount_audio = new LinearSmoothBuffer();
    osc_feedback_amount_audio->plug(osc_feedback_amount_clamped, LinearSmoothBuffer::kValue);
    osc_feedback_amount_audio->plug(reset, LinearSmoothBuffer::kTrigger);

    osc_feedback_ = new SimpleDelay(MAX_FEEDBACK_SAMPLES);
    osc_feedback_->plug(oscillator_noise_sum, SimpleDelay::kAudio);
    osc_feedback_->plug(osc_feedback_samples_audio, SimpleDelay::kSampleDelay);
    osc_feedback_->plug(osc_feedback_amount_audio, SimpleDelay::kFeedback);
    osc_feedback_->plug(reset, SimpleDelay::kReset);

    addProcessor(osc_feedback_);
    side_feedback_=new SimpleDelay(MAX_FEEDBACK_SAMPLES);
    side_feedback_->plug(oscillator_noise_sum->output(1),SimpleDelay::kAudio);
    side_feedback_->plug(osc_feedback_samples_audio,SimpleDelay::kSampleDelay);
    side_feedback_->plug(osc_feedback_amount_audio,SimpleDelay::kFeedback);
    side_feedback_->plug(reset,SimpleDelay::kReset);
    addProcessor(side_feedback_);
    stereo_processors_[0]=side_feedback_;
    addProcessor(osc_feedback_amount_clamped);
    addProcessor(osc_feedback_amount_audio);
  }

  void HelmVoiceHandler::createModulators(Output* reset) {
    // Poly LFO.
    Output* lfo_waveform = createPolyModControl("poly_lfo_waveform", true);
    Output* lfo_free_frequency = createMonoModControl("poly_lfo_frequency", true);
    Output* lfo_free_amplitude = createPolyModControl("poly_lfo_amplitude", true);
    Output* lfo_frequency = createTempoSyncSwitch("poly_lfo", lfo_free_frequency->owner,
                                                  beats_per_second_, false);
    poly_lfo_ = new HelmLfo();
    poly_lfo_->plug(reset, HelmLfo::kReset);
    poly_lfo_->plug(lfo_waveform, HelmLfo::kWaveform);
    poly_lfo_->plug(lfo_frequency, HelmLfo::kFrequency);

    cr::Multiply* scaled_lfo = new cr::Multiply();
    scaled_lfo->plug(poly_lfo_, 0);
    scaled_lfo->plug(lfo_free_amplitude, 1);

    addProcessor(poly_lfo_);
    addProcessor(scaled_lfo);
    mod_sources_["poly_lfo"] = scaled_lfo->output();
    mod_sources_["poly_lfo_amp"] = registerOutput(scaled_lfo->output());
    mod_sources_["poly_lfo_phase"] = registerOutput(poly_lfo_->output(Oscillator::kPhase));

    // Extra Envelope.
    Output* mod_attack = createPolyModControl("mod_attack", true);
    Output* mod_decay = createPolyModControl("mod_decay", true);
    Output* mod_sustain = createPolyModControl("mod_sustain", true);
    Output* mod_release = createPolyModControl("mod_release", true);

    extra_envelope_ = new Envelope();
    extra_envelope_->plug(mod_attack, Envelope::kAttack);
    extra_envelope_->plug(mod_decay, Envelope::kDecay);
    extra_envelope_->plug(mod_sustain, Envelope::kSustain);
    extra_envelope_->plug(mod_release, Envelope::kRelease);
    extra_envelope_->plug(env_trigger_, Envelope::kTrigger);

    addProcessor(extra_envelope_);
    mod_sources_["mod_envelope"] = extra_envelope_->output();
    mod_sources_["mod_envelope_amp"] = registerOutput(extra_envelope_->output(Envelope::kValue));
    mod_sources_["mod_envelope_phase"] = registerOutput(extra_envelope_->output(Envelope::kPhase));

    // Random Modulation
    TriggerRandom* random_mod = new TriggerRandom();
    random_mod->plug(reset);
    addProcessor(random_mod);
    mod_sources_["random"] = random_mod->output();
  }

  void HelmVoiceHandler::createFilter(
      Output* audio, Output* keytrack, Output* reset) {
    // Filter envelope.
    Output* filter_attack = createPolyModControl("fil_attack", true);
    Output* filter_decay = createPolyModControl("fil_decay", true);
    Output* filter_sustain = createPolyModControl("fil_sustain", true);
    Output* filter_release = createPolyModControl("fil_release", true);

    filter_envelope_ = new LiveFilterEnvelope(&live);
    filter_envelope_->plug(filter_attack, Envelope::kAttack);
    filter_envelope_->plug(filter_decay, Envelope::kDecay);
    filter_envelope_->plug(filter_sustain, Envelope::kSustain);
    filter_envelope_->plug(filter_release, Envelope::kRelease);
    filter_envelope_->plug(env_trigger_, Envelope::kTrigger);

    Output* filter_envelope_depth = createPolyModControl("fil_env_depth", true);
    cr::Multiply* scaled_envelope = new cr::Multiply();
    scaled_envelope->plug(filter_envelope_, 0);
    scaled_envelope->plug(filter_envelope_depth, 1);

    addProcessor(filter_envelope_);
    addProcessor(scaled_envelope);

    // Filter.
    Output* keytrack_amount = createPolyModControl("keytrack", true);
    cr::Multiply* current_keytrack = new cr::Multiply();
    current_keytrack->plug(keytrack, 0);
    current_keytrack->plug(keytrack_amount, 1);

    Output* base_cutoff = createPolyModControl("cutoff", true, true);
    cr::Add* keytracked_cutoff = new cr::Add();
    auto* swept = new BassModulated(base_cutoff,matrix_->output(BassMatrix::Cut),0,127);
    addProcessor(swept);
    keytracked_cutoff->plug(swept, 0);
    keytracked_cutoff->plug(current_keytrack, 1);

    cr::Add* midi_cutoff = new cr::Add();
    midi_cutoff->plug(keytracked_cutoff, 0);
    midi_cutoff->plug(scaled_envelope, 1);

    cr::MidiScale* frequency_cutoff = new cr::MidiScale();
    frequency_cutoff->plug(midi_cutoff);

    auto* q = new BassModulated(createPolyModControl("resonance", true),
                                matrix_->output(BassMatrix::Resonance),0,1);
    addProcessor(q);
    Output* resonance = q->output();
    // Read after processing the last voice, as with the three envelope outputs.
    live.monitor.hz = frequency_cutoff->output();
    live.monitor.resonance = resonance;
    cr::ResonanceScale* scaled_resonance = new cr::ResonanceScale();
    scaled_resonance->plug(resonance);

    static const StaticValue<cr::Value> min_db(MIN_GAIN_DB);
    static const StaticValue<cr::Value> max_db(MAX_GAIN_DB);
    cr::Interpolate* decibels = new cr::Interpolate();
    decibels->plug(&min_db, cr::Interpolate::kFrom);
    decibels->plug(&max_db, cr::Interpolate::kTo);
    decibels->plug(resonance, cr::Interpolate::kFractional);
    cr::MagnitudeScale* final_gain = new cr::MagnitudeScale();
    final_gain->plug(decibels);

    Value* filter_style = createBaseControl("filter_style");
    Value* filter_shelf = createBaseControl("filter_shelf");
    Value* filter_on = createBaseControl("filter_on");
    Output* filter_drive = createPolyModControl("filter_drive", true);
    Output* filter_blend = createPolyModControl("filter_blend", true);
    cr::MagnitudeScale* drive_magnitude = new cr::MagnitudeScale();
    drive_magnitude->plug(filter_drive);

    /*
    LadderFilter* ladder_filter = new LadderFilter();
    ladder_filter->plug(audio, LadderFilter::kAudio);
    ladder_filter->plug(reset, LadderFilter::kReset);
    ladder_filter->plug(scaled_resonance, LadderFilter::kResonance);
    ladder_filter->plug(frequency_cutoff, LadderFilter::kCutoff);
    ladder_filter->plug(drive_magnitude, LadderFilter::kDrive);
    addProcessor(ladder_filter);
     */

    StateVariableFilter* filter = new StateVariableFilter();
    filter->plug(filter_on, StateVariableFilter::kOn);
    filter->plug(filter_style, StateVariableFilter::kStyle);
    filter->plug(filter_shelf, StateVariableFilter::kShelfChoice);
    filter->plug(audio, StateVariableFilter::kAudio);
    filter->plug(filter_blend, StateVariableFilter::kPassBlend);
    filter->plug(reset, StateVariableFilter::kReset);
    filter->plug(frequency_cutoff, StateVariableFilter::kCutoff);
    filter->plug(scaled_resonance, StateVariableFilter::kResonance);
    filter->plug(final_gain, StateVariableFilter::kGain);
    filter->plug(drive_magnitude, StateVariableFilter::kDrive);

    addProcessor(current_keytrack);
    addProcessor(keytracked_cutoff);
    addProcessor(midi_cutoff);
    addProcessor(scaled_resonance);
    addProcessor(decibels);
    addProcessor(final_gain);
    addProcessor(frequency_cutoff);
    addProcessor(filter);
    auto* side_filter=new StateVariableFilter();
    for(unsigned i=0;i<StateVariableFilter::kNumInputs;++i)
      side_filter->plug(i==StateVariableFilter::kAudio ? side_input_->output() : filter->input(i)->source,i);
    addProcessor(side_filter);
    stereo_processors_[2]=side_filter;

    addProcessor(drive_magnitude);

    mod_sources_["fil_envelope"] = filter_envelope_->output();
    mod_sources_["fil_envelope_amp"] = registerOutput(filter_envelope_->output(Envelope::kValue));
    mod_sources_["fil_envelope_phase"] = registerOutput(filter_envelope_->output(Envelope::kPhase));

    // Stutter.
    auto* stutter_container = new StutterRouter(&live.stereo.voices);
    addProcessor(stutter_container);

    ValueSwitch* stutter_on = createBaseSwitchControl("stutter_on");
    stutter_container->plug(stutter_on, BypassRouter::kOn);
    stutter_container->plug(filter, BypassRouter::kAudio);
    stutter_container->plug(side_filter,BypassRouter::kNumInputs);

    Stutter* stutter = new Stutter(STUTTER_MAX_SAMPLES, &live.stutterEpoch, &live.stereo.voices);
    Output* stutter_free_frequency = createMonoModControl("stutter_frequency", true);
    Output* stutter_frequency = createTempoSyncSwitch("stutter", stutter_free_frequency->owner,
                                                      beats_per_second_, false, stutter_on);
    Output* resample_free_frequency = createMonoModControl("stutter_resample_frequency", true);
    Output* resample_frequency = createTempoSyncSwitch("stutter_resample",
                                                       resample_free_frequency->owner,
                                                       beats_per_second_, false, stutter_on);

    Output* stutter_softness = createPolyModControl("stutter_softness", true);

    stutter_container->addProcessor(stutter);
    stutter_container->registerOutput(stutter->output());

    stutter->plug(filter, Stutter::kAudio);
    stutter->plug(stutter_frequency, Stutter::kStutterFrequency);
    stutter->plug(resample_frequency, Stutter::kResampleFrequency);
    stutter->plug(stutter_softness, Stutter::kWindowSoftness);
    stutter->plug(reset, Stutter::kReset);

    stutter->plug(side_filter,Stutter::kSide);
    stutter_container->registerOutput(stutter->output(1));

    // Formant Filter.
    formant_container_ = new BypassRouter();
    addProcessor(formant_container_);

    ValueSwitch* formant_on = createBaseSwitchControl("formant_on");
    formant_container_->plug(formant_on->output(ValueSwitch::kValue), BypassRouter::kOn);
    formant_container_->plug(stutter_container, BypassRouter::kAudio);

    formant_filter_ = new FormantManager(NUM_FORMANTS);
    formant_filter_->plug(stutter_container, FormantManager::kAudio);
    formant_filter_->plug(reset, FormantManager::kReset);

    auto* vowels=new BypassRouter();
    vowels->plug(formant_on->output(ValueSwitch::kValue),BypassRouter::kOn);
    vowels->plug(stutter_container->output(1),BypassRouter::kAudio);
    auto* side_vowels=new FormantManager(NUM_FORMANTS);
    side_vowels->plug(stutter_container->output(1),FormantManager::kAudio);
    side_vowels->plug(reset,FormantManager::kReset);
    Output* formant_x = createPolyModControl("formant_x", true);
    Output* formant_y = createPolyModControl("formant_y", true);

    for (int i = 0; i < NUM_FORMANTS; ++i) {
      BilinearInterpolate* formant_gain = new BilinearInterpolate();
      formant_gain->setControlRate();
      BilinearInterpolate* formant_q = new BilinearInterpolate();
      formant_q->setControlRate();
      BilinearInterpolate* formant_midi = new BilinearInterpolate();
      formant_midi->setControlRate();

      formant_gain->plug(&formant_a[i].gain, BilinearInterpolate::kTopLeft);
      formant_gain->plug(&formant_o[i].gain, BilinearInterpolate::kTopRight);
      formant_gain->plug(&formant_i[i].gain, BilinearInterpolate::kBottomLeft);
      formant_gain->plug(&formant_e[i].gain, BilinearInterpolate::kBottomRight);

      formant_q->plug(&formant_a[i].resonance, BilinearInterpolate::kTopLeft);
      formant_q->plug(&formant_o[i].resonance, BilinearInterpolate::kTopRight);
      formant_q->plug(&formant_i[i].resonance, BilinearInterpolate::kBottomLeft);
      formant_q->plug(&formant_e[i].resonance, BilinearInterpolate::kBottomRight);

      formant_midi->plug(&formant_a[i].midi_cutoff, BilinearInterpolate::kTopLeft);
      formant_midi->plug(&formant_o[i].midi_cutoff, BilinearInterpolate::kTopRight);
      formant_midi->plug(&formant_i[i].midi_cutoff, BilinearInterpolate::kBottomLeft);
      formant_midi->plug(&formant_e[i].midi_cutoff, BilinearInterpolate::kBottomRight);

      formant_gain->plug(formant_x, BilinearInterpolate::kXPosition);
      formant_q->plug(formant_x, BilinearInterpolate::kXPosition);
      formant_midi->plug(formant_x, BilinearInterpolate::kXPosition);

      formant_gain->plug(formant_y, BilinearInterpolate::kYPosition);
      formant_q->plug(formant_y, BilinearInterpolate::kYPosition);
      formant_midi->plug(formant_y, BilinearInterpolate::kYPosition);

      cr::MagnitudeScale* formant_magnitude = new cr::MagnitudeScale();
      formant_magnitude->plug(formant_gain);

      cr::MidiScale* formant_frequency = new cr::MidiScale();
      formant_frequency->plug(formant_midi);

      formant_filter_->getFormant(i)->plug(&formant_filter_types[i], BiquadFilter::kType);
      formant_filter_->getFormant(i)->plug(formant_magnitude, BiquadFilter::kGain);
      formant_filter_->getFormant(i)->plug(formant_q, BiquadFilter::kResonance);
      formant_filter_->getFormant(i)->plug(formant_frequency, BiquadFilter::kCutoff);

      auto* band=side_vowels->getFormant(i);
      band->plug(&formant_filter_types[i],BiquadFilter::kType);
      band->plug(formant_magnitude,BiquadFilter::kGain);
      band->plug(formant_q,BiquadFilter::kResonance);
      band->plug(formant_frequency,BiquadFilter::kCutoff);
      addProcessor(formant_gain);
      addProcessor(formant_magnitude);
      addProcessor(formant_q);
      addProcessor(formant_midi);
      addProcessor(formant_frequency);

      formant_on->addProcessor(formant_gain);
      formant_on->addProcessor(formant_magnitude);
      formant_on->addProcessor(formant_q);
      formant_on->addProcessor(formant_midi);
      formant_on->addProcessor(formant_frequency);
    }

    BilinearInterpolate* formant_decibels = new BilinearInterpolate();
    formant_decibels->setControlRate();
    formant_decibels->plug(&formant_a_decibels, BilinearInterpolate::kTopLeft);
    formant_decibels->plug(&formant_o_decibels, BilinearInterpolate::kTopRight);
    formant_decibels->plug(&formant_i_decibels, BilinearInterpolate::kBottomLeft);
    formant_decibels->plug(&formant_e_decibels, BilinearInterpolate::kBottomRight);
    formant_decibels->plug(formant_x, BilinearInterpolate::kXPosition);
    formant_decibels->plug(formant_y, BilinearInterpolate::kYPosition);

    cr::MagnitudeScale* formant_total_gain = new cr::MagnitudeScale();
    formant_total_gain->plug(formant_decibels);

    LinearSmoothBuffer* formant_gain_smooth = new LinearSmoothBuffer();
    formant_gain_smooth->plug(formant_total_gain);

    Multiply* formant_output = new Multiply();
    formant_output->plug(formant_gain_smooth, 0);
    formant_output->plug(formant_filter_, 1);

    formant_container_->addProcessor(formant_decibels);
    formant_container_->addProcessor(formant_total_gain);
    formant_container_->addProcessor(formant_gain_smooth);
    formant_container_->addProcessor(formant_filter_);
    formant_container_->addProcessor(formant_output);
    formant_container_->registerOutput(formant_output->output());
    auto* side_formant_out=new Multiply();
    // Keep the gain smoothing in each bypass router. Referencing the
    // other router's internal processor would pull it ahead of its input.
    auto* sideDb=new BilinearInterpolate();
    sideDb->setControlRate();
    for(int i=0;i<formant_decibels->numInputs();++i) sideDb->plug(formant_decibels->input(i)->source,i);
    auto* sideGain=new cr::MagnitudeScale();
    sideGain->plug(sideDb);
    auto* sideSmooth=new LinearSmoothBuffer();
    sideSmooth->plug(sideGain);
    vowels->addProcessor(sideDb);
    vowels->addProcessor(sideGain);
    vowels->addProcessor(sideSmooth);
    side_formant_out->plug(sideSmooth,0);
    side_formant_out->plug(side_vowels,1);
    vowels->addProcessor(side_vowels);
    vowels->addProcessor(side_formant_out);
    vowels->registerOutput(side_formant_out->output());
    addProcessor(vowels);
    stereo_processors_[3]=side_out_=vowels;
    formant_on->set(formant_on->value());
  }

  void HelmVoiceHandler::createArticulation(
      Output* note, Output* last_note, Output* velocity, Output* trigger) {
    // Legato.
    legato_ = createBaseControl("legato");
    LegatoFilter* legato_filter = new LegatoFilter();
    legato_filter->plug(legato_, LegatoFilter::kLegato);
    legato_filter->plug(trigger, LegatoFilter::kTrigger);

    addProcessor(legato_filter);

    // Amplitude envelope.
    Output* amplitude_attack = createPolyModControl("amp_attack", true);
    Output* amplitude_decay = createPolyModControl("amp_decay", true);
    Output* amplitude_sustain = createPolyModControl("amp_sustain", true);
    Output* amplitude_release = createPolyModControl("amp_release", true);

    amplitude_envelope_ = new Envelope();
    amplitude_envelope_->plug(legato_filter->output(LegatoFilter::kRetrigger),
                              Envelope::kTrigger);
    amplitude_envelope_->plug(amplitude_attack, Envelope::kAttack);
    amplitude_envelope_->plug(amplitude_decay, Envelope::kDecay);
    amplitude_envelope_->plug(amplitude_sustain, Envelope::kSustain);
    amplitude_envelope_->plug(amplitude_release, Envelope::kRelease);
    addProcessor(amplitude_envelope_);

    // Voice and frequency resetting logic.
    TriggerCombiner* note_change_trigger = new TriggerCombiner();
    note_change_trigger->plug(legato_filter->output(LegatoFilter::kRemain), 0);
    note_change_trigger->plug(amplitude_envelope_->output(Envelope::kFinished), 1);

    TriggerWait* note_wait = new TriggerWait();
    Value* current_note = new Value();
    note_wait->plug(note, TriggerWait::kWait);
    note_wait->plug(note_change_trigger, TriggerWait::kTrigger);
    current_note->plug(note_wait);

    static const StaticValue<cr::Value> max_midi_invert(1.0 / (MIDI_SIZE - 1));
    cr::Multiply* note_percentage = new cr::Multiply();
    note_percentage->plug(&max_midi_invert, 0);
    note_percentage->plug(current_note, 1);

    addProcessor(note_change_trigger);
    addProcessor(note_wait);
    addProcessor(current_note);

    // Key tracking.
    static const StaticValue<Value> center_adjust(-MIDI_SIZE / 2);
    note_from_center_ = new cr::Add();
    note_from_center_->plug(&center_adjust, 0);
    note_from_center_->plug(current_note, 1);

    addProcessor(note_from_center_);
    addProcessor(note_percentage);

    // Velocity tracking.
    TriggerWait* velocity_wait = new TriggerWait();
    cr::Value* current_velocity = new cr::Value();
    velocity_wait->plug(velocity, TriggerWait::kWait);
    velocity_wait->plug(note_change_trigger, TriggerWait::kTrigger);
    current_velocity->plug(velocity_wait);

    addProcessor(velocity_wait);
    addProcessor(current_velocity);

    Output* velocity_track_amount = createPolyModControl("velocity_track", true);
    cr::Interpolate* velocity_track_mult = new cr::Interpolate();
    velocity_track_mult->plug(&utils::value_one, Interpolate::kFrom);
    velocity_track_mult->plug(current_velocity, Interpolate::kTo);
    velocity_track_mult->plug(velocity_track_amount, Interpolate::kFractional);
    addProcessor(velocity_track_mult);

    // Current amplitude using envelope and velocity.
    Processor* control_amplitude = new cr::Multiply();
    control_amplitude->plug(amplitude_envelope_->output(Envelope::kValue), 0);
    control_amplitude->plug(velocity_track_mult, 1);

    amplitude_ = new LinearSmoothBuffer();
    amplitude_->plug(control_amplitude, LinearSmoothBuffer::kValue);
    amplitude_->plug(amplitude_envelope_->output(Envelope::kFinished),
                     LinearSmoothBuffer::kTrigger);

    addProcessor(control_amplitude);
    addProcessor(amplitude_);

    // Portamento.
    Output* portamento = createPolyModControl("portamento", true);
    Value* portamento_type = createBaseControl("portamento_type");

    current_frequency_ = new PortamentoSlope();
    current_frequency_->plug(current_note, PortamentoSlope::kTarget);
    current_frequency_->plug(portamento_type, PortamentoSlope::kPortamentoType);
    current_frequency_->plug(note_pressed(), PortamentoSlope::kNoteNumber);
    current_frequency_->plug(portamento, PortamentoSlope::kRunSeconds);
    current_frequency_->plug(note_pressed(), PortamentoSlope::kTriggerJump);
    current_frequency_->plug(last_note, PortamentoSlope::kTriggerStart);

    addProcessor(current_frequency_);

    mod_sources_["amp_envelope"] = amplitude_envelope_->output();
    mod_sources_["amp_envelope_amp"] =
        registerOutput(amplitude_envelope_->output(Envelope::kValue));
    mod_sources_["amp_envelope_phase"] =
        registerOutput(amplitude_envelope_->output(Envelope::kPhase));
    mod_sources_["note"] = note_percentage->output();
    mod_sources_["velocity"] = current_velocity->output();

    // Envelope Trigger.
    TriggerFilter* note_off = new TriggerFilter(kVoiceOff);
    note_off->plug(trigger);
    env_trigger_ = new TriggerCombiner();
    env_trigger_->plug(note_off, 0);
    env_trigger_->plug(amplitude_envelope_->output(Envelope::kFinished), 1);

    addProcessor(note_off);
    addProcessor(env_trigger_);
  }

  void HelmVoiceHandler::process() {
    if(running_side_!=live.stereo.voices) {
      running_side_=live.stereo.voices;
      for(auto* path:stereo_processors_)path->enable(running_side_);
    }
    setLegato(legato_->output()->buffer[0]);
    VoiceHandler::process();
    note_retriggered_.clearTrigger();

    if (getNumActiveVoices() == 0) {
      for (auto& mod_source : mod_sources_)
        mod_source.second->buffer[0] = 0.0;
    }
  }

  void HelmVoiceHandler::noteOn(mopo_float note, mopo_float velocity, int sample, int channel) {
    if (getPressedNotes().size() < polyphony() || legato_->value() == 0.0)
      note_retriggered_.trigger(note, sample);
    VoiceHandler::noteOn(note, velocity, sample, channel);
  }

  VoiceEvent HelmVoiceHandler::noteOff(mopo_float note, int sample) {
    if (getPressedNotes().size() > polyphony() &&
        isNotePlaying(note) &&
        legato_->value() == 0.0)
      note_retriggered_.trigger(note, sample);
    return VoiceHandler::noteOff(note, sample);
  }

  bool HelmVoiceHandler::shouldAccumulate(Output* output) {
    if (output->owner == poly_lfo_ || output->owner == amplitude_envelope_ ||
        output->owner == filter_envelope_ || output->owner == extra_envelope_) {
      return false;
    }
    return VoiceHandler::shouldAccumulate(output);
  }

  void HelmVoiceHandler::setupPolyModulationReadouts() {
    output_map& poly_mods = HelmModule::getPolyModulations();

    for (auto& mod : poly_mods)
      poly_readouts_[mod.first] = registerOutput(mod.second);
  }

  void HelmVoiceHandler::setModWheel(mopo_float value, int channel) {
    MOPO_ASSERT(channel >= 1 && channel <= mopo::NUM_MIDI_CHANNELS);
    mod_wheel_amounts_[channel - 1] = value;
  }

  void HelmVoiceHandler::setPitchWheel(mopo_float value, int channel) {
    MOPO_ASSERT(channel >= 1 && channel <= mopo::NUM_MIDI_CHANNELS);
    pitch_wheel_amounts_[channel - 1] = value;
  }

  output_map& HelmVoiceHandler::getPolyModulations() {
    return poly_readouts_;
  }
} // namespace mopo