# Helm Bass Synth Suite

**Play a synthesizer with your bass guitar on MOD Dwarf.** You hear the pluck through Helm’s filter while JT finds the pitch. Once JT locks onto the note, the synth fades in as the string fades out. You can set the two fade times independently.

[Download the USB installer](https://github.com/awkinnunen/Helm-Bass-Synth-Suite/releases/download/v1.0.0-mod.1/Helm-Bass-Synth-Suite.zip) · [Listen to the demos](#listen) · [Set up your Dwarf](#install-on-mod-dwarf) · [CV or MIDI?](#choose-an-input-mode) · [Control guide](docs/CONTROLS.md) · [Build from source](docs/BUILD.md)

**Version 1.0.0 · JT 0.14 and Helm 0.18 · [Test results](#test-results-and-limitations)**

[Install JT](https://builder.mod.audio/install/2i1o6eb9) · [Install Helm](https://builder.mod.audio/install/7pr7_j2z)

For MOD Cloud Builder, save your board and turn down the volume. Connect the device over USB and install both plug-ins. The Dwarf USB installer below includes the same two Dwarf builds.

The suite includes two LV2 plug-ins and 48 presets. The tracker follows one bass note at a time. You can also play Helm with a MIDI keyboard or use JT to control another instrument.

| JT Bass MIDI CV | Helm Synth for bass |
| --- | --- |
| ![JT Live panel with pitch lock, input level and fade controls](docs/images/jt-live.png) | ![Helm Synth panel with oscillators, filters and envelopes](docs/images/synth.jpg) |
| Tracks pitch, playing dynamics and the start of each note. Sends audio, MIDI and control voltage (CV) signals. | Shapes your sound with two oscillators, a sub oscillator, filters, modulation, an arpeggiator, stutter, delay and reverb. |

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

4. Once the installer confirms both plug-ins, reload the editor with **Ctrl+Shift+R**. Add **JT Bass MIDI CV** and **Helm Synth for bass** to the board.

To check the download offline, add `--check` to the command. To preview the installation on a connected Dwarf, add `--dry-run`. To install just one plug-in, use `--only jt` or `--only helm`.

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

**Optional sixth cable** — Connect **JT MIDI Out → Helm MIDI In** to switch between JT Live and MIDI presets without rewiring. You can leave all six cables connected. In JT Live, Helm ignores MIDI notes and pitch bend, so the MIDI cable won’t trigger a second note.

## Play your first note

1. In Helm, choose **Presets → Factory → Synth Bass → MT Filtered Bass 1**. Check that **Input** is set to **JT Live**.
2. On JT’s **Live** tab, turn **Crossfade** on and leave **Sync** off. This lets the pluck through while JT tracks the note.
3. Pluck one string and let it ring. Watch **Pitch Lock** on JT. When it lights up, listen for the synth taking over.

With the default fade times, **Synth In** brings the synth up over 10 ms and **Bass Out** fades the string out over 120 ms. Both start when the pitch locks. If JT cannot find a pitch, the bass stays audible.

For a more distinct string attack, lengthen **Bass Out**. If the note gets too loud when both sounds overlap, shorten **Bass Out** or lower JT’s **Gain**. Pluck again after switching **Crossfade** to hear the change.

## Choose an input mode

Helm’s **Input** selector determines what starts a note. **Loading a factory preset also sets Input.** If the bass goes silent after a preset change, check this setting first. With only the five cables shown above, select **JT Live** after loading a MIDI preset, then pluck again.

| Helm Input | How it plays | Factory presets |
| --- | --- | --- |
| **JT Live** | You hear the string attack through Helm’s filter. Pitch CV follows slides and bends as the synth fades in. | 44, including MT Filtered Bass 1 and CM Kleer Arp |
| **MIDI** | MIDI notes, velocity and pitch bend play the synth. The string attack and JT Live crossfade are inactive. | Round Bass, Glass Pluck |
| **CV Gate** | Pitch CV sets the pitch. The note sustains while Trigger CV stays high. | CV Gate Bass |
| **CV Trigger** | A trigger starts a note at the pitch set by Pitch CV. Helm’s **Live + FX → Pulse ms** sets its duration. | CV Pulse |

JT sends a short trigger pulse. For sustained bass notes, start with **JT Live**. For **CV Trigger**, turn JT’s **Sync** on so the pulse arrives when the pitch locks. Switch Sync off again for JT Live to hear the pluck immediately.

### Try a MIDI chord from your bass

1. Connect the sixth cable and load **Live + MIDI / CV → Round Bass**. This preset selects **MIDI** and starts with one voice.
2. In Helm, set **Live + FX → MIDI → Voices** to **3**. Helm supports up to eight MIDI voices.
3. In JT, set **MIDI / Advanced → Hold Mode** to **Stack** and turn **Hold** on. Play three different notes one at a time. JT holds up to three notes together and disables pitch bend while stacking. Press **Release** to silence them.

For single-note MIDI playing, turn **Hold** off and match JT’s **Bend Range** to Helm’s **Bend st**. With [MIDI Confirm](#bass-tracking-improvements) on, JT may send the MIDI note slightly after Pitch CV locks. See the [JT MIDI controls](docs/CONTROLS.md#jt-midi-and-cv) for Latch and other options.

**If a held MIDI chord fades when you mute the strings**, check **Live + FX → Envelope CV**. The envelope can still affect volume and filter cutoff in MIDI mode. Set **To level** and **To cut st** to zero to make the sound independent of the bass envelope.

## Explore the presets

![Helm factory banks and user presets](docs/images/presets.jpg)

The **Factory** browser groups the 48 presets into Synth Bass (18), Rhythmic (6), Lead Synth (7), Pad (3), Keys (6) and Live + MIDI / CV (8). Save a sound in the MOD settings to find it under **My presets**.

Try **Rhythmic → CM Kleer Arp**. Hold one bass note, choose **Rhythm → Clock → Host** and change the Dwarf tempo. The arpeggiator and delay follow the tempo. JT’s **Sync** controls when a note starts, so you can leave it off while using the host clock.

For a different rhythm, try **SF Brass Soft Stutter**. Set **Repeat** to 1/16 and **Resample** to 1/4. Helm repeats a short slice of the note and takes a fresh slice on each quarter note.

[JT MIDI controls](docs/images/jt-midi.png) · [Rhythm](docs/images/rhythm.jpg) · [Live and FX](docs/images/live.jpg) · [Voices](docs/images/voices.jpg) · [Motion](docs/images/motion.jpg) · [Matrix](docs/images/matrix.jpg) · [Steps](docs/images/steps.jpg)

## Bass tracking improvements

JT Bass MIDI CV builds on the YIN pitch detector in [Jonas Temple’s JTBassMIDI](https://github.com/jtemple967/JTBassMIDI/tree/c0b47b3). The Dwarf version handles the pluck, continuous pitch and MIDI note separately. With **Sync** off, the pluck triggers Helm while JT is still finding the pitch.

- **Low notes and hard attacks.** JT uses the first 30 ms to classify the attack. For clean plucks, a second detector uses an absolute difference function (ADF) to compare short sections of the waveform. Three consistent ADF readings can establish pitch early, especially on low strings. For hard attacks, JT cross-checks YIN estimates from 6 ms and 15 ms windows.
- **Repeated notes.** **Repluck** listens for a fresh attack and compares the waveform with the previous cycle. It can catch another pluck of the same note while the string is still ringing. Raise it if JT misses repeats, or lower it if one pluck triggers twice.
- **Slides and bends.** Once locked, JT checks large pitch jumps against subsequent readings to reject stray octave errors. **Pitch Glide** smooths the changes you hear through Pitch CV.
- **MIDI note selection.** If the first estimate comes very early or falls near the boundary between two notes, **MIDI Confirm** gives JT another 26 ms to choose the MIDI note. Pitch CV is already available during that check.

On ARM64, the [tracker](jt/tracker.c) uses NEON to check several possible periods in parallel and reuses calculations across the two YIN windows.

## Test results and limitations

**On MOD Dwarf**, both plug-ins worked together in a playing test. CPU load varied by patch and stayed manageable with the sounds tested. Check the Dwarf’s CPU meter with your own pedalboard, especially when using unison, long releases or reverb.

**In a desktop test** with 24 recorded bass notes, the first pitch CV appeared **31–83 ms after the JT trigger**, with a median of **44 ms**. You can hear the string during this interval. One low B recording showed a brief pitch error of about one semitone.

In a separate [repeated-note test at 120 BPM](docs/measurements/jt-arm64.txt), JT detected **46 of 48 plucks** within 100 ms of each expected beat. With **Crossfade** on, the bass signal returned to full level for every detected pluck.

The plug-ins also passed ARM64 tests, and the installer passed tests against a simulated device. We have no measured CPU percentages or end-to-end latency figures for the Dwarf. See [measurements and test methods](docs/TESTS.md).

## Downloads and documentation

The files below include the documentation from this branch. If you downloaded the installer from [Releases](https://github.com/awkinnunen/Helm-Bass-Synth-Suite/releases), use the checksums attached to that release.

| File | Contents |
| --- | --- |
| [Helm-Bass-Synth-Suite.zip](downloads/Helm-Bass-Synth-Suite.zip) | USB installer for both plug-ins |
| [JTBAssMIDI-CV.tar.gz](downloads/JTBAssMIDI-CV.tar.gz) | Tracker and MOD panel |
| [Helm-Synth-for-bass.tar.gz](downloads/Helm-Synth-for-bass.tar.gz) | Synth, MOD panel and 48 presets |
| [Source.zip](downloads/Source.zip) | Source code, build scripts, documentation and audio demos |
| [SHA256SUMS](downloads/SHA256SUMS) | Checksums for all four downloads |

[Playing and control guide](docs/CONTROLS.md) · [Build and test instructions](docs/BUILD.md) · [User guide in Finnish](docs/FI.md) · [Release notes](RELEASE.md)

## Credits

The suite adapts Jonas Temple’s JTBassMIDI and Matt Tytel’s Helm. The code is licensed under [GPL-3.0-or-later](COPYING). The 40 adapted Helm factory patches are licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See [credits and changes](NOTICE.md) and [per-patch attribution](FACTORY.txt).
