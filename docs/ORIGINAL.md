# Original and Routes in Helm Bass 8.0

The **Factory** bank keeps the 48 existing programs, including the 40 bass adaptations. **Default** is separate from the numbered programs. **Original** has all 274 source patches in nine folders, including the original versions of those 40. Use **Find sound** to search the selected bank. Only Factory uses [MIDI Program Change 0–47](MIDI.md).

## Connect a source to a control

1. On **Synth**, drag **LFO 1** from the strip below the envelopes onto **Cutoff**. A dashed outline marks each available destination. A solid outline shows where the source will land. You can also tap the source, then the destination. Press **Esc** to cancel.
2. Drag the colored ring up or down for positive or negative depth. Hold **Shift** for fine adjustment. Turn the inner knob to change the base value. On a menu, use the colored dot.
3. Hover over the source to see its connected controls and tabs. Hover over a control to find all its sources. A number on the dot means several sources share this destination. Click the ring or dot, choose a source, then adjust the slider or click **Remove route**.

The source strip stays in the same place on every control tab. You can drag the large graphs too. Pause on a highlighted tab for a moment to open it. For instance, start on a **Motion** waveform, pause on **Routes** and drop onto **X**.

A new connection takes the first completely empty, writable row in **Routes** at +20%. Repeating the same connection opens its editor. Setting depth to zero silences the route and keeps its row. Use **Remove route** to free it. If all eight rows are in use, no row is replaced. These assignments are independent of **Matrix**. They are saved with the preset.

## Hear and control a vowel

1. Open **Presets → Original → Bass → SF Bass Formant** and hold a note. Patches open in **JT Live**. For a keyboard, select **Input → MIDI** after loading a patch.
2. Open **Routes**. The orange dot shows the base position. Drag it or use the X and Y controls separately. A, O, I and E mark the corners. The formant filter must be on to hear the effect.
3. Listen to the step sequencer moving **Formant Y** on row 3. Set row 5 to **Mod wheel → Formant X** and **+35%**. Connect a MIDI controller to Helm’s MIDI In and move CC1. With bass alone, choose **Envelope CV** and connect the tracker envelope. In the browser, use Envelope CV with the supplied recording.
4. Reverse a movement with negative depth. Set depth to zero or select Off to disconnect a route. Turn off Formant to hear the sound without the vowel filter.

The X and Y controls are independent LV2 inputs. Assign either to a Dwarf knob or MIDI control in MOD. CC1 is available while JT supplies notes. In MIDI input mode **Pressure** accepts channel and per-note aftertouch. The existing Matrix remains available. Routes adds eight assignments, 11 sources and 59 destinations. A depth of 100% spans the destination’s native modulation range before Helm’s parameter scaling.

## Sound and performance

Original preserves the source modulation amounts and uses a common output trim of 0.68 on Helm’s squared volume control, about −6.7 dB. The same trim applies on import. The 48 adaptations and programs retain their output settings. Processing on MOD differs from desktop Helm, particularly for some arpeggios, modulation timings and random sounds. Allow extra processing time for the formant filter, high unison counts and MIDI chords. The highest MIDI polyphony setting is 20. JT Live tracks one note.

The plug-in URI and port indices 0–193 are unchanged. The formant and route controls are optional and follow them at indices 194–220. Seventeen control ranges expand to accommodate the original sounds. Check the travel of existing hardware assignments that used the earlier limits. The host clock, tempo and PC channel are independent of Original recall.

## Short percussion hits

In **JT Live**, seven very short sounds use **Live → Filter lock → Hit**. They wait for pitch before starting the whole note. This keeps the short synth attack audible while the tracker finds the pitch. Pitch CV must be connected. The seven sounds are SF Cowbell 2, SF HH Silver, SF Horse 1 and 2, SF Nocky, SF Snare 1 and SF Toms Nock 1. Off and On retain the previous behaviour. On restarts only the filter envelope. MIDI notes are unaffected.

## Convert a local Helm file

From a full source checkout, use Python 3.9 or newer. Specify a new output file. The converter reads the original file locally and refuses to overwrite an existing output.

```sh
python3 tools/import_helm.py "My Sound.helm" "My Sound.json"
python3 tools/import_helm.py "My Sound.helm" "My Sound.modpreset"
```

Open the JSON with **Open JSON** in the browser preset manager. The file includes the standard JT Live tracker settings. For MOD, import newly converted .modpreset files in Helm Bass 8.0 or later on a host with preset import enabled. The MOD file contains only the Helm sound controls. The converter rejects unsupported routes, more than eight routes and values outside the supported ranges. It has been tested with the 274 bundled patches. Author and license details for the bundled patches are in [FACTORY.txt](../FACTORY.txt).
