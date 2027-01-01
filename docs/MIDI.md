# MIDI Program Change on MOD

Helm Bass 6.0 and later accept MIDI Program Change (PC) in all four input modes. Connect your controller or **All MIDI In** to **Helm Bass → MIDI In**. Keep the existing JT connections. In **Presets → PC channel**, choose Omni (default), one channel from 1 to 16, or Off. This setting filters program changes only. Choose a channel that is free of [MOD pedalboard and snapshot assignments](https://mod-audio.github.io/mod-dwarf-manual/settings/midi/).

Each factory preset keeps the number at the end of its LV2 identifier. For example, `urn:helm-bass:mod-dwarf:live-fast:preset-8` is PC 8, CM Grit Bass. The list can be sorted in any order. The Original bank in 7.0, Default and saved user presets have no program number. Programs 48–127 are ignored. The monitor shows the last accepted PC even after manual edits.

Program Change recalls the factory sound, including its blend and output level. In 8.0 it resets the five pan positions, stereo controls, formant and all eight assignable routes. See [Original and MIDI control](ORIGINAL.md) for wheel and pressure assignments. Input, clock source, host tempo and PC channel stay as set on the board. A regular preset load can also change Input. On MOD the control values follow the sound through the host's optional control update feature. With other LV2 hosts the panel and saved state may not follow the sound if the feature is missing.

## Blackstar Live Logic

In [PATCH mode](https://blackstaramps.com/wp-content/uploads/2023/03/190403M-2-LIVE-LOGIC-OWNERS-MANUAL.pdf#page=7), switches 1–4 select a sound. Switches 5 and 6 move down and up by four. The table counts the groups starting at 1. Standard displays 0–47 and Offset displays 1–48. The MIDI message is the same in both cases.

| PC | Offset | Factory sound | Group | Switch |
| --: | --: | --- | --: | --: |
| 00 | 01 | Live Round | 1 | 1 |
| 01 | 02 | Live Synth | 1 | 2 |
| 02 | 03 | Live Blend | 1 | 3 |
| 03 | 04 | Round Bass | 1 | 4 |
| 04 | 05 | Glass Pluck | 2 | 1 |
| 05 | 06 | Slow Octave | 2 | 2 |
| 06 | 07 | CV Gate Bass | 2 | 3 |
| 07 | 08 | CV Pulse | 2 | 4 |
| 08 | 09 | CM Grit Bass | 3 | 1 |
| 09 | 10 | CM Subsine | 3 | 2 |
| 10 | 11 | MT Filtered Bass 1 | 3 | 3 |
| 11 | 12 | SF Bass Picked | 3 | 4 |
| 12 | 13 | SF Contrabass | 4 | 1 |
| 13 | 14 | SF Double Bass | 4 | 2 |
| 14 | 15 | COA Hard Bass 1 | 4 | 3 |
| 15 | 16 | COA Hard Bass 2 | 4 | 4 |
| 16 | 17 | COA Hard Bass 3 | 5 | 1 |
| 17 | 18 | COA Hard Bass 4 | 5 | 2 |
| 18 | 19 | COA Hard Bass 5 | 5 | 3 |
| 19 | 20 | COA Hard Bass 6 | 5 | 4 |
| 20 | 21 | COA Terror Bass 1 | 6 | 1 |
| 21 | 22 | COA Terror Bass 2 | 6 | 2 |
| 22 | 23 | COA Terror Bass 4 | 6 | 3 |
| 23 | 24 | COA Timpani Digital Bass | 6 | 4 |
| 24 | 25 | CM Diddly | 7 | 1 |
| 25 | 26 | COA Hard Bass 11 | 7 | 2 |
| 26 | 27 | CM Kleer Arp | 7 | 3 |
| 27 | 28 | SF Arp 1 | 7 | 4 |
| 28 | 29 | COA Random Chip Bass | 8 | 1 |
| 29 | 30 | COA Digital Cello Arp | 8 | 2 |
| 30 | 31 | SF Brass Soft Stutter | 8 | 3 |
| 31 | 32 | COA Terror Bass 3 | 8 | 4 |
| 32 | 33 | CM Monstah Lead | 9 | 1 |
| 33 | 34 | CM Supersaw | 9 | 2 |
| 34 | 35 | COA Hard Lead 1 | 9 | 3 |
| 35 | 36 | OZ Gold | 9 | 4 |
| 36 | 37 | OZ Platinum | 10 | 1 |
| 37 | 38 | SF Clarinet | 10 | 2 |
| 38 | 39 | SF Pizz | 10 | 3 |
| 39 | 40 | COA Crispy Pad Organ | 10 | 4 |
| 40 | 41 | MT Stuck in the Basement | 11 | 1 |
| 41 | 42 | SF OSC 2 | 11 | 2 |
| 42 | 43 | CM Bells | 11 | 3 |
| 43 | 44 | MT Toy Piano | 11 | 4 |
| 44 | 45 | OZ Homebase | 12 | 1 |
| 45 | 46 | OZ Prarie | 12 | 2 |
| 46 | 47 | SF Brass Soft | 12 | 3 |
| 47 | 48 | SF Celesta | 12 | 4 |
