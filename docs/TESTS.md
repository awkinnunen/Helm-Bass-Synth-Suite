# Tracking and DSP tests

## Playing on MOD Dwarf

JTBAssMIDI CV and Helm Synth for bass worked together on a physical MOD Dwarf. CPU load varied by patch and was manageable during the playing test. Per-patch CPU percentages and end-to-end latency measurements for the Dwarf are unavailable. The timing and CPU figures below come from a Linux desktop.

## A bass attack and the first pitch estimate

A native Linux LV2 host ran both plug-ins at 48 kHz in 128-frame blocks, using the five connections in the [wiring diagram](wiring.svg). JT Crossfade was on, Sync was off and the fade times were 10 ms in and 120 ms out. Helm used MT Filtered Bass 1 in JT Live mode. Host tempo was 120 BPM.

The test used 24 isolated [Karoryfer bass recordings](../NOTICE.md#audio). For each of six notes, two takes from each of two basses played for 700 ms with 550 ms of silence between takes. The test measured the interval from the first trigger above 1 V to pitch CV above 0.1 V.

| Measured interval | Minimum | Median | Maximum |
| --- | ---: | ---: | ---: |
| Trigger to pitch CV | 31.27 ms | 44.24 ms | 82.58 ms |

The bass signal can carry the attack during this interval. The test excludes time before the trigger, hardware conversion, buffering and the time it takes the synth envelope to open. It cannot predict total playing latency or pitch accuracy for every technique.

All 24 takes were within 0.7 semitones of the sample label at first lock and 100 ms later. The first babyblue low B take deviated by 0.97 semitones at the intermediate 50 ms check. These three snapshots per take leave shorter excursions unmeasured. The separate JT repeat test detected 46 of 48 onset windows.

## Processing time on a desktop

Linux x86-64, AMD Ryzen 5 5600U, 48 kHz, 128 frames per call. Each demo ran seven times with a fresh pair of plug-in instances. A steady clock measured the time spent in the LV2 run calls divided by five seconds of audio. Each column gives its own median. For example, 1% represents about 50 ms of processing for the five-second clip on that machine.

| Sound | JT | Helm | Both |
| --- | ---: | ---: | ---: |
| MT Filtered Bass 1 | 0.16% | 1.08% | 1.23% |
| CM Kleer Arp | 0.15% | 0.90% | 1.05% |
| SF Brass Soft Stutter | 0.16% | 0.98% | 1.13% |

The first line in the [pair log](measurements/pair-linux.txt) covers the longer isolated-note run. The last three timings cover the riff. These averages exclude host and device overhead. They say little about the worst audio block. For the Dwarf, check the board CPU meter and listen for dropouts with long releases, unison, reverb and overlapping voices.

## Software checks

- The [JT ARM64 log](measurements/jt-arm64.txt) covers MIDI, pitch tracking, octave changes, gain and 108 fade renders.
- The Helm ARM64 logs cover [short notes](measurements/levels.txt), [sustained notes](measurements/sustain.txt), [tempo](measurements/clock.txt) and [rhythm](measurements/rhythm.txt). The render test exercises all 48 presets at both gate lengths.
- The native suite includes a five-cable run against three sounds using the [included bass recording](audio/01-input.wav). It checks for finite audio, overload, pitch lock, fade voltage, dry signal attenuation and audible synth output.
- Installer tests simulate the MOD API and check hashes, dry runs, single plug-in installs, version checks, retries, incomplete preset lists and incorrect hardware.

## MOD panels

Chromium tests with [MOD UI](https://github.com/mod-audio/mod-ui/tree/11f8f52653e69996ad95b30168bb4798a748c6a3) exercised the two JT pages, 21 controls, note and envelope meters, and MIDI release. The Helm test covered eight pages, 166 controls, eight jacks, 48 presets, the user bank, host tempo, waveform selection and bypass. See the [panel test run](https://github.com/awkinnunen/Helm-Bass-Synth-Suite/actions/runs/49380591532).

## Physical Dwarf checklist

Start with an empty pedalboard and preview the installation with `--dry-run`. After installation, confirm both panels, 48 presets and all five cables. Check a sustained low B, repeated eighth notes and slides. Change host BPM with CM Kleer Arp, then switch to SF Brass Soft Stutter. Check load, audible clicks and dropouts. Save the new board, reload it and verify the connections. Measure input-to-output latency with a recorded reference and the device outputs.

See [build and test instructions](BUILD.md) for the automated checks.
