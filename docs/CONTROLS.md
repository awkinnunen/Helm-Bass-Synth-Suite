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

For a blend controlled from Helm, turn **Crossfade** off. You may leave the FAD cable connected. Under **Live + FX**, set **Fade ms** for the transition time and **Keep bass** for the amount of string sound that remains. Pluck again after changing Crossfade.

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

The **Full screen** button next to the power switch expands the Helm panel. Press it again or press **Esc** to return to the board. The current tab, preset and control settings stay in place. If the browser blocks full screen, the panel can expand within the window.

**Synth** shows the two main oscillators. Adjust the sub oscillator's level with **Sub** and its waveform and octave under **Voices → Sub + noise**. Each main oscillator can stack 1–15 copies of its waveform with **Unison**. Use **Spread** to detune the copies.

On Helm, choose **Input → JT Live** for bass. To play a factory sound from a keyboard, load the preset and choose **Input → MIDI**. MIDI mode supports up to eight voices. The JT Live tracker follows a single note.

| Panel | Try this |
| --- | --- |
| [Synth](images/synth.jpg) | Blend the oscillators and sub, then adjust the filter cutoff and resonance. Shorten the amplitude release for clearly separated notes. The filter envelope controls how the tone changes over each note. |
| [Voices](images/voices.jpg) | Set oscillator 2 one octave above oscillator 1. Add unison and detune with Spread. Glide affects MIDI notes. In JT Live, pitch follows JT’s continuous Pitch CV. |
| [Live + FX](images/live.jpg) | Turn on Filter lock to restart the filter envelope when the pitch locks. Use Envelope CV to vary level and cutoff with playing strength. Add delay and reverb here. |
| [Morph](#morph) | Capture a bass cycle and blend it into Osc 1. Try a slow sweep, then freeze the tone and play a different pitch. |
| [Motion](images/motion.jpg) | Choose one of the two shared LFOs, the per-voice Poly LFO or the third envelope. Choose Note reset to restart modulation on each note. |
| [Matrix](images/matrix.jpg) | Find a source column and a destination row. Turn their control right for positive modulation or left for negative modulation. Zero silences that route. |
| [Steps](images/steps.jpg) | Set a nonzero depth in the Steps column of Matrix, then edit 1–32 values and adjust Smooth. Use the arpeggiator to retrigger notes. |
| [Presets](images/presets.jpg) | Expand a Factory group and choose a sound. The header arrows step through the full list. Sounds you save in the MOD settings appear under My presets. |

## Morph

Select **Input → JT Live** and play one note at a time. Morph processes **Osc 1** before the filter. Osc 2 and the sub keep their own waveforms. The capture uses the audio at **Bass In**, including any JT Thru FX. The pitch detector still uses the clean string. Keep JT Thru up even if you mute the direct sound with **Live + FX → Attack level**.

JT Crossfade controls the level of the string and synth. Morph changes the sound of the oscillator. For a clear comparison, turn **Crossfade** and **Sync** off on JT, then set **Keep bass** and **Fade ms** to zero on Helm. Zero switches at pitch lock and may click. Try 5–10 ms for a softer handover. Pluck again after changing Crossfade. If you use JT Crossfade, set **Delay ms** short enough to capture before JT fades the audio away.

| Control | What to listen for |
| --- | --- |
| Bass capture | **Off** uses the original oscillator. **Waveform** aligns the fundamental of one captured cycle with Osc 1, then interpolates the two wave shapes. **Harmonic** blends the strength of each partial using a common phase for both ends of the transition. |
| Freeze | On holds the current cycle for future notes. If empty, it waits for the first capture. The pitch and morph path still follow the performance. Switch Freeze off and pluck to capture again. Switching Morph off or leaving JT Live clears the cycle. Presets store controls only. |
| JT Oct | Match JT’s OCT setting (−1, 0, +1 or +2). This lets Helm measure the length of one untransposed string cycle. Helm’s own transpose needs no compensation. |
| Delay ms | Wait 0–120 ms after pitch lock before taking the most recent complete cycle. Try 25–50 ms to sample a steadier part of the note. |
| Start % and Morph % | Set the initial and final positions from bass (0) to Osc 1 (100). Reverse the two for a sweep back to bass. Set both equal for a fixed blend. |
| Time ms | Sweep over 0–2000 ms. Zero uses the target immediately. The path starts when the captured table is ready. |
| Curve | Negative values move slowly at first. Zero is linear. Positive values move quickly at first. |
| Env % | Add up to ±100 percentage points at 10 V of Envelope CV. At −40% and 5 V, the position moves 20 points toward the bass. The final position stays within 0–100%. |
| Phase ° | Waveform only. Rotate the aligned bass cycle by up to ±180°. Listen around a 50% blend for cancellation and changes in tone. |
| Partials | Harmonic only. Resynthesize 1–32 harmonics, counting the fundamental as 1. A lower value softens the sound. |
| Split | Keep the lowest 0–32 active partials at their captured strengths throughout the sweep. If Split reaches Partials, the entire active spectrum stays on the bass side. |
| Odd / Even | Turn left to attenuate even harmonics or right to attenuate odd harmonics. The far right removes the fundamental. |
| Tilt dB/oct | Apply −3 to +3 dB per octave relative to the fundamental. Tilt and Odd / Even affect both ends, including the partials held by Split. |

The meter shows capture status and current position. The curve shows the programmed path before Envelope CV. The bars show harmonic settings, with protected bass partials in teal, moving partials in orange and unused partials in grey. The waveform plot shows the selected Osc 1 target.

While waiting for a usable cycle, Helm uses its usual oscillator. A muted or missing Bass In cannot provide a capture. At high transpositions Helm fades back to its band-limited oscillator as the highest partial approaches Nyquist. A frozen capture follows the new note without sampling a new cycle.

## Rhythm and tempo

![Rhythm panel with the host clock selected](images/rhythm.jpg)

**Clock → Internal** uses Manual BPM. **Clock → Host** follows the Dwarf tempo, even when transport is stopped. **FALLBACK** means Helm is using Manual BPM because it has yet to receive a valid host tempo (20–300 BPM). Loading a bundled preset leaves the clock source selected and recalls that sound’s Manual BPM.

**Beat**, **Dotted** and **Triplet** use the clock for synchronized rates. Settings in Hz or milliseconds are independent of tempo. Your playing determines when a pattern starts.

- **Arpeggiator** — Select Up-down, two octaves and 1/16. Hold one bass note to alternate between the played note and its octave. Shorten Gate and the amplitude release to separate the notes. In MIDI mode, try holding a chord.
- **Stutter** — Choose Repeat 1/16 and Resample 1/4. Repeat sets the length of the captured slice. Resample sets how often Helm takes a new slice. Increase Softness to smooth the edges. Each note starts a fresh capture after the filter.

When using both effects, choose a stutter repeat shorter than the arpeggiator step so that each slice can repeat before the next note.
