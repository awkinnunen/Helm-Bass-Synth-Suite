# JT Bass MIDI CV 6.2 and Helm Bass 10.0

This is a source candidate for MOD Dwarf. The prebuilt downloads in the main repository still belong to the previous tagged release. Use the candidate packages built from this tree for testing. Save a copy of the current pedalboard and user presets before changing plug-ins.

## Playing the new controls

Keep the existing JT to Helm audio, pitch, envelope, trigger and fade connections. The two plug-in URIs and all 40 JT and 232 previous Helm port numbers are unchanged. Helm appends 14 optional controls. An old host can leave them disconnected. Four waveform choices and extra modulation endpoints extend their menus at the end. Take a separate copy of a board saved with new controls before trying to open it on an old build.

* **Steps** can latch a bass note at a step boundary or play the stored value. Switch on Static/Follow in JT Live. The buttons marked S and F select stored and following steps. Use Set JT pitch to configure the pitch routing for the scale controls. Follow uses the incoming bass independently of the scale. All S and All F override the pattern without erasing it.
* **Motion** supplies LFO 3, including random shapes and step sync. The curve is a preview. The existing display packet carries no live LFO 3 telemetry.
* **Voices** and **Synth** offer four built-in WaveEdit banks. Use WT Position or a modulation destination for each oscillator. User WAV loading and removal are available in the Study browser player. The Dwarf build stores only the four built-in banks.
* **Presets** includes a relative CPU filter for 48 programs, Default and the 274 Original sounds. The web Study library also provides two example patches and a parameter-based estimate for edited sounds.

![Static and following steps](images/steps.jpg)

## Profiling

The candidate uses direct NEON input loads in YIN, a vectorized peak search for replucks, cached output buffers and a gain shortcut, an active-voice preparation loop, and contiguous delay-buffer spans for comb and allpass filters. The ARM comparison of the five changes together on the same Study engine ran 325 sounds on two four-second 48 kHz mono inputs. It counted 12.1% fewer application instructions in total. Both stereo output fingerprints matched for every sound.

The device classification uses a separate build of the 6.2 and 10.0 LV2 code, GCC 6.4 and QEMU 10.2.1 with the Cortex-A35 CPU model. Probes count instructions in the optimized assembly of the application without LTO. Library internals, initialization and the display worker are excluded. The higher of the two mean instruction counts per stereo frame sets the class, rounded up. P99 uses both clips and 256-frame blocks. The original classification thresholds are fixed so the effect of changes is visible.

| Class | Instructions per frame | Public bank | Study examples |
| --- | ---: | ---: | ---: |
| Light | below 1710 | 113 | 0 |
| Medium | 1710 to 2429 | 159 | 2 |
| Heavy | 2430 and above | 51 | 0 |

AArch64 emulation does not establish hardware CPU usage, xrun margins or subjective tracking. Check those on an actual Dwarf before tagging. An extended sanitizer stress test identified two older floating-point to unsigned conversions in the sub-oscillator phase code in fixed_point_oscillator.cpp. The comparison with Helm 8.0 on AArch64 matched across 184,320 samples. Other compilers may behave differently. Investigate this portability issue before a wider release.

## Build and verify

Use the [build instructions](BUILD.md) and the [browser instructions](../web/README.md). Run from the repository root. The Study player runs offline. The separate web/study layer also builds from the web source archive. The device UI and the classic browser panel are separate, so regenerating the device controls does not change the browser layout.

~~~sh
bash tools/build.sh
FULL_BANK=1 bash tools/native.sh
python3 tools/live_panel.py --check
node tools/hints.cjs --check
bash web/build.sh
node web/test-engine.cjs build/web/Helm-Bass-Web.html
~~~

For a cross build, set CC, CXX and STRIP to the AArch64 toolchain commands, set LV2_INCLUDE to the LV2 headers directory and build in a fresh checkout. The candidate used the Buildroot stable-2018.02-2 AArch64 glibc toolchain with Cortex-A35 tuning for Helm. Run tools/pack_check.sh after assembling a fresh set of candidate downloads. The installer accepts --check for offline integrity checks and --dry-run to inspect a connected Dwarf. It never needs a GitHub access token.
