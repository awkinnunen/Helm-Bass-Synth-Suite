# Helm Bass Synth Suite 1.0.0 for MOD Dwarf

This revision updates the wave logo on both panels. The ARM binaries and all 48 presets are unchanged.

The suite lets you play Helm from a bass guitar. JTBAssMIDI CV tracks one note at a time. Helm Synth for bass plays the string attack through its filter, then blends in the synth as the pitch locks. The suite includes 48 presets in six groups.

## Get started

1. Download **Helm-Bass-Synth-Suite.zip** and leave it zipped. On Linux, you need Python 3.8 or later and `iproute2`.
2. Connect the Dwarf by USB, open the MOD editor and start with an empty pedalboard.
3. In the download folder, run `python3 -B Helm-Bass-Synth-Suite.zip`. Reload the editor with **Ctrl+Shift+R** and add both plug-ins.
4. Follow the [wiring diagram](https://github.com/awkinnunen/Helm-Bass-Synth-Suite/blob/v1.0.0-ui.1/docs/wiring.svg). Choose **MT Filtered Bass 1** and **JT Live** on Helm. Turn **Crossfade** on and leave **Sync** off on JT.
5. Pluck a single note. For a rhythmic sound, try **CM Kleer Arp** with **Rhythm → Clock → Host**.

The two ARM64 LV2 bundles are also available separately. **Source.zip** contains the source code, build scripts, audio demos and licenses. **SHA256SUMS** covers all four downloads.

## Test status

**Tested on MOD Dwarf.** Both plug-ins worked together in a playing test. CPU load varied by patch and stayed manageable with the sounds tested. Check the Dwarf’s CPU meter with your own pedalboard.

Both plug-ins also passed ARM64 tests. The pair ran together on a desktop LV2 host, and the installer was tested against a simulated device.
