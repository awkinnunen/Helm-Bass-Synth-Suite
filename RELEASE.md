# Helm Bass Synth Suite 1.1.0

[Play in your browser](https://awkinnunen.github.io/audio-plugins/helm.html) · [Installation and controls](https://github.com/awkinnunen/Helm-Bass-Synth-Suite/blob/v1.1.0/README.md)

## Play a recording

Open **Helm-Bass-Web.html** for offline use. Press Space to start the included bass riff, or open a clean bass track. Drag to loop and press A or B to compare. The player runs JT and Helm locally and can export a stereo WAV. Hover over controls and tabs for English help, or press **i** to inspect them by touch.

## Play your bass on MOD

JT Bass MIDI CV now follows rapid repeated plucks and octave changes more closely. Helm Bass softens the transition when a note is repeated. Both plug-ins are LV2 2.2 and retain their existing URIs. The panels include English explanations for controls and tabs.

**Morph** captures one cycle of the string in JT Live. Waveform blends the capture with oscillator 1. Harmonic blends up to 32 partials and can keep the lowest ones from the bass. Freeze carries a capture across notes. Try **Live Blend · Morph** in the web player. The factory bank starts with Morph off.

1. For the Dwarf USB installer, download **Helm-Bass-Synth-Suite.zip** and leave it zipped. Use Linux with Python 3.8 or later and iproute2.
2. Connect the Dwarf by USB. Save the current board and start with an empty one.
3. Run `python3 -B Helm-Bass-Synth-Suite.zip` in the download folder. Reload the editor and add both pedals.
4. Import the optional example pedalboard or follow the [wiring diagram](https://github.com/awkinnunen/Helm-Bass-Synth-Suite/blob/v1.1.0/docs/wiring.svg). Try MT Filtered Bass 1 with JT Live in Helm, Crossfade on and Sync off in JT.

The separate ARM64 bundles are for Dwarf. **Source.zip** contains the suite source. **Helm-Bass-Web-Source.zip** includes the web build and LV2 headers. **SHA256SUMS** covers all seven downloads.

The installer was checked with a simulated device. The release binaries passed offline ARM64 tests. Load varies by patch. Check the CPU meter on your own board, especially with unison and reverb.
