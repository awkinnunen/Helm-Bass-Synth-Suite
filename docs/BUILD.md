# Building Helm Bass Synth Suite

Use a clean project directory. The repository and the release kit include both ARM64 bundles in `downloads/`. The standalone `Source.zip` contains source and examples only. Unzip it and enter `Helm-Bass-Synth-Suite/` before running the commands below.

## Panel sources

The MOD and browser builds share `helm/ui/base.js`, `helm/ui/base.css`, `helm/ui/routing.js` and `web/graphs.js`. After editing the panel, run `python3 -B tools/live_panel.py` to include the MOD meter adapter. Refresh tooltips with `node tools/hints.cjs`. The generated files are included for builders without Node.

## Native Linux build

The native build needs GCC, G++, Make, Python 3.10 or later and LV2 headers. On Debian or Ubuntu, install the following packages.

```bash
sudo apt-get install build-essential lv2-dev python3 python3-rdflib binutils file
bash tools/build.sh
bash tools/native.sh
```

The build produces `build/JTBassMIDICVFast.lv2` and `build/HelmBassLiveFast.lv2` for the local machine. The bundle directories and LV2 URIs are stable internal identifiers. The MOD editor displays **JT Bass MIDI CV** and **Helm Bass**. Set `LV2_INCLUDE` to a directory containing `lv2/core/lv2.h` if the headers are outside the system include path. Set `JOBS` to limit parallel compiler jobs.

For the 10.0 development build, run `FULL_BANK=1 bash tools/native.sh` with Python 3.9 or newer. This also checks every Original preset in MIDI and JT Live, both import formats, hot switching, pressure, CC1, Envelope CV and the modulation depth limits.

The stereo test isolates all five sources and checks hard pans, simultaneous tones, live automation, Stutter, LFO or CV routing, unison, alternating arp and delay, mono bass and width after reverb. The original 221 port indices and 49 modulation destinations retain their order. The eleven optional trailing inputs occupy indices 221–231. The first ten add destinations 50–59. Mono Hz is an assignable LV2 control outside the route list.

The native tests use an LV2 host built from the included C++ sources. They check the engine, clock, rhythm, both Morph modes at 44.1, 48 and 96 kHz, preset audio at two gate lengths and both plug-ins processing the bundled WAV with JT Crossfade on and off. With rdflib installed, the tests also parse the bank definitions and check preset ranges. The fallback parser reads the preset generator's format for render tests only.

The build runs `helm/dwarf/generate.py` from its own directory to rebuild the port IDs and preset metadata from the included patches. The MOD panels are checked in. Edit the JT panel directly in its LV2 directory. To regenerate the Helm panel after a layout change, use `python3 -B helm/ui/panel.py build/HelmBassLiveFast.lv2` with rdflib. Review the generated icon and MOD metadata. Copy the updated icon into `helm/ui/generated/` and the MOD metadata into `helm/ui/modgui.ttl` before rebuilding. Build the browser player as described in [web/README.md](../web/README.md). Run `node web/test-routing.cjs` with Playwright and a Chromium browser to check pointer, keyboard, touch and preset behavior.

## Dwarf cross-build

On Linux x86-64, use Docker and the native dependencies above. The wrapper uses the Ubuntu 18.04 ARM64 cross-toolchain and requires network access to the base image and its package repositories. It replaces the output under `build/`. Run it in a separate clean checkout if you also need a native build.

```bash
bash tools/dwarf.sh
```

The wrapper checks the ELF architecture and required GLIBC versions, then writes two archives in build/. The published Dwarf packages use an AArch64 GCC 6.4 toolchain and require GLIBC 2.17. The 1.2.1 packages contain JT Bass MIDI CV at LV2 2.4 and Helm Bass at LV2 4.2. The MOD Cloud Builder packages use MOD’s own toolchains. Test new binaries on ARM64 before distributing them.

## Builder and pedalboard

See the [builder recipes](../mod-plugin-builder/README.md). For new bundles, run `python3 tools/board.py build build` after building, then follow the [board export instructions](../example/README.md). The packer expects downloads/Helm-Bass-Synth-Suite.modpedalboard to be available.

## Web and panel help

The MOD panels use native titles. After generating the panels or updating web/hints.js, run `node tools/hints.cjs` before building the bundles. Follow [the web instructions](../web/README.md) to create the public HTML and source archive in build/web. Use Node.js 20 or later for the checks.

## Package the release

To repackage the supplied binaries, leave the two archives in `downloads/` in place. If starting with the source-only archive, first put both component archives there. For new ARM64 binaries the commands are as follows.

```bash
mkdir -p downloads
cp build/JTBAssMIDI-CV.tar.gz build/Helm-Synth-for-bass.tar.gz downloads/
```

Run the packer and test the installer without connecting hardware.

```bash
python3 -B tools/pack.py
bash tools/pack_check.sh
```

The packer includes the exact source archive inside the executable ZIP, embeds SHA-256 digests of the two bundle files and writes `downloads/SHA256SUMS`. Keep the target revisions in `installer/install.py` and the version label in the workflow in sync with any new release.

## Repeat the tracking measurements

The short five-cable test uses the included audio file. To regenerate the four examples and the 24-note measurements, obtain the [original bass recordings](../NOTICE.md#audio) at the linked revision. From the sample repository, copy the required files to a single folder.

```bash
mkdir -p /path/to/takes
cp Samples/darkblack/reg/darkblack_{b1,e2,a2,g2,g3,g4}_mf_rr{1,2}.wav /path/to/takes/
cp Samples/babyblue/reg/babyblue_{b1,e2,a2,g2,g3,g4}_f_rr{1,2}.wav /path/to/takes/
```

Replace `/path/to/takes` with your own folder. In the native build directory at the root of the Helm Bass Synth Suite project, run `python3 -B tools/demos.py /path/to/takes` after the native tests. It uses the original 24-bit mono WAVs, linearly resamples to 48 kHz, applies short fades and writes listening copies in `build/demo/`. Each WAV is normalized independently to 71% of full scale. Timing varies by machine. See [measurements](TESTS.md).

## GitHub release

The release workflow runs on a push to main with the exact commit message `Release Helm Bass Synth Suite 1.2.1`. It can also be started manually from main with **Actions → Release Helm Bass Synth Suite → Run workflow**, or by pushing the **v1.2.1** tag. Use one method per release. The workflow tests a fresh x86-64 build and the distributed ARM64 binaries on GitHub-hosted Linux runners. Both checks must pass before the release job attaches the eight prepared files. The release step needs write access to contents via the repository workflow token.
