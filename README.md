# Helm Bass Synth Suite

**Play a synthesizer with your bass guitar on MOD Dwarf.** You hear the pluck through Helm’s filter while JT finds the pitch. Once JT locks onto the note, the synth fades in as the string fades out. You can set the two fade times independently.

[Download the USB installer](https://github.com/awkinnunen/Helm-Bass-Synth-Suite/releases/download/v1.0.0/Helm-Bass-Synth-Suite.zip) · [Listen to the demos](#listen) · [Set up your Dwarf](#install-on-mod-dwarf) · [Control guide](docs/CONTROLS.md) · [Build from source](docs/BUILD.md)

**Version 1.0.0 · First public release.** The suite includes two LV2 plug-ins and 48 presets. The tracker follows one bass note at a time. You can also play Helm with a MIDI keyboard or use JT to control another instrument.

| JTBAssMIDI CV | Helm Synth for bass |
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

4. Once the installer confirms both plug-ins, reload the editor with **Ctrl+Shift+R**. Add **JTBAssMIDI CV** and **Helm Synth for bass** to the board.

To check the download offline, add `--check` to the command. To preview the installation on a connected Dwarf, add `--dry-run`. To install just one plug-in, use `--only jt` or `--only helm`.

## Connect the plug-ins

Connect the board’s bass input to **JT In**. Route **Helm Left** and **Right** to the board outputs. In the editor, draw the five connections shown below.

![JT sends audio, pitch, envelope, trigger and synth fade to Helm](docs/wiring.svg)

| JT output | Helm input | What it carries |
| --- | --- | --- |
| OUT | Bass In | The string attack and any JT Thru FX |
| Pitch CV | Pitch CV | Pitch, including slides |
| Envelope CV | Envelope CV | How loudly you play |
| Trigger CV | Trigger CV | The start of each note |
| FAD | Synth Fade CV | How quickly the synth fades in |

## Play your first note

1. In Helm, choose **Presets → Factory → Synth Bass → MT Filtered Bass 1**. Check that **Input** is set to **JT Live**.
2. On JT’s **Live** tab, turn **Crossfade** on and leave **Sync** off. This lets the pluck through while JT tracks the note.
3. Pluck one string and let it ring. Watch **Pitch Lock** on JT. When it lights up, listen for the synth taking over.

With the default fade times, **Synth In** brings the synth up over 10 ms and **Bass Out** fades the string out over 120 ms. Both start when the pitch locks. If JT cannot find a pitch, the bass stays audible.

For a more distinct string attack, lengthen **Bass Out**. If the note gets too loud when both sounds overlap, shorten **Bass Out** or lower JT’s **Gain**. Pluck again after switching **Crossfade** to hear the change.

## Explore the presets

![Helm factory banks and user presets](docs/images/presets.jpg)

The **Factory** browser groups the 48 presets into Synth Bass (18), Rhythmic (6), Lead Synth (7), Pad (3), Keys (6) and Live + MIDI / CV (8). Save a sound in the MOD settings to find it under **My presets**.

Try **Rhythmic → CM Kleer Arp**. Hold one bass note, choose **Rhythm → Clock → Host** and change the Dwarf tempo. The arpeggiator and delay follow the tempo. JT’s **Sync** controls when a note starts, so you can leave it off while using the host clock.

For a different rhythm, try **SF Brass Soft Stutter**. Set **Repeat** to 1/16 and **Resample** to 1/4. Helm repeats a short slice of the note and takes a fresh slice on each quarter note.

[JT MIDI controls](docs/images/jt-midi.png) · [Rhythm](docs/images/rhythm.jpg) · [Live and FX](docs/images/live.jpg) · [Voices](docs/images/voices.jpg) · [Motion](docs/images/motion.jpg) · [Matrix](docs/images/matrix.jpg) · [Steps](docs/images/steps.jpg)

## Test results and limitations

Across 24 recorded bass notes, the first pitch CV appeared **31–83 ms after the JT trigger**, with a median of **44 ms**. You can hear the string during this interval. One low B recording showed a brief pitch error of about one semitone.

The plug-ins passed ARM64 tests. The pair ran together on a desktop LV2 host. The installer passed tests against a simulated device. **The complete installation still needs testing on a physical Dwarf.** Device CPU usage and total input-to-output latency remain unmeasured. See [measurements and test methods](docs/TESTS.md).

## Downloads and documentation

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
