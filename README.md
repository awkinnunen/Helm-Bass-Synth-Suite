# Helm Bass Synth Suite

**Play a synthesizer with your bass guitar on MOD, or use a recording in a browser.** You hear the pluck through Helm’s filter while JT finds the pitch. Once JT locks onto the note, the synth fades in as the string fades out. You can set the two fade times independently.

[Play in your browser](https://awkinnunen.github.io/audio-plugins/helm.html) · [Download the USB installer](downloads/Helm-Bass-Synth-Suite.zip) · [Listen to the demos](#listen) · [Set up your Dwarf](#install-on-mod-dwarf) · [CV or MIDI?](#choose-an-input-mode) · [Morph](#morph) · [Control guide](docs/CONTROLS.md) · [Build from source](docs/BUILD.md)

**Published version 1.2.1 · JT Bass MIDI CV 2.4 · Helm Bass 4.2 · [Test status](#test-results-and-limitations)**

## Release candidate source

**JT Bass MIDI CV 6.2 and Helm Bass 10.0** are in this source tree. The tagged release and existing downloads remain at 1.2.1. See the [candidate build notes](docs/CANDIDATE.md) for the controls, CPU measurements, compatibility and build instructions. No new release has been tagged.

**JT Bass MIDI CV 6.2** adds [Legato](docs/CONTROLS.md#legato) for the Dwarf and browser panels. Try **CM Kleer Arp** in Helm. Enable **Legato** on JT, set **Gap sync → 1/8** and play two different notes. The arpeggiator keeps its rhythm through short rests. [Tie](docs/CONTROLS.md#tie-repeated-notes) still joins repeated pitches. Both modes default to off.

**Helm Bass 10.0** adds [Mix + FX](docs/CONTROLS.md#mix--fx). Set the level and pan of each oscillator, sub, noise and the JT bass input. Add stereo motion with unison, alternating arpeggio notes or ping pong delay. The five sources share distortion, delay and reverb. Previous presets start with neutral mixer settings.

Helm lets you drag **LFO 1** from the bottom strip onto **Cutoff** in the Dwarf and browser panels. Drag the colored ring for depth. Open **Routes** to see all eight assignments. **Presets → Original** contains all 274 Helm factory sounds. Try **Bass → SF Bass Formant**, open **Routes** and drag the dot between the vowels. The existing 48 sounds retain [MIDI Program Change numbers 0–47](docs/MIDI.md). The published downloads above still refer to the release version. See the [Original bank and import guide](docs/ORIGINAL.md).

**Upgrading from 1.2.0?** Save a copy of any sound you want to keep. Eight factory presets have new settings. Round Bass and Glass Pluck now open in JT Live. For a keyboard, select **Input → MIDI** after loading either sound. The USB installer updates Helm 4.0 to 4.2 and skips an up-to-date JT.

The published suite includes two LV2 plug-ins, 48 sounds and a Default preset for each plug-in. The tracker follows one bass note at a time. You can also play Helm with a MIDI keyboard or use JT to control another instrument.

| JT Bass MIDI CV | Helm Bass |
| --- | --- |
| ![JT Live panel with pitch lock, input level and fade controls](docs/images/jt-live.png) | ![Helm Synth panel with oscillators, filters and envelopes](docs/images/synth.jpg) |
| Tracks pitch, playing dynamics and the start of each note. Sends audio, MIDI and control voltage (CV) signals. | Shapes your sound with two oscillators, bass morphing, a sub oscillator, filters, modulation, an arpeggiator, stutter, delay and reverb. |

## Try a bass track in your browser

Start the [web player](https://awkinnunen.github.io/audio-plugins/helm.html) with the included bass riff, or open a clean bass track. Audio processing stays on your device. Drag to loop a passage, then press A and B to compare. Try the **Morph** tab or choose a sound from **Presets**. Hover over any control, or turn on **i** to inspect controls by touch. [Offline use and source](web/README.md)

## Live graphs

Play a note on **Synth**. The solid traces show the last complete oscillator cycles and an estimate of the filter response at its current cutoff and resonance. Dashed lines show the underlying settings. Dots follow the envelopes, LFOs and Morph position. **Matrix** shows modulation polarity and **Steps** highlights the current step.

Look beside **Output** for the left waveform, stereo levels and peak in dB. On MOD they follow the synth outputs. In the web player they follow A/B and monitor volume. These meters remain in view in full screen. Toggle **Live graphs** in the meter on MOD or under the pedals on the web. It starts off when your system requests reduced motion. Switching it off pauses the moving curves and keeps the level meters.

## Listen

Compare the same four-second bass phrase through three presets. Each stereo WAV includes a one-second tail. The clips are peak-normalized individually. The bass notes come from [Karoryfer Black and Blue Basses](NOTICE.md#audio).

| Recording | What to listen for |
| --- | --- |
| [01 · Bass input](docs/audio/01-input.wav) | The string attack and changes between notes |
| [02 · MT Filtered Bass 1](docs/audio/02-filtered.wav) | The synth taking over as JT finds each pitch |
| [03 · CM Kleer Arp](docs/audio/03-arp.wav) | Arpeggiation and dotted delay at 120 BPM |
| [04 · SF Brass Soft Stutter](docs/audio/04-stutter.wav) | Short repetitions of the filtered sound |

## Install on MOD Dwarf

You need a Linux computer with Python 3.8 or later, `iproute2` and a USB connection to the Dwarf. The installer uses the Dwarf’s USB network interface. The plug-ins are built for ARM64.

1. Download [Helm-Bass-Synth-Suite.zip](downloads/Helm-Bass-Synth-Suite.zip) and leave it zipped.
2. Connect the Dwarf by USB. Open the [MOD editor](http://192.168.51.1/) and start with an empty pedalboard.
3. Open a terminal in the download folder and run the installer.

   ```bash
   python3 -B Helm-Bass-Synth-Suite.zip
   ```

4. Once the installer confirms both plug-ins, reload the editor with **Ctrl+Shift+R**. Add **JT Bass MIDI CV** and **Helm Bass** to the board.

To check the download offline, add `--check` to the command. To preview the installation on a connected Dwarf, add `--dry-run`. To install just one plug-in, use `--only jt` or `--only helm`.

## Example pedalboard

[Download the board](downloads/Helm-Bass-Synth-Suite.modpedalboard) · [Using the snapshots](example/README.md) · [MOD Plugin Builder](mod-plugin-builder/README.md)

![Helm Bass Synth Suite wiring on Dwarf](docs/images/board.png)

Install both plug-ins first. On firmware with file import, open the board in the Pedalboards Library. Input 1 feeds the tracker and the synth goes to both outputs. Select MT Filtered Bass 1, CM Kleer Arp or SF Brass Soft Stutter. On older firmware you can wire the same setup manually. The board uses lighter versions of the sounds. Earlier snapshot tests recorded XRUNs. The final pass recorded no additional XRUNs. See [measurements and limitations](docs/TESTS.md).

## Connect the plug-ins

Connect the board’s bass input to **JT In**. Route **Helm Left** and **Right** to the board outputs. For **JT Live** with crossfade, draw the five connections below in the MOD editor. One carries audio and four carry CV. **MIDI is optional.**

![JT sends audio, pitch, envelope, trigger and synth fade to Helm](docs/wiring.svg)

| JT output | Helm input | What it carries |
| --- | --- | --- |
| OUT | Bass In | The string attack and any JT Thru FX |
| Pitch CV | Pitch CV | Pitch, including slides |
| Envelope CV | Envelope CV | How loudly you play |
| Trigger CV | Trigger CV | The start of each note |
| FAD | Synth Fade CV | How quickly the synth fades in |

**Optional sixth cable** — Connect **JT MIDI Out → Helm MIDI In** to switch between JT Live and MIDI input without rewiring. You can leave all six cables connected. In JT Live, Helm ignores MIDI notes and pitch bend, so the MIDI cable won’t trigger a second note.

## Play your first note

1. In Helm, choose **Presets → Factory → Synth Bass → MT Filtered Bass 1**. Check that **Input** is set to **JT Live**.
2. On JT’s **Live** tab, turn **Crossfade** on and leave **Sync** off. This lets the pluck through while JT tracks the note.
3. Pluck one string and let it ring. Watch **Pitch Lock** on JT. When it lights up, listen for the synth taking over.

With the default fade times, **Synth In** brings the synth up over 10 ms and **Bass Out** fades the string out over 120 ms. Both start when the pitch locks. If JT cannot find a pitch, the bass stays audible.

For a more distinct string attack, lengthen **Bass Out**. If the note gets too loud when both sounds overlap, shorten **Bass Out** or lower JT’s **Gain**. Pluck again after switching **Crossfade** to hear the change.

## Morph

Turn a plucked note into the waveform of **Osc 1**. Try this with **MT Filtered Bass 1** in **JT Live**.

1. Keep **Bass In**, **Pitch**, **Envelope** and **Trigger** connected. On JT, turn **Crossfade** and **Sync** off. Use **Thru FX → Clean** with Thru up. The FAD cable can stay connected.
2. On Helm, raise **Synth → Level 1**. Turn down **Level 2** and **Sub** while comparing the two sounds. For an immediate handover at pitch lock, set **Live → Fade ms** and **Keep bass** to zero. A short fade can soften a click.
3. Choose **Morph → Waveform**, pluck a note and let it ring. Helm captures one cycle and moves from its shape toward the selected Osc 1 wave. Try **Start 0%**, **Morph 70%** and **Time 150 ms**.
4. Choose **Harmonic** and pluck again. **Partials 32** and **Split 3** keep the fundamental and the next two harmonics from the bass while the upper harmonics move toward the synth. Try **Split 0** for a full transition.
5. Turn **Freeze** on when you like the captured tone. New notes keep that tone and follow your pitch. Turn Freeze off and pluck again to replace it.

If JT transposes the pitch, match **JT Oct** on Morph to **OCT** on JT. The web player opens on Live Blend · Morph. See the [Morph controls](docs/CONTROLS.md#morph) for phase, envelope, timing and harmonic shaping.

Seven factory sounds start with Morph enabled. **Live Blend**, **Round Bass** and **CM Grit Bass** use Waveform. Round Bass sets **Live → Attack level** to 3. CM Grit Bass pairs a resonant filter with distortion and a little reverb. **CM Diddly**, **CM Supersaw**, **OZ Platinum** and **SF Clarinet** use Harmonic. CM Diddly targets 100% and the other six target 70%. All other sounds, including **Glass Pluck** and **Default**, start with Morph off.

## Choose an input mode

Helm’s **Input** selector determines what starts a note. **Loading a factory preset also sets Input.** To play from a MIDI keyboard, load the sound first and then choose **Input → MIDI**.

| Helm Input | How it plays | Factory presets |
| --- | --- | --- |
| **JT Live** | You hear the string attack through Helm’s filter. Pitch CV follows slides and bends as the synth fades in. | 46, including Round Bass and Glass Pluck |
| **MIDI** | MIDI notes, velocity and pitch bend play the synth. The string attack and JT Live crossfade are inactive. | Select MIDI after loading a sound |
| **CV Gate** | Pitch CV sets the pitch. The note sustains while Trigger CV stays high. | CV Gate Bass |
| **CV Trigger** | A trigger starts a note at the pitch set by Pitch CV. Helm’s **Live → Pulse ms** sets its duration. | CV Pulse |

JT sends a short trigger pulse. For sustained bass notes, start with **JT Live**. For **CV Trigger**, turn JT’s **Sync** on so the pulse arrives when the pitch locks. Switch Sync off again for JT Live to hear the pluck immediately.

### Try a MIDI chord from your bass

1. Connect the sixth cable and load **Live + MIDI / CV → Round Bass**. Switch **Input** from **JT Live** to **MIDI**. The preset starts with one voice.
2. In Helm, set **Live → MIDI → Voices** to **3**. Helm Bass 10.0 supports up to 20 MIDI voices. Use fewer on a busy board.
3. In JT, set **MIDI → Hold Mode** to **Stack** and turn **Hold** on. Play three different notes one at a time. JT holds up to three notes together and disables pitch bend while stacking. Press **Release** to silence them.

For single-note MIDI playing, turn **Hold** off and match JT’s **Bend Range** to Helm’s **Bend st**. With [MIDI Confirm](#bass-tracking-improvements) on, JT may send the MIDI note slightly after Pitch CV locks. See the [JT MIDI controls](docs/CONTROLS.md#jt-midi-and-cv) for Latch and other options.

**If a held MIDI chord fades when you mute the strings**, check **Live → Envelope CV**. The envelope can still affect volume and filter cutoff in MIDI mode. Set **To level** and **To cut st** to zero to make the sound independent of the bass envelope.

## Explore the presets

![Helm factory banks and user presets](docs/images/presets.jpg)

The **Factory** browser groups the 48 sounds and Default into Synth Bass (18), Rhythmic (6), Lead Synth (7), Pad (3), Keys (6) and Live + MIDI / CV (9 including Default). Save a sound in the MOD settings to find it under **My presets**.

Try **Rhythmic → CM Kleer Arp**. Hold one bass note, choose **Rhythm → Clock → Host** and change the Dwarf tempo. The arpeggiator and delay follow the tempo. JT’s **Sync** controls when a note starts, so you can leave it off while using the host clock.

For a different rhythm, try **SF Brass Soft Stutter**. Set **Repeat** to 1/16 and **Resample** to 1/4. Helm repeats a short slice of the note and takes a fresh slice on each quarter note.

[JT Legato](docs/images/jt-legato.png) · [JT MIDI controls](docs/images/jt-midi.png) · [Rhythm](docs/images/rhythm.jpg) · [Live and FX](docs/images/live.jpg) · [Voices](docs/images/voices.jpg) · [Motion](docs/images/motion.jpg) · [Matrix](docs/images/matrix.jpg) · [Steps](docs/images/steps.jpg)

## Bass tracking improvements

JT Bass MIDI CV builds on the YIN pitch detector in [Jonas Temple’s JTBassMIDI](https://github.com/jtemple967/JTBassMIDI/tree/c0b47b3). The Dwarf version handles the pluck, continuous pitch and MIDI note separately. With **Sync** off, the pluck triggers Helm while JT is still finding the pitch.

- **Low notes and hard attacks.** JT uses the first 30 ms to classify the attack. For clean plucks, a second detector uses an absolute difference function (ADF) to compare short sections of the waveform. Three consistent ADF readings can establish pitch early, especially on low strings. For hard attacks, JT cross-checks YIN estimates from 6 ms and 15 ms windows.
- **Repeated notes.** **Repluck** listens for a fresh attack and compares the waveform with the previous cycle. It can catch another pluck of the same note while the string is still ringing. Raise it if JT misses repeats, or lower it if one pluck triggers twice.
- **Slides and bends.** Once locked, JT checks large pitch jumps against subsequent readings to reject stray octave errors. **Pitch Glide** smooths the changes you hear through Pitch CV.
- **MIDI note selection.** If the first estimate comes very early or falls near the boundary between two notes, **MIDI Confirm** gives JT another 26 ms to choose the MIDI note. Pitch CV is already available during that check.

On ARM64, the [tracker](jt/tracker.c) uses NEON to check several possible periods in parallel and reuses calculations across the two YIN windows.

## Test results and limitations

**On MOD Dwarf**, development builds of the pair were tested with a bass guitar. The release packages have separate offline tests. CPU load varies by patch. Check the Dwarf’s CPU meter with your own pedalboard, especially when using unison, long releases or reverb.

**In an earlier desktop test** with 24 recorded bass notes, the first pitch CV appeared **31–83 ms after the JT trigger**, with a median of **44 ms**. You can hear the string during this interval. One low B recording showed a brief pitch error of about one semitone.

In an earlier [repeated-note test at 120 BPM](docs/measurements/jt-arm64.txt), JT detected **46 of 48 plucks** within 100 ms of each expected beat. With **Crossfade** on, the bass signal returned to full level for every detected pluck.

The plug-ins also passed ARM64 tests, and the installer passed tests against a simulated device. The [offline CPU measurements](docs/TESTS.md) describe the two processing calls on Dwarf. End-to-end playing latency is unmeasured. See [measurements and test methods](docs/TESTS.md).

## Downloads and documentation

The files below include the documentation from this branch. If you downloaded the installer from [Releases](https://github.com/awkinnunen/Helm-Bass-Synth-Suite/releases), use the checksums attached to that release.

| File | Contents |
| --- | --- |
| [Helm-Bass-Synth-Suite.zip](downloads/Helm-Bass-Synth-Suite.zip) | USB installer for both plug-ins |
| [JTBAssMIDI-CV.tar.gz](downloads/JTBAssMIDI-CV.tar.gz) | Tracker and MOD panel |
| [Helm-Synth-for-bass.tar.gz](downloads/Helm-Synth-for-bass.tar.gz) | Synth, MOD panel and 48 presets |
| [Helm-Bass-Synth-Suite.modpedalboard](downloads/Helm-Bass-Synth-Suite.modpedalboard) | Example board with three snapshots |
| [Helm-Bass-Web.html](downloads/Helm-Bass-Web.html) | Standalone offline web player |
| [Helm-Bass-Web-Source.zip](downloads/Helm-Bass-Web-Source.zip) | Web player source, headers and build instructions |
| [Source.zip](downloads/Source.zip) | Source code, build scripts, documentation and audio demos |
| [SHA256SUMS](downloads/SHA256SUMS) | Checksums for all seven downloads |

[Playing and control guide](docs/CONTROLS.md) · [Build and test instructions](docs/BUILD.md) · [User guide in Finnish](docs/FI.md) · [Release notes](RELEASE.md)

## Credits

The suite adapts Jonas Temple’s JTBassMIDI and Matt Tytel’s Helm. The code is licensed under [GPL-3.0-or-later](COPYING). The 40 adapted Helm factory patches are licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See [credits and changes](NOTICE.md) and [per-patch attribution](FACTORY.txt).
