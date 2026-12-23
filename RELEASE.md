# Helm Bass Synth Suite 1.0.0 for MOD Dwarf

The USB installer now contains the same Dwarf packages as MOD Cloud Builder. JT Bass MIDI CV 0.14 and Helm Synth for bass 0.18 add a Default preset to each plug-in. Helm also fixes the host tempo annotation, initializes the trigger state and releases shared constants on unload. Both plug-ins keep their IDs and port order. All 48 factory sounds remain available.

[Install JT](https://builder.mod.audio/install/2i1o6eb9) · [Install Helm](https://builder.mod.audio/install/7pr7_j2z)

Save your pedalboard and turn down the volume before installing. Use both links above or the USB installer below.

The suite lets you play Helm from a bass guitar. JT Bass MIDI CV tracks one note at a time. Helm Synth for bass plays the string attack through its filter, then blends in the synth as the pitch locks. The suite includes 48 presets in six groups.

## Get started

1. Download **Helm-Bass-Synth-Suite.zip** and leave it zipped. On Linux, you need Python 3.8 or later and `iproute2`.
2. Connect the Dwarf by USB, open the MOD editor and start with an empty pedalboard.
3. In the download folder, run `python3 -B Helm-Bass-Synth-Suite.zip`. Reload the editor with **Ctrl+Shift+R** and add both plug-ins.
4. Follow the [wiring diagram](https://github.com/awkinnunen/Helm-Bass-Synth-Suite/blob/v1.0.0-mod.1/docs/wiring.svg). Choose **MT Filtered Bass 1** and **JT Live** on Helm. Turn **Crossfade** on and leave **Sync** off on JT.
5. Pluck a single note. For a rhythmic sound, try **CM Kleer Arp** with **Rhythm → Clock → Host**.

The two ARM64 LV2 bundles are also available separately. **Source.zip** contains the source code, build scripts, audio demos and licenses. **SHA256SUMS** covers all four downloads.

## Test status

The two Dwarf binaries passed the ARM64 tests. Tests covered all 48 sounds with short and sustained notes, the JT and Helm signal path, and an offline installer simulation. The earlier playing test on Dwarf is described in the [test notes](https://github.com/awkinnunen/Helm-Bass-Synth-Suite/blob/v1.0.0-mod.1/docs/TESTS.md).
