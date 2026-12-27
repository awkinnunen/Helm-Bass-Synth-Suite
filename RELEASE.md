# Helm Bass Synth Suite 1.2.1

[Play in your browser](https://awkinnunen.github.io/audio-plugins/helm.html) · [Installation and controls](https://github.com/awkinnunen/Helm-Bass-Synth-Suite/blob/v1.2.1/README.md)

## Eight updated sounds for bass

The same 48 sounds are available on MOD and in the web player. Try these with a single bass line and listen to how the attack carries into the synth.

- **Live Blend**, **Round Bass** and **CM Grit Bass** start in Waveform mode at 70%. Round Bass brings the string attack forward with Attack level at 3. CM Grit Bass adds a resonant filter, revised drive, a touch of reverb and a new output level.
- **CM Diddly** uses Harmonic at 100%. **CM Supersaw**, **OZ Platinum** and **SF Clarinet** use Harmonic at 70%.
- **Glass Pluck** opens in JT Live with Morph off. **Round Bass** also moves from MIDI to JT Live. If you play either patch from a keyboard, select **Input → MIDI** after loading it.

## Upgrading from 1.2.0

Back up any sounds you want to keep before updating. The USB installer updates Helm Bass 4.0 to **4.2** and skips JT Bass MIDI CV if version **2.4** is already installed. This release keeps the existing plug-in and preset URIs, port layout, DSP code and Default preset. The other 40 factory programs are unchanged.

## Play a recording

Open **Helm-Bass-Web.html** for offline use. Press Space to start the included bass riff, or open a clean bass track. Drag to loop and press A or B to compare. The player runs JT and Helm locally and can export a stereo WAV. Hover over controls and tabs for English help, or press **i** to inspect them by touch.

## Play your bass on MOD

1. For the Dwarf USB installer, download **Helm-Bass-Synth-Suite.zip** and leave it zipped. Use Linux with Python 3.8 or later and iproute2.
2. Connect the Dwarf by USB. Save the current board and start with an empty one.
3. Run `python3 -B Helm-Bass-Synth-Suite.zip` in the download folder. Reload the editor and add both pedals.
4. Import the optional example pedalboard or follow the [wiring diagram](https://github.com/awkinnunen/Helm-Bass-Synth-Suite/blob/v1.2.1/docs/wiring.svg). Try MT Filtered Bass 1 with JT Live in Helm, Crossfade on and Sync off in JT.

The separate ARM64 bundles are for Dwarf. **Source.zip** contains the suite source. **Helm-Bass-Web-Source.zip** includes the web build and LV2 headers. **SHA256SUMS** covers all seven downloads.

The installer was checked with a simulated device. The release binaries passed offline ARM64 tests. Load varies by patch. Check the CPU meter on your own board, especially with unison and reverb.
