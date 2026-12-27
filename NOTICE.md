# Credits and licensing

Helm Bass Synth Suite 1.2.1 is an independent adaptation for MOD devices and web browsers. It pairs two LV2 plug-ins. The names of the source projects and the hardware identify their respective projects and platforms. No upstream endorsement is implied.

## Code

- **JT Bass MIDI CV 2.4** derives from [JTBassMIDI by Jonas Temple](https://github.com/jtemple967/JTBassMIDI/tree/c0b47b3), copyright 2026 Jonas Temple. The Dwarf adaptation adds pitch, envelope, trigger and fade CV, audio processing, note and repeat handling, MOD controls and a two-page panel.
- **Helm Bass 4.2** derives from [Helm and mopo by Matt Tytel](https://github.com/mtytel/helm/tree/abdedd527e6e1cf86636f0f1e8a3e75b06ed166a). The Dwarf adaptation adds a dedicated LV2 wrapper, live bass input, waveform and harmonic morphing, CV integration, a fixed modulation matrix, clocks, rendering optimizations, a MOD panel and preset import.
- The adaptations, installer, test tools and packaging are distributed under **GPL-3.0-or-later**. See [COPYING](COPYING) and the original source headers. Modifications in this distribution are dated 2026-12-14, 2026-12-16 and 2026-12-26. The code is provided without warranty.
- Corresponding source, including the build and installation scripts, accompanies the binaries in Source.zip. The installer targets MOD Dwarf through its USB installation endpoint. Instructions are in README.md and docs/BUILD.md.

## Presets

The 40 adapted [Helm factory patches](https://github.com/mtytel/helm/tree/abdedd527e6e1cf86636f0f1e8a3e75b06ed166a/patches/Factory%20Presets) by Mikolis, Matt Tytel, SF, Cris Owl Alvarez and Ones & Zeros are [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [FACTORY.txt](FACTORY.txt) credits each author and lists the parameter limits applied during import. Changes include LV2 conversion, JT Live voicing, time and tuning units, supported modulation routing and output level matching. Version 1.2.1 selects Morph modes for CM Grit Bass, CM Diddly, CM Supersaw, OZ Platinum and SF Clarinet. CM Grit Bass also has revised filtering, drive, reverb and level settings. The 40 original patches and the license text are in the Helm patches folder. Eight additional programs are defined directly in the preset generator.

## Audio

The demo riff is assembled from cropped and resampled notes in [Black and Blue Basses by Karoryfer](https://github.com/sfzinstruments/karoryfer.black-and-blue-basses/tree/6e7d674cdb41be7a54dbccb15472401ad01099b9). The sample library uses [CC0 1.0](docs/audio/CC0.txt). The other three examples render the same riff through the two plug-ins. The original sample collection is not bundled.
