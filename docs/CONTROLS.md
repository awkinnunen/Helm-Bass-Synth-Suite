# Playing Helm Bass Synth Suite

Start with the [five connections](../README.md#connect-the-plug-ins) and [MT Filtered Bass 1](../README.md#play-your-first-note). The following settings let you adjust how the instrument responds to your bass.

## JT Live

![JT Live with Crossfade on and Sync off](images/jt-live.png)

Play one string at a time and mute the others. **Trigger** counts plucks. **Pitch Lock** lights when JT has a usable pitch. **Note** and **MIDI** show the outgoing MIDI note, which may arrive a little later if **MIDI Confirm** is on. **Env** shows the envelope signal sent to Helm.

| What you hear | What to try |
| --- | --- |
| Quiet notes fail to trigger | Lower **Gate** a little. If string noise starts triggering notes, raise it again. |
| A repeated note fails to trigger | Raise **Repluck**. Lower it if one pluck produces two attacks. Zero disables the extra detection. |
| Small pitch changes sound abrupt | Increase **Pitch Glide**. It smooths pitch changes after lock over 0–20 ms. |
| Loud notes all sound equally loud | Check **Env**. If it often reaches 10 V, reduce **Env Gain** to leave room for harder plucks. |
| The string attack is too loud | Reduce JT **Gain** or Helm **Live + FX → Attack level**. JT Gain affects the audio output only. |
| The string rings over the synth for too long | Shorten **Bass Out**. A setting of 0 ms cuts the audio immediately and can click. |
| The synth comes in too abruptly | Lengthen **Synth In**. Helm’s amplitude envelope also shapes the attack. |

**Thru** sets the bass audio level. **Thru FX** selects Clean, Fuzz or Fuzz + Env. **Fuzz Mix** blends the effect with the clean bass. Pitch, envelope and trigger detection always use the clean input. **Gain** trims the resulting audio by −24 to +18 dB.

### Control the transition

Connect **FAD** to **Synth Fade CV**, turn **Crossfade** on and pluck a note. Leave JT’s **Sync** off to trigger Helm at the pluck. With Sync on, JT waits until pitch lock to send the trigger.

Both fade times start at pitch lock. **Synth In** sets the rise time of the synth gain signal (0–120 ms). **Bass Out** sets the fade time of the string audio (0–300 ms). With 10 ms in and 120 ms out, the synth gain signal reaches its maximum after 10 ms. The bass amplitude falls to half after 60 ms and reaches zero after 120 ms.

For a blend controlled from Helm, turn **Crossfade** off and omit the FAD cable. Under **Live + FX**, set **Fade ms** for the transition time and **Keep bass** for the amount of string sound that remains. Pluck again after changing Crossfade.

## JT MIDI and CV

![JT MIDI and advanced settings](images/jt-midi.png)

The five-cable setup uses audio and CV. You can also route JT’s MIDI output to a MIDI instrument. **OCT** shifts both Pitch CV and MIDI by −1, 0, +1 or +2 octaves.

| Control | Function |
| --- | --- |
| Dynamics | Sets how much picking strength affects MIDI velocity. Zero sends velocity 100. |
| Bend Range | Match the receiving instrument’s range. Zero disables pitch bend and rounds the pitch to a semitone. |
| Pulse | Sets Trigger CV duration from 1 to 25 ms. |
| Channel | Selects MIDI channel 1–16. |
| Hold | Sustains outgoing MIDI notes according to Hold Mode. |
| Hold Mode | Normal holds a note until a different note arrives. Latch holds one until Release. Stack holds up to three notes and disables pitch bend while Hold is active. |
| MIDI Confirm | Waits for more pitch evidence before sending a MIDI note when the attack is ambiguous. |
| Release | Sends note-off messages for the held notes. |

## Shape the synth

On Helm, choose **Input → JT Live** for bass. To play a factory sound from a keyboard, load the preset and choose **Input → MIDI**. MIDI mode supports up to eight voices. The JT Live tracker follows a single note.

| Panel | Try this |
| --- | --- |
| [Synth](images/synth.jpg) | Blend the oscillators and sub, then adjust the filter cutoff and resonance. Shorten the amplitude release for clearly separated notes. The filter envelope controls how the tone changes over each note. |
| [Voices](images/voices.jpg) | Set oscillator 2 one octave above oscillator 1. Add unison and detune with Spread. Glide affects MIDI notes. In JT Live, pitch follows JT’s continuous Pitch CV. |
| [Live + FX](images/live.jpg) | Turn on Filter lock to restart the filter envelope when the pitch locks. Use Envelope CV to vary level and cutoff with playing strength. Add delay and reverb here. |
| [Motion](images/motion.jpg) | Choose one of the two shared LFOs, the per-voice Poly LFO or the third envelope. Choose Note reset to restart modulation on each note. |
| [Matrix](images/matrix.jpg) | Find a source column and a destination row. Turn their control right for positive modulation or left for negative modulation. Zero silences that route. |
| [Steps](images/steps.jpg) | Set a nonzero depth in the Steps column of Matrix, then edit 1–32 values and adjust Smooth. Use the arpeggiator to retrigger notes. |
| [Presets](images/presets.jpg) | Expand a Factory group and choose a sound. The header arrows step through the full list. Sounds you save in the MOD settings appear under My presets. |

## Rhythm and tempo

![Rhythm panel with the host clock selected](images/rhythm.jpg)

**Clock → Internal** uses Manual BPM. **Clock → Host** follows the Dwarf tempo, even when transport is stopped. **FALLBACK** means Helm is using Manual BPM because it has yet to receive a valid host tempo (20–300 BPM). Loading a bundled preset leaves the clock source selected and recalls that sound’s Manual BPM.

**Beat**, **Dotted** and **Triplet** use the clock for synchronized rates. Settings in Hz or milliseconds are independent of tempo. Your playing determines when a pattern starts.

- **Arpeggiator** — Select Up-down, two octaves and 1/16. Hold one bass note to alternate between the played note and its octave. Shorten Gate and the amplitude release to separate the notes. In MIDI mode, try holding a chord.
- **Stutter** — Choose Repeat 1/16 and Resample 1/4. Repeat sets the length of the captured slice. Resample sets how often Helm takes a new slice. Increase Softness to smooth the edges. Each note starts a fresh capture after the filter.

When using both effects, choose a stutter repeat shorter than the arpeggiator step so that each slice can repeat before the next note.
