# Helm Bass Synth Suite pedalboard

Connect your bass to input 1 and use outputs 1 and 2. Start at a low monitoring level. Both plugins must be installed. Use the .modpedalboard file on systems with pedalboard import. If your firmware lacks file import, follow the wiring diagram in the main README. Install the two plug-ins separately before opening the board.

The board includes audio, pitch, envelope, trigger, synth fade and MIDI connections. JT Crossfade is on, Sync is off. Synth In is 10 ms and Bass Out is 120 ms. Helm follows the host clock at 120 BPM. The snapshots store the full parameter sets and require no private presets or files.

1. **MT Filtered Bass 1** starts with the filtered attack of the string.
2. **CM Kleer Arp** adds a clocked arpeggio. Try holding a single note.
3. **SF Brass Soft Stutter** repeats slices of the filtered synth.

Rebuild after running tools/build.sh with `python3 tools/board.py build build`. The output is build/Helm_Bass_Synth_Suite.pedalboard. The template describes Dwarf hardware ports. The generator reads all plugin ports and sound values from the supplied LV2 bundles. Generate the preview on MOD after loading the bundle.

The board reduces unison to one voice per oscillator, disables reverb and multiplies each output control by 0.8. The 48 original sounds are untouched. For the shareable file, generate previews and run `python3 tools/export_board.py /path/to/mod-ui/mod` with a MOD UI checkout that includes pedalboard_share.py. The installed Dwarf firmware lacked the file export endpoint. The board was tested as a native bundle and the shareable archive passed a local pack/unpack test.
