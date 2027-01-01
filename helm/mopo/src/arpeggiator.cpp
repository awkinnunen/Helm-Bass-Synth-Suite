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

#include "arpeggiator.h"

#include "utils.h"

#include <algorithm>
#include <cstdlib>

namespace mopo {

  namespace {
    const float MIN_VOICE_TIME = 0.01;
  } // namespace

  Arpeggiator::Arpeggiator(NoteHandler* note_handler) :
      Processor(kNumInputs, 1), note_handler_(note_handler),
      sustain_(false), phase_(1.0), note_index_(-1),
      last_played_note_(-1) {
    MOPO_ASSERT(note_handler);
    ascending_.reserve(128);
    as_played_.reserve(128);
    pressed_notes_.reserve(MIDI_SIZE);
    sustained_notes_.reserve(MIDI_SIZE);
  }

  void Arpeggiator::process() {
    output()->clearTrigger();
    if (input(kOn)->at(0) == 0.0)
      return;

    mopo_float frequency = input(kFrequency)->at(0);
    if (!(frequency > 0)) return;
    mopo_float min_gate = utils::min(1.0, (MIN_VOICE_TIME + VOICE_KILL_TIME) * frequency);
    mopo_float gate = utils::interpolate(min_gate, 1.0, input(kGate)->at(0));

    mopo_float delta_phase = frequency / sample_rate_;
    mopo_float new_phase = phase_ + buffer_size_ * delta_phase;

    // If we're past the gate phase and we're playing a note, turn it off.
    if (new_phase >= gate && last_played_note_ >= 0) {
      int offset = utils::iclamp((gate - phase_) / delta_phase, 0, buffer_size_ - 1);
      note_handler_->noteOff(last_played_note_, offset);
      last_played_note_ = -1;
    }

    // Check if it's time to play the next note.
    if (getNumNotes() && new_phase >= 1) {
      int offset = utils::iclamp((1 - phase_) / delta_phase, 0, buffer_size_ - 1);
      std::pair<mopo_float, mopo_float> note = getNextNote();
      note_handler_->noteOn(note.first, note.second, offset, next_channel_);
      output()->trigger(panDirection_,offset);
      panDirection_=-panDirection_;
      last_played_note_ = note.first;
      phase_ = new_phase - 1.0;
    }
    else
      phase_ = utils::min(1.0, new_phase);
  }

  std::pair<mopo_float, mopo_float> Arpeggiator::getNextNote() {
    const int octaves = utils::iclamp(input(kOctaves)->at(0),1,4);
    const int count=getNumNotes(), total=count*octaves;
    const auto pattern=static_cast<int>(input(kPattern)->at(0));
    // Flatten octaves so an up/down run also works with a single bass note.
    if (pattern==kRandom) {
      rng_=rng_*1664525u+1013904223u;
      note_index_=int((rng_>>8)%total);
    } else if (pattern==kUpDown && total>1) {
      if (note_index_>=total-1) direction_=-1;
      if (note_index_<=0) direction_=1;
      note_index_=utils::iclamp(note_index_+direction_,0,total-1);
    } else {
      note_index_=(note_index_+1)%total;
    }
    const int pos = pattern==kDown ? total-1-note_index_ : note_index_;
    const auto& notes = pattern==kAsPlayed ? as_played_ : ascending_;
    const int base=notes[pos%count];
    int note=base+12*(pos/count);
    while (note>127) note-=12;
    next_channel_=channel_[base];
    return {mopo_float(note),velocity_[base]};
  }

  CircularQueue<mopo_float>& Arpeggiator::getPressedNotes() {
    return pressed_notes_;
  }

  void Arpeggiator::addNoteToPatterns(mopo_float note) {
    as_played_.push_back(note);
    ascending_.push_back(note);
    std::sort(ascending_.begin(), ascending_.end());
  }

  void Arpeggiator::removeNoteFromPatterns(mopo_float note) {
    as_played_.erase(
        std::remove(as_played_.begin(), as_played_.end(), note));
    ascending_.erase(
        std::remove(ascending_.begin(), ascending_.end(), note));
  }

  void Arpeggiator::sustainOn() {
    sustain_ = true;
  }

  void Arpeggiator::sustainOff() {
    sustain_ = false;
    for (mopo_float note : sustained_notes_)
      removeNoteFromPatterns(note);
    sustained_notes_.clear();
    if (!getNumNotes() && last_played_note_>=0) {
      note_handler_->noteOff(last_played_note_,0);
      last_played_note_=-1;
    }
  }

  void Arpeggiator::allNotesOff(int sample) {
    sustain_=false;
    last_played_note_=-1;
    direction_=1;
    phase_=1;
    pressed_notes_.clear();
    sustained_notes_.clear();
    ascending_.clear();
    as_played_.clear();
    note_handler_->allNotesOff(sample);
  }

  void Arpeggiator::noteOn(mopo_float note, mopo_float velocity, int sample, int channel) {
    const int key=int(note);
    if (key<0 || key>127) return;
    if (pressed_notes_.count(note)) pressed_notes_.remove(note);
    if (sustained_notes_.count(note)) sustained_notes_.remove(note);
    if (std::find(as_played_.begin(),as_played_.end(),note)!=as_played_.end())
      removeNoteFromPatterns(note);
    if (!getNumNotes()) {
      panDirection_=-1;
      note_index_=-1;
      direction_=1;
      phase_=1.0;
    }
    velocity_[key]=velocity;
    channel_[key]=channel;
    pressed_notes_.push_back(note);
    addNoteToPatterns(note);
  }

  VoiceEvent Arpeggiator::noteOff(mopo_float note, int sample) {
    if (pressed_notes_.count(note) == 0)
      return kVoiceOff;

    if (sustain_)
      sustained_notes_.push_back(note);
    else {
      removeNoteFromPatterns(note);
    }

    pressed_notes_.remove(note);
    if (!getNumNotes() && last_played_note_>=0) {
      note_handler_->noteOff(last_played_note_,sample);
      last_played_note_=-1;
    }
    return kVoiceOff;
  }
} // namespace mopo
