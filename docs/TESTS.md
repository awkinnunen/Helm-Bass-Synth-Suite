# Tracking and DSP tests

## Release 1.2.1

The bank test checks the input mode, Morph mode, amount, ranges and 179 stored controls of each of the 48 factory sounds. It checks the revised attack level of Round Bass and the filter, drive, space and level of CM Grit Bass. The simulated Dwarf starts with JT 2.4 and Helm 4.0, upgrades only Helm to 4.2 and skips both on a second run. The release keeps the audio, CV and performance checks below.

I tested the eight revised sounds in the Dwarf archive from [the 1.2.1 release](https://github.com/awkinnunen/Helm-Bass-Synth-Suite/releases/tag/v1.2.1) and in the [MOD Cloud Builder packages](https://awkinnunen.github.io/audio-plugins/#helm) for Dwarf, Duo X and Duo. The host ran JT and Helm together under ARM emulation at 48 kHz with the included five-second bass riff. Crossfade and Sync were off. All 32 renders produced finite stereo output without clipping. The seven Morph sounds captured the string and Glass Pluck kept Morph off. These runs check signal behaviour. They do not measure device CPU load or latency.

## Release 1.2.0

The ARM64 job in [the release workflow](../.github/workflows/release.yml) checks the shipped binaries against the two 1.1.0 archives, pinned by SHA-256. It renders all three pedalboard snapshots at 48 kHz in 128-frame blocks on one core. The seven output channels must match byte for byte with the meter connected and disconnected. Each case warms up once. The test alternates the order of nine timed repetitions and reports median thread CPU usage for JT and Helm, the 99th percentile block cost and the highest block cost.

The release check stops on a mean increase greater than the larger of 0.35 percentage points or 8% relative, or on a p99 increase greater than the larger of 0.75 points or 15%. This is a relative comparison on a Linux ARM runner. It excludes MOD host, networking and browser rendering. The earlier pedalboard measurements below use different hardware and builds.

The optional LV2 port carries a read-only vector at up to 16 Hz while audible. The MOD panel decodes the data in the browser. The Live graphs button controls drawing locally. In the web player the worker can also stop collecting graph data. The tests in `web/test-graphs.cjs` check graph motion, bypass, loop boundaries, reduced motion, pitch lock timing and full screen.


## Playing on MOD Dwarf

Development builds, including Morph, were played on a physical Dwarf. The historical tests below describe the versions used for each measurement. The release bundles were checked offline, with a simulated installer and with ARM emulation. Extended listening and end-to-end latency measurements remain open.

## Morph tests · 26 December 2026

The [LV2 test](../tests/morph.cpp) passed on Linux and under AArch64 QEMU at 44.1, 48 and 96 kHz. It measures the spectrum of the processed signal, including the 32nd harmonic. It checks capture timing, phase rotation, tilt, odd harmonics, protected partials, freeze and recapture, envelope, sweep direction and curve, JT octave matching, silent input and leaving JT Live. It uses block sizes from 1 to 256 samples.

Both packaged ARM64 libraries also processed the [included recording](audio/01-input.wav) together in QEMU at 48 kHz. With JT Crossfade off, the three Morph modes produced different audio with identical JT signals. With Morph off, the native output for all three board snapshots matched the earlier native build sample for sample, including when a host only connected the original ports.

| Morph mode | Median Helm processing time as a percentage of audio duration on desktop |
| --- | ---: |
| Off | 1.113% |
| Waveform | 1.162% |
| Harmonic, 32 partials | 1.172% |

The native host timed Helm alone using MT Filtered Bass 1, 48 kHz, 128 frames, JT Crossfade off, Fade ms 0 and Keep bass 0. Each mode had a warm-up and 12 timed renders in rotating order. These figures describe average processing time on the test computer. They do not predict Dwarf load or peak callback time. Harmonic builds one partial per eight samples and reuses the tables during the sweep. At 48 kHz the full table takes about 5.3 ms of audio to prepare after capture. Pitch detection runs separately.

## Dwarf measurements · 16 December 2026

The five-second bass demo ran through the installed DSP libraries in an offline host on Dwarf at 48 kHz with 128-frame buffers. The host timed the processing thread on CPU 3, with audio, four CV connections and MIDI. The two middle columns show CPU time divided by audio duration, expressed as a percentage of one core. Each is a single run. The last column is a separate reading of the whole Dwarf board in the final snapshot recall test at 256 frames. The test did not inject the demo into the live signal path.

| Snapshot | JT | Helm | Live board DSP |
|---|---:|---:|---:|
| MT Filtered Bass 1 | 5.19% | 55.05% | 53.6% |
| CM Kleer Arp | 5.05% | 40.72% | 45.5% |
| SF Brass Soft Stutter | 5.09% | 50.10% | 52.8% |

Each snapshot uses one unison voice per oscillator, no internal reverb and 80% of the original output control value. The factory presets remain unchanged. Reloading a factory preset restores the original values and may increase CPU use. In the same offline test, the unmodified pairs used 81.8%, 66.1% and 75.7% of a core respectively.

During the initial hardware trials the XRUN counter rose by 15 with the full presets and another 12 during the first lighter-board trial including the return to the previous board. In a repeat without probing JACK connections during each snapshot, the counter stayed at 27. All nine connections and all 189 parameter values in each snapshot matched. The cause of the earlier overruns is unresolved. Allow headroom and test at performance levels before using the board live.

To recreate the offline inputs, build the board and run `python3 tests/board_inputs.py`. Compile tests/pair.cpp with DWARF_PROFILE defined on AArch64. Supply the two libraries and the corresponding settings file, then feed riff.f32 to standard input. The host writes audio traces to standard output and reports the two percentages on standard error.

Both final ARM64 bundles passed the three-sound pairing test under QEMU. The ARM64 synth passed the clock and rhythm tests and all 48 original sounds at both gate lengths without detected clipping. The panel test covered the new Default preset as well.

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

Earlier Chromium tests with [MOD UI](https://github.com/mod-audio/mod-ui/tree/11f8f52653e69996ad95b30168bb4798a748c6a3) exercised the two JT pages, 21 controls, note and envelope meters, and MIDI release. The Helm test covered eight pages, 166 controls, eight jacks, 48 presets, the user bank, host tempo, waveform selection and bypass. See the [panel test run](https://github.com/awkinnunen/Helm-Bass-Synth-Suite/actions/runs/49380591532).

For Helm 0.18 the MOD scanner found 181 control inputs including host BPM, two monitored outputs and 49 preset entries. A separate test with a simulated panel DOM exercised all nine tabs, 180 visible controls, the 11 Morph knobs, capture and Freeze status, and 32 harmonic bars. The new browser test still needs a full run. The existing screenshots show the earlier panel.

## Physical Dwarf checklist

Start with an empty pedalboard and preview the installation with `--dry-run`. After installation, confirm both panels, 48 presets and all five cables. Check a sustained low B, repeated eighth notes and slides. Change host BPM with CM Kleer Arp, then switch to SF Brass Soft Stutter. Check load, audible clicks and dropouts. Save the new board, reload it and verify the connections. Measure input-to-output latency with a recorded reference and the device outputs. Compare Morph Off, Waveform and Harmonic on the same patch with JT Crossfade off. Check capture, Freeze, Split, low notes, screen layout, peak CPU and dropouts.

See [build and test instructions](BUILD.md) for the automated checks.
