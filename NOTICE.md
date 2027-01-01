# Credits and licensing

Helm Bass Synth Suite is an independent adaptation for MOD devices and web browsers. It pairs two LV2 plug-ins. The names of the source projects and the hardware identify their respective projects and platforms. No upstream endorsement is implied.

## Code

- The [LV2 control input port change request header](https://github.com/mod-audio/mod-host/blob/hotfix-1.15/src/lv2/control-input-port-change-request.h) is copyright 2020–2023 Filipe Coelho. Its permissive license is included in the header.
- **JT Bass MIDI CV 6.2** derives from [JTBassMIDI by Jonas Temple](https://github.com/jtemple967/JTBassMIDI/tree/c0b47b3), copyright 2026 Jonas Temple. The Dwarf adaptation adds pitch, envelope, trigger and fade CV, audio processing, note and repeat handling, tempo-synced Legato, MOD controls and a three-page panel.
- **Helm Bass 10.0** derives from [Helm and mopo by Matt Tytel](https://github.com/mtytel/helm/tree/abdedd527e6e1cf86636f0f1e8a3e75b06ed166a). The Dwarf adaptation adds a dedicated LV2 wrapper, live bass input, waveform and harmonic morphing, CV integration, a modulation matrix and eight drag-and-drop routes, a stereo source mixer and shared effects, clocks, rendering optimizations, a MOD panel, preset import and MIDI Program Change.
- The adaptations, installer, test tools and packaging are distributed under **GPL-3.0-or-later**. See [COPYING](COPYING) and the original source headers. Modifications in this distribution are dated 2026-12-14, 2026-12-16, 2026-12-26, 2026-12-27 and 2026-12-31. The code is provided without warranty.
- Corresponding source, including the build and installation scripts, accompanies the binaries in Source.zip. The installer targets MOD Dwarf through its USB installation endpoint. Instructions are in README.md and docs/BUILD.md.

## Presets

The **Original** bank contains the 274 Helm factory patches from the pinned upstream tree. These are converted to LV2 controls, with a common output trim, JT Live input and up to eight modulation assignments. The unmodified source files are included in helm/patches. The bank includes 269 CC BY 4.0 patches and five GPL-3.0-or-later patches by Cris Owl Alvarez. Individual authors and license notices are in [FACTORY.txt](FACTORY.txt).

The 40 adapted [Helm factory patches](https://github.com/mtytel/helm/tree/abdedd527e6e1cf86636f0f1e8a3e75b06ed166a/patches/Factory%20Presets) by Mikolis, Matt Tytel, SF, Cris Owl Alvarez and Ones & Zeros are [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [FACTORY.txt](FACTORY.txt) credits each author and lists the parameter limits applied during import. Changes include LV2 conversion, JT Live voicing, time and tuning units, supported modulation routing and output level matching. Version 1.2.1 selects Morph modes for CM Grit Bass, CM Diddly, CM Supersaw, OZ Platinum and SF Clarinet. CM Grit Bass also has revised filtering, drive, reverb and level settings. The 40 original patches and the license text are in the Helm patches folder. Eight additional programs are defined directly in the preset generator.

## Oscillator data

Four WaveEdit Online banks are included under CC0 1.0. See the [original files, authors, checksums and frame indices](web/study/banks/README.md). The compact C++ tables are generated from these sources by web/study/tables.py. Both the native plug-in and browser use the same tables. The Study player includes two short edited practice clips from the CC0 bass library identified below.

## Audio

The demo riff is assembled from cropped and resampled notes in [Black and Blue Basses by Karoryfer](https://github.com/sfzinstruments/karoryfer.black-and-blue-basses/tree/6e7d674cdb41be7a54dbccb15472401ad01099b9). The sample library uses [CC0 1.0](docs/audio/CC0.txt). The other three examples render the same riff through the two plug-ins. The original sample collection is not bundled.
