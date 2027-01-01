# Helm Bass · Panel study

Open **Helm-Bass-Study.html** in a desktop browser. The player runs offline. Press Space to play one of two short bass tests or load a monophonic bass file with Open file. Switch between 8.0 and Study to compare the panels while hearing the same settings. The 1:1 control shows the dimensions in CSS pixels. Fit scales both views by the same factor.

The study runs JT 6.2 and Helm 10.0 in WebAssembly. A switch recalls the classic 8.0 panel. There are 7 JT sockets and 8 Helm sockets. **Cables** toggles the drawn lines. The audio, MIDI and CV paths stay connected. The socket labels describe the corresponding Dwarf ports. External MIDI, live hardware inputs and manual repatching are outside this file player. The PC channel is saved as a device setting. Both pedals share the tempo.

Study uses compact dials on every Helm page and in the output strip. Their outer diameters range from 23 to 29 px at actual size. Drag from the center to set a value or click the number to type it. An unassigned dial accepts drags beyond the visible edge. On a modulated dial, drag the colored outer ring to change modulation depth.

## Library and preset details

Open **Library** in Study. Filter by bank, category, author, tag, input, CPU class or features. Search matches words in the name, tags, playing notes, author, license, version, oscillator names and other displayed fields. Select multiple CPU classes to include any of them. A preset must have every selected feature. Click the Name, Category or CPU heading to sort. Reset clears all filters, search and sorting.

The **i** on a row opens the details without switching sounds. Click the name or **Load preset** to play it. While Library is open, the arrows in the header follow the filtered list. The header menu always offers the full bank. The detail pane reflects unsaved settings on the loaded sound. The result list shows saved settings. The 8.0 layout keeps the original folder browser.

**Save preset** accepts an author, category, version, license, comma-separated tags and up to 600 characters of description or playing notes. The name is required. Type a new category or choose an existing one. Save under a new name to keep a copy. Browser saves and exported JSON include these fields in `meta`. The `auto` fields are derived again from the sound on import. Older `helm-bass-web-1` files load with empty optional fields. Copies of Original sounds keep the source URI in `origin` for credit display. Source credits come from the bundled preset files.

**Stereo** indicates a configured stereo path such as reverb, panning or unison spread with output width enabled. **Morph** requires JT Live. **LFO 3** requires an active modulation route. Static/Follow, Arp, wavetable selection and input mode come directly from the patch.

### ARM profile and CPU estimates

The 323 bundled sounds and both Study examples were measured with both four-second bass clips under QEMU user-mode AArch64, CPU model Cortex-A35. Each render starts from a fresh JT 6.0 and stereo Helm 8.0 Study state. Audio uses 48 kHz and 256-frame blocks. The profile counts executed application instructions per stereo frame. It excludes setup, metering, graphics, measurement probes and library internals. **Mean** is the higher of the two clip means. **P99** is the 99th percentile over 1,500 blocks, also expressed per frame. Both round up.

The three relative classes use the Mean column. Light is below 1,710, Medium is 1,710 to 2,429 and Heavy begins at 2,430. The boundaries are fixed at the original 325-sound calibration so a CPU improvement remains visible across builds. There are 113 Light, 161 Medium and 51 Heavy sounds. CPU sorting uses the numeric score. These counts describe the ARM workload of this build. Hardware load depends on the device, compiler, host, block size, playing style and other effects in the chain. No Dwarf load or available DSP headroom has been measured.

The build checks the engine and bank data against the measurement in arm-bank.json. Matching parameter sets and Static/Follow patterns show **ARM profile**. Program change receive channel is ignored. For other sounds, **CPU estimate** uses approximate weights for effects, routing, stereo, unison, morph and up to four notes in MIDI mode. Saved files include auto.arm with measured status. Imported values are recomputed. See the [build notes](../../docs/CANDIDATE.md) for the measurement scope. The optional benchmark-presets.cjs measures browser WebAssembly timing separately.

## Synth and Input + Morph

**Synth** gives the first two columns 325 px each and the right column 260 px at actual size. Both oscillator menus are in the upper left along with **Wavetables**. The second row holds each oscillator’s tuning and WT position.

**Input + Morph** keeps the input controls on the left. Set Input to JT Live and choose Waveform or Harmonic in Bass Capture on the right. Play a sustained note and watch the capture indicator. Set the start, end and duration with the dials under Morph Path. Click the Waveform or Harmonic heading to switch directly between methods. Clicking the active heading turns Morph off. Freeze holds the captured tone for subsequent notes. The original 8.0 layout remains available for comparison.

## Load and remove your own wavetables

1. In Study, open **Synth → Wavetables**. Click **Load WAV** or drop a WAV onto the dialog. The main player’s **Open file** is for the bass input.
2. Check **Samples per cycle**. Metadata is used when available. The WaveEdit default is 256 samples per cycle for a 16,384-sample bank. A single 600-sample cycle also works. A raw WAV can have several plausible cycle lengths. Pick the size specified by the source and move **WT Pos** to check the shape. A single cycle stays constant.
3. Edit the name if needed. **Add only** stores the table in **My tables**. **Add to OSC 1** or **Add to OSC 2** also selects it. Both oscillator menus share the library. Identical processed tables reuse one entry.
4. To remove an import, open **Wavetables** and click its bin. The confirmation shows which oscillators will switch to Sine. Other oscillators, factory tables and original WAV files are untouched. A preset made with **Save preset** keeps independent copies of its selected tables. A deleted table recalled from a preset appears under **From this preset** in the relevant oscillator menu.
5. The library uses browser storage for this local page. Moving the HTML, using another browser or clearing site data can remove access to local settings. Export important patches as JSON. Each JSON includes the active compact cycles so it can be opened in an empty library.

The loader accepts mono and stereo RIFF/WAVE PCM (8, 16, 24 or 32 bit) or IEEE float (32 or 64 bit). It reads up to 16 MiB, 32–8192 samples per cycle, and at most 4096 equal-length cycles. It averages stereo channels and uses sample indices at the source rate. It does all conversion offline in the page. A stored table contains eight 256-sample PCM16 cycles (4096 bytes before base64 encoding). Bass harmonics are phase aligned before interpolation. The renderer holds two 24,672-byte buffers for custom tables regardless of library size. Frequency band processing can attenuate peaks and never boosts noise left by discarded harmonics. No new LV2 ports or device filesystem operations are involved.

## Try the wavetable sound

1. Pick **WT · LFO 3** from the top preset menu or **Library → My presets**, open **Synth** and press Space. The included test uses **WT Reso** on the left and **WT Vowel** on the right, with a little cross modulation. Try the second bass clip to hold the input pitch steady.
2. Select **WT SineSaw**, **WT Bend**, **WT Reso** or **WT Vowel** at the bottom of either oscillator menu. Turn that oscillator’s **WT Pos** dial to blend continuously between eight shapes. The dial is dimmed for classic waveforms. The small plot and the larger oscillator plot use the same reference shape. The live trace includes modulation.
3. Choose **Motion → LFO 3**. **S&H** picks one value per cycle. **Glide** connects each pair of values smoothly. **Steps** locks both the phase and reset to the step sequencer. To run independently use Hz, Beat, Dotted or Triplet. The other eleven LFO shapes are available too. Playback restarts from the same random seed for repeatable comparisons.
4. Drag **LFO 3** from the bottom strip onto either **WT Pos** dial or click the source and then the dial. Click the coloured dot to edit the amount. **Matrix + Routes** shows all eight routes. The example uses +42% and −38% to move the two oscillators in opposite directions. A route to the wave selector scans the active WT bank and resumes classic wave selection when you switch back. A route to WT Pos only affects WT banks.
5. The classic **8.0** view keeps LFO 3 running. Return to Study to edit its waveform or timing. In the compact view WT Pos appears on Voices once a WT bank is active. The Waveform Morph endpoint follows the live oscillator. Harmonic Morph analyses the manual position when building its target.

**Save preset → Open JSON** imports the supplied example or an older panel preset. Both WT positions default to 0.5. Older presets open with LFO 3 disconnected.

### Oscillator data

The four selected [WaveEdit Online](https://github.com/smpldsnds/wavedit-online) banks are distributed under CC0 1.0. See [individual source links, cycle numbers and hashes](banks/README.md). The study embeds eight 256-sample cycles from each bank. Preparation removes DC and aligns the fundamentals. High peaks are reduced by adjusting upper harmonic phases while preserving relative harmonic amplitudes. The generator produces six harmonic limits (48, 24, 12, 6, 3 and 1), with a guard sample per cycle. Total PCM storage is 98,688 bytes. Both oscillators and all voices share that copy.

The audio engine selects a frequency band per unison voice, smooths position changes, and interpolates in phase and position. Preparing the tables requires no work at playback. Run `python3 tables.py` with NumPy to regenerate `wt_data.h`, `wt-preview.json` and the bank credits. The source archive includes these outputs. The HTML panel works offline with no sample downloads.

## Try the steps

1. Select **Static/Follow · Bass Start** in **Library → My presets**. The first clip changes bass note halfway through. The other holds a single pitch.
2. On **Steps + Arp** an S plays the stored pitch. An F samples the bass pitch at the start of the step and holds it. Click S or F to change the source. Pick a pitch from the menu next to S, drag the knob or use the arrow keys.
3. **All S** and **All F** temporarily override the pattern. **Steps** restores it. A click on a badge also returns to per-step editing. A browser save or JSON export includes the pattern, override and both panels.
4. The starter sound uses a calibrated step-to-pitch route. Its static range spans MIDI 42–90. Follow adds 24 semitones and clamps to the same range. Changing the oscillator tuning, pitch modulation or input mode can shift the result. Reload the starter to reset these settings.

The larger panel combines Synth with Voices, Input with Morph, Matrix with Routes, and Steps with the clock and arpeggiator. Formant is on Motion. Stutter is on Mix + FX. Library is available in the header. The 8.0 comparison keeps the current sound, including the experimental step settings. The new layout and embedded step mode are browser experiments. No Dwarf firmware or installed plug-ins are modified.

## Limit the notes on static steps

On **Steps + Arp**, the clock, scale and arpeggiator are on the left. The 32 steps are on the right. Choose **Root** and **Scale / Mode** below the clock. The strip beneath the selectors shows the available notes, starting with the root. The note menus contain only those notes in the four-octave range. Each arrow key press moves one scale degree. For example, with C minor pentatonic selected, the next note above C4 is E♭4. F steps continue to follow the played bass, including pitches outside this scale.

**Chromatic** is the default for new and older presets. The available filters include the seven diatonic modes, harmonic minor, ascending melodic minor, both major and minor pentatonic, and minor blues. Existing notes and numeric edits snap to the closest allowed pitch within the available range. A tie goes to the lower pitch. Switching scales preserves the original notes until they are explicitly edited. Choose Chromatic to recover them. Both the browser bank and JSON preset include the scale and the original notes.

The scale controls are enabled for Static/Follow with the starter pitch routing. Ordinary step modulation and the separate arpeggiator retain their original behaviour. Other pitch modulation, detuning or glide can still change the sound after the step.

## Rebuild

Run bash web/build.sh from the repository root with WASI_SDK_PATH set to WASI SDK 25 and LV2_INCLUDE_DIR pointing at the LV2 headers. Open build/web/Helm-Bass-Study.html. The additional player is assembled by web/study/make.py. The optional argument to make.py is a local JSON bank. It produces Helm-Bass-Local.html separately.

To run the checks from build/web use node ../../web/study/library-test.cjs with Playwright available. PLAYWRIGHT_PATH and BROWSER_BIN can select an existing Playwright installation and browser. For other checks see the .cjs files here. A rebuild with different engine or bank bytes invalidates the embedded profiles until recalibrated.

Study and the engine are GPL-3.0-or-later. See [COPYING](../../COPYING), [credits and licenses](../../NOTICE.md) and [factory patch credits](../../FACTORY.txt).
