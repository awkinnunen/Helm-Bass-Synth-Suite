// SPDX-License-Identifier: GPL-3.0-or-later
// LV2 adapter for Matt Tytel's Helm engine.
#include "ports.hpp"
#include "helm_engine.h"
#include "helm_voice_handler.h"
#include "routes.hpp"
#include <lv2/core/lv2.h>
#include <lv2/atom/util.h>
#include <lv2/midi/midi.h>
#include <lv2/time/time.h>
#include <lv2/urid/urid.h>
#include <algorithm>
#include <cmath>
#include <cstring>

#ifndef HELM_BASS_WEB
#include "display.hpp"
#include "program_change.hpp"
#include "motion.hpp"
#endif

#ifdef HELM_BASS_WEB
#include "wt_tables.h"
extern "C" float ryPitch(float,float,float);
extern "C" float webLfo3Block(unsigned,double,float,int);
#endif
namespace hb {
static float bounded(float v, float low, float high, float fallback = 0) {
    return std::isfinite(v) ? std::max(low, std::min(v, high)) : fallback;
}

struct Synth {
    void* ports[count]{};
#ifndef HELM_BASS_WEB
    DisplayOutput meter;
    ProgramChange program;
    Lfo3 lfo3;
    StaticFollow follow;
#endif
    const double rate;
    LV2_URID midi_type, atomObject, atomBlank, atomFloat, atomDouble, timePosition, timeBpm, timeFrame, atomLong;
    float positionBpm=0.f;
    float directBpm=0.f;
    bool followHost=false;
    mopo::RenderBlock block;
    mopo::HelmEngine engine;
    Routes routes;
    int wtBank[2]={-1,-1};
    float wtPosition[2]={.5f,.5f};
    static_assert(mono_bass-osc_1_pan+1==mopo::StereoMix::Count,"Mixer port order");
    float mixer[mopo::StereoMix::Count]{};
    bool routesReady=false;
    Synth(const Synth&) = delete;
    Synth& operator=(const Synth&) = delete;
    // Resolve controls at construction. No strings or map lookup in run().
    mopo::control_map bank = engine.getControls();
    mopo::Value *poly = bank.at("polyphony"), *range = bank.at("pitch_bend_range"),
        *vel = bank.at("velocity_track"), *w1 = bank.at("osc_1_waveform"),
        *w2 = bank.at("osc_2_waveform"), *mix = bank.at("osc_2_volume"),
        *det = bank.at("osc_2_tune"),
        *bass = bank.at("sub_volume"), *xmod = bank.at("cross_modulation"),
        *cutoff = bank.at("cutoff"), *resonance = bank.at("resonance"),
        *depth = bank.at("fil_env_depth"), *time = bank.at("fil_decay"),
        *onset = bank.at("amp_attack"), *tail = bank.at("amp_release"),
        *reverb = bank.at("reverb_on"), *wet = bank.at("reverb_dry_wet"),
        *volume = bank.at("volume"), *delaySync = bank.at("delay_sync"),
        *delayTempo = bank.at("delay_tempo");
    mopo::Value *vowels = bank.at("formant_on"), *vowelX = bank.at("formant_x"),
                *vowelY = bank.at("formant_y");
    static constexpr int firstExtra = osc_1_volume;
    mopo::Value* extra[filter_lock - firstExtra]{};
    float previous[filter_lock - firstExtra]{};
    static constexpr int firstMotion = filter_style;
    static constexpr int firstDepth = mx_cut_lfo1;
    static constexpr int numMotion = firstDepth - firstMotion;
    mopo::Value* motion[numMotion]{};
    float cached[numMotion]{};
    bool arpEnabled = false;
    bool pedalDown = false;
    // Keep press order and channel for held MIDI keys across arp changes.
    struct Held { uint8_t note, velocity, channel; };
    Held held[128]{};
    unsigned heldCount=0;
    void forgetKey(uint8_t key) {
        for (unsigned i=0;i<heldCount;++i) {
            if (held[i].note!=key) continue;
            for (unsigned j=i+1;j<heldCount;++j) held[j-1]=held[j];
            --heldCount;
            return;
        }
    }
    float trackedKey = 40.f;
    float tracking = 0.f;
    int source = -1;
    bool high = false;
    int anchor = -1;
    uint32_t remaining = 0;
    float fadePos = 0.f;
    float levelStart = 0.f, levelPhase = 0.f;
    bool valid = false, pendingLock = false;
    uint32_t quiet = 0;
    explicit Synth(double hz, LV2_URID_Map& ids) : rate(hz) {
        auto id=[&](const char* uri) { return ids.map(ids.handle,uri); };
        midi_type=id(LV2_MIDI__MidiEvent);
        atomObject=id(LV2_ATOM__Object);
        atomBlank=id(LV2_ATOM__Blank);
        atomFloat=id(LV2_ATOM__Float);
        atomDouble=id(LV2_ATOM__Double);
        timePosition=id(LV2_TIME__Position);
        timeBpm=id(LV2_TIME__beatsPerMinute);
        timeFrame=id(LV2_TIME__frame);
        atomLong=id(LV2_ATOM__Long);
        engine.setSampleRate(int(hz));
        static_assert(sizeof(extra_names)/sizeof(*extra_names) == filter_lock-firstExtra, "port map");
        for (int i=0; i<filter_lock-firstExtra; ++i) {
            extra[i] = bank.at(extra_names[i]);
            previous[i] = std::numeric_limits<float>::quiet_NaN();
        }
        static_assert(synth_fade==70 && firstMotion==71 && clock_source-firstDepth==20 && clock_source==171, "Fast ABI");
        static_assert(sizeof(motion_ports)/sizeof(*motion_ports) == numMotion, "motion map");
        for (int i=0; i<numMotion; ++i) {
            motion[i] = bank.at(motion_ports[i].name);
            cached[i] = std::numeric_limits<float>::quiet_NaN();
        }
        delaySync->set(0);
        engine.updateAllModulationSwitches();
        routesReady=routes.bind(engine);
        engine.liveInput().monitor.bind(engine);
#ifndef HELM_BASS_WEB
        meter.prepare(ids,rate);
#endif
        // Initialize the DSP graph outside the audio callback.
        // Bind the static graph and precompute control smoothing once.
        block.prepare(int(hz));
        engine.setBufferSize(block.frames, &block);
        engine.process();
    }
    float hostValue(Port id) const {
        const auto& r = ranges[id-mode];
        return ports[id] ? bounded(*static_cast<const float*>(ports[id]),r.lo,r.hi,r.def) : r.def;
    }
    float param(Port id) const {
#ifndef HELM_BASS_WEB
        if (program.overridden[id]) return program.target[id];
#endif
        return hostValue(id);
    }
    float cv(Port id, uint32_t i) const {
        return ports[id] ? bounded(static_cast<const float*>(ports[id])[i],0,10) : 0;
    }
    ~Synth() { engine.destroy(); }
    void reset() {
        heldCount=0;
        pedalDown=false;
        engine.sustainOff();
        engine.allNotesOff();
        for (int c=1; c<=16; ++c) {
            engine.setPitchWheel(0,c);
            engine.setModWheel(0,c);
        }
        high=false;
        anchor=-1;
        remaining=quiet=0;
        valid=false;
        fadePos=levelStart=levelPhase=0;
        pendingLock=false;
        ++engine.liveInput().stutterEpoch;
        engine.liveInput().filterLock=false;
        engine.liveInput().active=false;
        engine.liveInput().morph.reset();
    }
    void configureExtra() {
        for (int index=firstExtra; index<filter_lock; ++index) {
            auto id = static_cast<Port>(index);
            int i = index - firstExtra;
            float v = param(id);
            if (id == osc_2_offset)
                v += std::round(param(octave))*12;
            // Do the conversions only when a control changes.
            if (previous[i] == v)
                continue;
            previous[i] = v;
            switch (id) {
            case osc_1_tune: case osc_feedback_tune: v *= .01f; break;
            case fil_attack: case fil_release: case amp_decay: v = std::sqrt(v * .001f); break;
            case portamento: v = std::log2(v * .001f); break;
            case delay_frequency: v = std::log2(1000.f / v); break;
            case keytrack: tracking = v; break;
            case osc_1_transpose: case osc_2_offset: case osc_feedback_transpose:
            case osc_1_unison_voices: case osc_2_unison_voices: case sub_waveform:
            case unison_1_harmonize: case unison_2_harmonize: case sub_octave:
            case filter_on: case legato: case portamento_type: case distortion_on: case delay_on:
                v = std::round(v);
                break;
            default: break;
            }
            extra[i]->set(v);
        }
    }
    static float validTempo(double bpm) {
        return bpm>=20.0 && bpm<=300.0 ? static_cast<float>(bpm) : 0.f;
    }
    float hostTempo() const { return directBpm ? directBpm : positionBpm; }
    void applyClock() {
        const float tempo = followHost && hostTempo() ? hostTempo() : param(beats_per_minute);
        constexpr int slot=beats_per_minute-firstMotion;
        if (cached[slot]!=tempo) {
            cached[slot]=tempo;
            motion[slot]->set(tempo/60.f);
        }
    }
    // Read only a complete numeric BPM property. A Position update without
    // tempo (e.g. speed or seek alone) leaves the last host tempo intact.
    bool readPosition(const LV2_Atom& atom, float& bpm, int64_t& frame) const {
        bool haveBpm=false;
        if ((atom.type!=atomObject && atom.type!=atomBlank) ||
            atom.size<sizeof(LV2_Atom_Object_Body)) return false;
        const auto* obj=reinterpret_cast<const LV2_Atom_Object*>(&atom);
        if (obj->body.otype!=timePosition) return false;
        const uint8_t* cursor=reinterpret_cast<const uint8_t*>(&obj->body+1);
        size_t left=atom.size-sizeof(obj->body);
        while (left>=sizeof(LV2_Atom_Property_Body)) {
            const auto* prop=reinterpret_cast<const LV2_Atom_Property_Body*>(cursor);
            const auto& value=prop->value;
            if (value.size>left-sizeof(*prop)) break;
            if (prop->key==timeFrame && value.type==atomLong && value.size==sizeof(frame)) {
                std::memcpy(&frame,&value+1,sizeof(frame));
                // Exclude negative pre-roll and out-of-range transport data.
                if (frame<0 || frame>INT64_C(100000000000)) frame=-1;
            }
            if (prop->key==timeBpm) {
                if (value.type==atomFloat && value.size==sizeof(float)) {
                    float data;
                    std::memcpy(&data,&value+1,sizeof(data));
                    bpm=validTempo(data);
                    haveBpm=true;
                }
                if (value.type==atomDouble && value.size==sizeof(double)) {
                    double data;
                    std::memcpy(&data,&value+1,sizeof(data));
                    bpm=validTempo(data);
                    haveBpm=true;
                }
            }
            const size_t step=sizeof(*prop)+lv2_atom_pad_size(value.size);
            if (step>left) break;
            cursor+=step;
            left-=step;
        }
        return haveBpm;
    }
    void configureMotion() {
        directBpm=ports[host_bpm] ? validTempo(*static_cast<const float*>(ports[host_bpm])) : 0.f;
        followHost=param(clock_source)>=.5f;
        applyClock();
        delaySync->set(std::round(param(delay_sync)));
        delayTempo->set(std::round(param(delay_tempo)));
        auto& frame = engine.liveInput();
#ifndef HELM_BASS_WEB
        auto read=[this](Port p) { return param(p); };
        lfo3.configure(read);
        const bool updateSteps=follow.configure(read,source==3,engine.steps());
#endif
        for (int i=0; i<numMotion; ++i) {
            const auto id = static_cast<Port>(firstMotion+i);
            if (id==beats_per_minute) continue;
            float v=param(id);
            if (motion_ports[i].discrete) v=std::round(v);
#ifndef HELM_BASS_WEB
            if (id>=step_seq_00 && id<=step_seq_31) {
                if (updateSteps || v!=cached[i]) {
                    cached[i]=v;
                    motion[i]->set(follow.snap(v));
                }
                continue;
            }
#endif
            if (v==cached[i]) continue;
            cached[i]=v;
            switch(id) {
            case mod_attack: case mod_decay: case mod_release: v=std::sqrt(v*.001f); break;
            case step_smoothing: v*=.001f; break;
            case mono_lfo_1_frequency: case mono_lfo_2_frequency: case poly_lfo_frequency:
            case arp_frequency: case stutter_frequency: case stutter_resample_frequency:
            case step_frequency: v=std::log2(v); break;
            case stutter_tempo: v+=6; break;
            case stutter_on: ++frame.stutterEpoch; break;
            default: break;
            }
            motion[i]->set(v);
        }
        frame.routed=false;
        for(int i=0;i<20;++i) {
            float depth=param(static_cast<Port>(firstDepth+i));
            frame.depth[i]=depth;
            frame.routed |= (depth!=0);
        }
    }
    void configure() {
        int next = std::lround(param(mode));
        const bool playArp = std::round(param(arp_on)) != 0;
        // Flush the old note owner before receiving events at frame zero.
        const bool transfer = next==0 && source==0 && playArp!=arpEnabled;
        if (transfer) {
            engine.sustainOff();
            engine.allNotesOff();
        } else if (next != source || playArp != arpEnabled) {
            reset();
        }
        source=next;
        arpEnabled=playArp;
        configureMotion();
        vowels->set(std::round(param(formant_on)));
        vowelX->set(param(formant_x));
        vowelY->set(param(formant_y));
        for(int k=0;k<mopo::StereoMix::Count;++k)mixer[k]=param(Port(osc_1_pan+k));
        // Keep bank IDs out of Helm's classic waveform lookup. The web
        // bridge also maps uploaded banks here before setting the controls.
        int waves[2]={int(std::lround(param(wave1))),int(std::lround(param(wave2)))};
#ifndef HELM_BASS_WEB
        for (int osc=0;osc<2;++osc) {
            wtBank[osc]=waves[osc]>=11 ? waves[osc]-11 : -1;
            wtPosition[osc]=param(Port(wt_1_position+osc));
        }
#endif
        for (int& v:waves) if (v>=11) v=0;
        routes.configure([this](Port p) {
            float value=param(p);
            // A source dropped on the wave selector scans the selected bank.
            if (p>=route_1_target && p<=route_8_target && (p-route_1_target)%3==0) {
                if (value==14 && wtBank[0]>=0) return float(Routes::targetCount+1);
                if (value==20 && wtBank[1]>=0) return float(Routes::targetCount+2);
            }
            return value;
        });
        engine.liveInput().active=(source==3);
        auto& morph=engine.liveInput().morph;
        mopo::BassMorph::Settings m{};
        if (source==3) m.mode=std::lround(param(morph_mode));
        if (m.mode) {
            m.wave=waves[0];
            m.table=wtBank[0];
            m.position=wtPosition[0];
#ifdef HELM_BASS_WEB
            if (m.table>=4) m.generation=mopo::wt::generation[0];
#endif
            m.octave=std::lround(param(morph_octave))-1;
            m.freeze=param(morph_freeze)>=.5f;
            m.delay=param(morph_delay);
            m.start=param(morph_start)*.01f;
            m.end=param(morph_amount)*.01f;
            m.duration=param(morph_time);
            m.curve=param(morph_curve);
            m.envelope=param(morph_env)*.01f;
            m.phase=param(morph_phase);
            m.split=std::lround(param(morph_split));
            m.partials=std::lround(param(morph_partials));
            m.balance=param(morph_balance);
            m.tilt=param(morph_tilt);
        }
        morph.configure(m,rate);
        poly->set(source ? 1 : std::round(param(voices)));
        range->set(source ? 48 : std::round(param(bend)));
        vel->set(param(velocity));
        w1->set(waves[0]);
        w2->set(waves[1]);
        mix->set(param(osc2));
        det->set(param(tune)*.01);
        configureExtra();
        bass->set(param(sub));
        xmod->set(param(cross)*.5);
        resonance->set(param(res));
        depth->set(param(sweep));
        time->set(std::sqrt(param(decay)*.001));
        onset->set(std::sqrt(param(attack)*.001));
        tail->set(std::sqrt(param(release)*.001));
        reverb->set(param(space)>0);
        wet->set(param(space));
        volume->set(param(level));
        if (transfer) {
            if (pedalDown) engine.sustainOn();
            for(unsigned i=0;i<heldCount;++i) {
                const auto& key=held[i];
                engine.noteOn(key.note,key.velocity/127.,0,key.channel);
            }
        }
    }
    void message(const uint8_t* b, uint32_t size) {
        if (size==2 && (b[0]&0xf0)==0xd0 && b[1]<128) {
            engine.setChannelAftertouch(b[0]&15,b[1]/127.);
            return;
        }
        if (size<3 || b[1]>127 || b[2]>127) return;
        const int c=b[0]&15;
        switch (b[0]&0xf0) {
        case 0x90:
            if (b[2]) {
                forgetKey(b[1]);
                held[heldCount++]={b[1],b[2],static_cast<uint8_t>(c)};
                engine.noteOn(b[1],b[2]/127.,0,c);
                break;
            }
            // Note-on with zero velocity is a note-off.
            // fall through
        case 0x80: forgetKey(b[1]); engine.noteOff(b[1]); break;
        case 0xa0: engine.setAftertouch(b[1],b[2]/127.); break;
        case 0xb0:
            if (b[1]==1) { engine.setModWheel(b[2]/127.,c+1); break; }
            if (b[1]==64) {
                pedalDown=b[2]>=64;
                if (pedalDown) engine.sustainOn(); else engine.sustainOff();
            } else if (b[1]==123 || b[1]==120) reset();
            break;
        case 0xe0: engine.setPitchWheel(((b[2]<<7)+b[1]-8192)/8192.,c+1); break;
        }
    }
    bool triggerAhead(uint32_t i,uint32_t end) const {
        const uint32_t limit=std::min(end-i,65u);
        for(uint32_t k=1;k<limit;++k) {
            if(cv(trig,i+k)>=1.f)return true;
            if(cv(pitch,i+k)>.1f)break;
        }
        return false;
    }
    void liveEvent(uint32_t i,uint32_t end) {
        auto& lf=engine.liveInput();
        lf.filterLock=false;
        const float pulse=cv(trig,i);
        const bool rising=!high && pulse>=1;
        if(rising) high=true;
        else if(pulse<=.5f) high=false;
        const float volts=cv(pitch,i);
        valid=volts>.1f;
        const float envV=cv(env,i);
        // Do not launch an unpitched duplicate of an imminent onset.
        // Fall back immediately when only Envelope is connected.
        const bool wake=rising || (anchor<0 && (valid ||
            (envV>.045f && (high || !triggerAhead(i,end)))));
        // Hit waits for pitch so a short percussive envelope is not spent
        // while the oscillators are still muted. A held valid pitch starts
        // immediately, and a drop in pitch alone never retriggers a note.
        if (wake && !valid && param(filter_lock)>=1.5f) {
            if (anchor>=0) engine.noteOff(anchor);
            anchor=-1;
            pendingLock=false;
            return;
        }
        if(wake) {
            lf.repeated = anchor>=0;
            if(anchor>=0)engine.noteOff(anchor);
            // The note starts the envelopes immediately. Zero CV mutes the oscillators.
            anchor=40;
            trackedKey=40.f;
            engine.setPitchWheel(0,1);
            ++lf.attackId;
            if (lf.morph.enabled()) lf.morph.pluck();
            engine.noteOn(anchor,1,0,0);
            pendingLock=!valid;
            quiet=0;
            fadePos=0;
        }
        if(valid && anchor>=0) {
            lf.filterLock=pendingLock && param(filter_lock)>=.5f;
            pendingLock=false;
            float key=bounded(12*volts+std::round(param(shift)),0,127);
#ifdef HELM_BASS_WEB
            key=ryPitch(12*volts,key,param(shift));
#else
            if (follow.enabled) {
                // Capture an untransposed JT note. The generator samples
                // this control only on an edge, before step smoothing.
                const float note=std::round(12*volts);
                engine.steps().setFollowSample(bounded((note+24.f-66.f)/24.f,-1.f,1.f));
                key=31.f+std::round(param(shift));
            }
#endif
            trackedKey = key;
            engine.setPitchWheel(bounded((key-anchor)/48.f,-1.f,1.f),1);
        }
        if(envV>.02f || valid || rising) quiet=0;
        if(anchor>=0 && quiet>=uint32_t(rate*.025)){
            pendingLock=false;
            engine.noteOff(anchor);
            anchor=-1;
            quiet=0;
        }
    }
    void cvEvent(uint32_t i) {
        const float volts=cv(trig,i);
        const bool rising=!high && volts>=1.f;
        if (rising) high=true;
        else if (volts<=.5f) high=false;
        if (anchor>=0 && (rising || (source==1 ? !high : !remaining))) {
            engine.noteOff(anchor);
            anchor=-1;
        }
        // MOD MIDI-to-CV sends MIDI note / 12 volts. Keep a single note
        // through a slide, updating oscillator pitch through the wheel bus.
        const float key=bounded(12*cv(pitch,i)+std::round(param(shift)),0,127);
        if (rising) {
            anchor=std::lround(key);
            engine.noteOn(anchor,1,0,0);
            remaining=uint32_t(std::lround(param(length)*.001*rate));
        }
        if (anchor>=0) engine.setPitchWheel((key-anchor)/48.,1);
    }
    void render(uint32_t start, uint32_t end) {
        const float amount=param(env_amp), filter=param(env_cut);
        const float fadeOutStep=float(1000.0/(rate*8.0));
        for (uint32_t i=start; i<end;) {
            if(source==3) liveEvent(i,end);
            else if(source) cvEvent(i);
            // Keep pitch and cutoff control updates within 1.34 ms at 48 kHz.
            uint32_t n=std::min(end-i, (source || arpEnabled || filter!=0) ? 64u : 256u);
            if (source) {
                if (source==2 && anchor>=0) n=std::min(n,remaining);
                for (uint32_t k=1;k<n;++k) {
                    const float input=cv(trig,i+k);
                    if (source==3) {
                        // JT Live consumes rising edges only. Rearm on the exact
                        // falling sample without creating a new synthesis block.
                        // A second rise, even inside 64 frames, still splits it.
                        if ((!high && input>=1.f) || (cv(pitch,i+k)>.1f)!=valid) {
                            n=k;
                            break;
                        }
                        if (input<=.5f) high=false;
                    } else if (high ? input<=.5f : input>=1.f) {
                        n=k;
                        break;
                    }
                }
                if (source==2 && anchor>=0) remaining-=n;
            }
            if(source==3){
                auto& frame=engine.liveInput();
                const auto* in=static_cast<const float*>(ports[audio_in]);
                if (frame.morph.enabled()) {
                    auto* envelope=static_cast<const float*>(ports[env]);
                    frame.morph.prepare(in ? in+i : nullptr, envelope ? envelope+i : nullptr,
                                        n, cv(pitch,i));
                }
                const float fadeMs=param(fade);
                const float speed=fadeMs>0.f ? 1000.f/(rate*fadeMs) : 1.f;
                const float trim=param(direct), amount=1-param(blend);
                if(!valid && cv(env,i)<=.02f && anchor>=0)quiet+=n;
                for(uint32_t j=0;j<n;++j) {
                    // Zero/unconnected keeps the four-cable behaviour. With JT connected
                    // the dry path has already been faded, independently of the synth.
                    const float external=cv(synth_fade,i+j);
                    if (external>0.f) {
                        fadePos=0.f;
                        frame.mix[j]=.1f*external;
                        frame.audio[j]=trim*(in?bounded(in[i+j],-2,2):0);
                        continue;
                    }
                    fadePos = valid ? std::min(1.f,fadePos+speed) :
                                      std::max(0.f,fadePos-fadeOutStep);
                    float v=amount*fadePos*fadePos*(3-2*fadePos);
                    frame.mix[j]=v;
                    frame.audio[j]=(1-v)*trim*(in?bounded(in[i+j],-2,2):0);
                }
            }
            // JT Live bends from note 40. The engine's filter tracks the unbent note.
            const float correction = source == 3 ? (trackedKey - 40.f) * tracking : 0.f;
            const float baseCut=param(cut);
            cutoff->set(bounded(baseCut + correction + filter*.1f*cv(env,i),std::min(baseCut,28.f),127));
            const int lfoNote=engine.lfoNoteOffset();
            if (routes.usesEnvelope) routes.envelope.buffer[0]=cv(env,i)*.1f;
            // n is in [1, 256]. CV/MIDI segmentation and event offsets are unchanged.
            auto& renderFrame=engine.liveInput();
            auto& stereo=renderFrame.stereo;
            for (int osc=0;osc<2;++osc) {
                if (wtBank[osc]>=0) {
                    const float pos=routes.tablePosition(osc,wtPosition[osc]);
                    stereo.wtPos[osc].set(pos*7.,n,7./(rate*.006),stereo.wtBank[osc]!=wtBank[osc]);
                }
                stereo.wtBank[osc]=wtBank[osc];
            }
            if(routes.mixSlots) {
                float modulated[mopo::StereoMix::Count];
                std::copy_n(mixer,mopo::StereoMix::Count,modulated);
                routes.mixValues(modulated);
                stereo.prepare(modulated,n,rate,arpEnabled);
            } else stereo.prepare(mixer,n,rate,arpEnabled);
            block.frames = int(n);
            engine.process();
            // Publish at the same control-block boundary as other global sources.
            const float lfoBpm=cached[beats_per_minute-firstMotion];
#ifdef HELM_BASS_WEB
            routes.lfo3Signal.buffer[0]=webLfo3Block(n,rate,lfoBpm,lfoNote);
#else
            routes.lfo3Signal.buffer[0]=lfo3.advance(n,rate,lfoBpm,lfoNote,engine.steps());
#endif
            routes.finishBlock();
#ifndef HELM_BASS_WEB
            const float slew = float(1.0 / (.002 * rate));
#endif
            // The live frame and both buffers are fixed until the next process().
            const float* mix=source==3 ? renderFrame.mix : nullptr;
            const mopo::mopo_float* buffers[2]={engine.output(0)->buffer,engine.output(1)->buffer};
            float* outputs[2]={static_cast<float*>(ports[left]),static_cast<float*>(ports[right])};
            float last=levelStart, phase=levelPhase;
            for (uint32_t j=0;j<n;++j) {
                float fraction=1.f;
                if(mix) {
                    // Advance these even with zero Env Amp for hot control changes.
                    fraction=mix[j];
                    const float tail=last*phase*phase*(3-2*phase);
                    if(fraction>=tail) {
                        last=fraction;
                        phase=1.f;
                    }
                    else fraction=tail;
                    phase=std::max(0.f,phase-fadeOutStep);
                }
                const float gain=amount==0.f ? 1.f : 1.f+fraction*amount*(cv(env,i+j)*.1f-1.f);
                for (unsigned ch=0;ch<2;++ch) {
                    auto* out=outputs[ch];
                    if (!out) continue;
                    const float v=static_cast<float>(buffers[ch][j]);
                    const float clipped=!std::isfinite(v) ? 0.f : v < -1.f ? -1.f : v > 1.f ? 1.f : v;
                    float sample=gain*clipped;
#ifndef HELM_BASS_WEB
                    if (program.fade>0) sample+=(program.start[ch]-sample)*program.fade;
#endif
                    out[i+j]=sample;
                }
#ifndef HELM_BASS_WEB
                if (program.fade>0) program.fade=std::max(0.f,program.fade-slew);
#endif
            }
            levelStart=last;
            levelPhase=phase;
            i+=n;
        }
#ifndef HELM_BASS_WEB
        if (end>start) for (unsigned ch=0;ch<2;++ch) {
            auto* out=static_cast<const float*>(ports[left+ch]);
            program.tail[ch]=out ? out[end-1] : 0.f;
        }
#endif
    }
    void run(uint32_t frames) {
#ifndef HELM_BASS_WEB
        auto& live=engine.liveInput();
        live.monitor.enabled=meter.begin(ports[view]);
        auto read=[this](Port port) { return hostValue(port); };
        program.reconcile(read);
        const int channel=std::lround(param(pc_channel));
#endif
        configure();
        auto* seq=static_cast<const LV2_Atom_Sequence*>(ports[midi]);
        uint32_t pos=0;
        if (seq && seq->atom.size>=sizeof(seq->body)) {
            const auto* cur=reinterpret_cast<const uint8_t*>(&seq->body+1);
            size_t left=seq->atom.size-sizeof(seq->body);
            while (left>=sizeof(LV2_Atom_Event)) {
                const auto* e=reinterpret_cast<const LV2_Atom_Event*>(cur);
                if (e->body.size>left-sizeof(*e)) break;
                const size_t bytes=sizeof(*e)+lv2_atom_pad_size(e->body.size);
                if (bytes>left) break;
                left-=bytes;
                cur+=bytes;
                if (e->time.frames<pos || e->time.frames>=frames) continue;
                float tempo=0;
                if (e->body.type==midi_type) {
                    const auto* bytesIn=reinterpret_cast<const uint8_t*>(e+1);
#ifndef HELM_BASS_WEB
                    // PC is two bytes and remains available with any note
                    // source, including JT Live, CV Gate and CV Trigger.
                    if (e->body.size && (bytesIn[0]&0xf0)==0xc0) {
                        if (e->body.size!=2 || bytesIn[1]>=programCount ||
                            (channel && channel!=1+(bytesIn[0]&15))) continue;
                        render(pos,e->time.frames);
                        pos=e->time.frames;
                        program.select(bytesIn[1],read);
                        configure();
                        continue;
                    }
#endif
                    // CC1 remains usable when JT or CV owns the notes.
                    if (source && !(e->body.size==3 && (bytesIn[0]&0xf0)==0xb0 && bytesIn[1]==1)) continue;
                    render(pos,e->time.frames);
                    pos=e->time.frames;
                    message(bytesIn,e->body.size);
                } else {
                    int64_t frame=-1;
                    const bool change=readPosition(e->body,tempo,frame) && tempo!=positionBpm;
                    const bool align=frame>=0 && (param(mono_lfo_1_retrigger)>=1.5f ||
                        param(mono_lfo_2_retrigger)>=1.5f || param(step_sequencer_retrigger)>=1.5f);
                    if (align || (change && followHost && !directBpm)) {
                        render(pos,e->time.frames);
                        pos=e->time.frames;
                    }
                    if (change) {
                        positionBpm=tempo;
                        if (followHost && !directBpm) applyClock();
                    }
                    if (align) engine.correctToTime(double(frame));
                }
            }
        }
        render(pos,frames);
#ifndef HELM_BASS_WEB
        program.publish();
        if (ports[pc_monitor]) *static_cast<float*>(ports[pc_monitor])=float(program.last);
        if(live.monitor.enabled && frames && ports[left] && ports[right])
            meter.finish(frames, engine, static_cast<const float*>(ports[left]),
                         static_cast<const float*>(ports[right]), cv(env,frames-1));
#endif
        if (ports[morph_monitor])
            *static_cast<float*>(ports[morph_monitor])=engine.liveInput().morph.position();
        if (ports[clock_monitor]) *static_cast<float*>(ports[clock_monitor])=hostTempo();
    }
};

#ifdef HELM_BASS_WEB
extern "C" void helmTable(LV2_Handle handle, int index, float v) {
    auto* synth=static_cast<Synth*>(handle);
    if(!synth || index<0 || index>3) return;
    if(index<2) synth->wtBank[index]=int(bounded(v,-1.f,5.f));
    else synth->wtPosition[index-2]=bounded(v,0.f,1.f,.5f);
}
extern "C" float* helm_display(LV2_Handle handle, bool enable) {
    auto& engine=static_cast<Synth*>(handle)->engine;
    auto& live=engine.liveInput();
    live.monitor.enabled=enable;
    return enable ? live.monitor.read(engine.getNumActiveVoices(),live.active ? live.mix[0] : 1.f,
                                    live.morph.position(),live.morph.progress())
                  : nullptr;
}
#endif

static LV2_Handle create(const LV2_Descriptor*,double hz,const char*,const LV2_Feature* const* features) {
    if (!features || !(hz>=22050 && hz<=192000)) return nullptr;
    LV2_URID_Map* map=nullptr;
#ifndef HELM_BASS_WEB
    LV2_ControlInputPort_Change_Request* changes=nullptr;
#endif
    for (;*features;++features) {
        if (!std::strcmp((*features)->URI,LV2_URID__map))
            map=static_cast<LV2_URID_Map*>((*features)->data);
#ifndef HELM_BASS_WEB
        if (!std::strcmp((*features)->URI,LV2_CONTROL_INPUT_PORT_CHANGE_REQUEST_URI))
            changes=static_cast<LV2_ControlInputPort_Change_Request*>((*features)->data);
#endif
    }
    if (!map || !map->map) return nullptr;
#ifdef HELM_BASS_WEB
    auto* synth=new Synth(hz,*map);
    if (!synth->routesReady) { delete synth; return nullptr; }
    return synth;
#else
    try {
        auto* synth=new Synth(hz,*map);
        if (!synth->routesReady) { delete synth; return nullptr; }
        if (changes) synth->program.host=*changes;
        return synth;
    } catch (...) { return nullptr; }
#endif
}
static void connect(LV2_Handle h,uint32_t port,void* data) {
    if (port<count) static_cast<Synth*>(h)->ports[port]=data;
}
static void reset(LV2_Handle h) {
    auto* synth=static_cast<Synth*>(h);
#ifndef HELM_BASS_WEB
    synth->meter.reset();
    synth->lfo3=Lfo3{};
    synth->routes.lfo3Signal.buffer[0]=0;
    synth->engine.steps().setFollowMask(0);
    synth->engine.steps().setFollowSample((31.f+24.f-66.f)/24.f);
    synth->program.fade=0;
    synth->program.tail[0]=synth->program.tail[1]=0;
#endif
    synth->positionBpm=0;
    synth->reset();
}
static void run(LV2_Handle h,uint32_t n) { static_cast<Synth*>(h)->run(n); }
static void cleanup(LV2_Handle h) { delete static_cast<Synth*>(h); }
static const LV2_Descriptor descriptor={uri,create,connect,reset,run,reset,cleanup,nullptr};
}
LV2_SYMBOL_EXPORT const LV2_Descriptor* lv2_descriptor(uint32_t i) {
    return i ? nullptr : &hb::descriptor;
}
