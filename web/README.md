# Helm Bass Web

The build also creates the [Study player](study/README.md) with the compact library, CPU filters, LFO 3, wavetables and Static/Follow editor. The original web player uses the archived 8.0 panel from web/classic. Both outputs use the same reactor.

[Play in your browser](https://awkinnunen.github.io/audio-plugins/helm.html) or open the downloaded **Helm-Bass-Web.html** offline. Audio runs in a local worker. No microphone, plug-in installation or account is required.

Press Space to start the included CC0 bass riff. Open a clean bass file up to ten minutes long, drag to loop, and press A or B to compare. The orange marks show JT triggers. Click **i** to inspect controls without changing them. Open **Presets** to browse the factory bank. **My presets → Live Blend · Morph** restores both pedals. Save both sets of controls as JSON to move them between browsers.

The player renders ahead at 48 kHz, so changes can take a moment. Export renders one pass of the selected region as 24-bit stereo WAV. The monitor volume and A/B switch only affect listening. Bypassing Helm sends the JT output before crossfade to both channels.

## Keep an arpeggio going with JT Legato

Select **CM Kleer Arp** in Helm. On JT’s **Legato** tab, enable **Legato**, choose **Gap sync → 1/8** and leave **Fade** at 150 ms. The synth follows pitch changes without restarting the pattern. At 120 BPM a detected mute holds the last pitch for 250 ms before the fade. A pluck during the fade restores the level. After the fade, the next attack starts a new phrase.

**Gap sync** follows Helm’s selected Rhythm clock. Choose **ms** for a manual gap of 20–1000 ms, initially 200 ms. A positive Fade uses JT’s Synth In and the built-in FAD connection. Crossfade also fades out the dry string. To keep the arpeggio at a steady level during rests, reduce **Envelope CV → To level** on Live. Legato overrides Tie while enabled and starts off in older presets.

## Mix + FX in Helm Bass 8.0

Play the demo and raise both oscillator levels. Pan OSC 1 left and OSC 2 right. Leave Sub at the centre, then drag an LFO onto a pan knob. Try Mono Hz at 100 to keep low frequencies near the centre. Set Width to 0 for a mono check and restore it to 100 for stereo. With Delay on, raise Feedback and Ping pong for alternating echoes. Distortion and reverb amount stay in the bottom strip.

Older JSON files load with neutral mixer controls. Exported presets include all five pan settings and the stereo controls.

## Drag modulation in Helm Bass 8.0

Drag **LFO 1** from below the envelopes to **Cutoff**. Dotted outlines mark the possible destinations. You can also tap a source and then a destination. To switch pages during a drag, pause on a highlighted tab. **Esc** cancels the gesture.

Hover over a source to find its controls and tabs, or over a control to find its sources. Drag the outer ring up or down for depth. Hold **Shift** for fine changes. The knob sets the base value. On menus, use the colored dot. Click the ring or dot to pick a connection, adjust the slider or remove the route.

**Routes** has eight slots. A new connection starts at +20% in the first empty slot. Repeating a connection opens its editor. A zero depth still reserves a row. **Remove route** frees the row. Assignments are saved in browser and JSON presets.

## Original bank

Open **Presets → Original → Bass → SF Bass Formant**. Play the clip and open **Routes**. Drag the dot to set both vowel axes. Route 3 moves Y with the step sequencer. On row 5 choose **Envelope CV → Formant X** and try **+35%** so a louder pluck moves the vowel. The dot shows the base settings before modulation. The web player uses recorded audio. MIDI controller assignments are available on MOD.

There are nine folders with 274 sounds in Original. Use the search field to find a sound in the selected bank. The 48 Factory sounds keep their previous values. The new bank has 6.7 dB of headroom relative to the original untrimmed engine. Older local presets open with the new routes disconnected. Seven short drum sounds use **Live → Filter lock → Hit** so the attack starts when the tracker has the pitch.

## Factory sounds

**Live Blend**, **Round Bass** and **CM Grit Bass** load Waveform. Round Bass sets **Live → Attack level** to 3. CM Grit Bass pairs a resonant filter with distortion and a little reverb. **CM Diddly**, **CM Supersaw**, **OZ Platinum** and **SF Clarinet** load Harmonic. CM Diddly sets **Morph** to 100%. **Glass Pluck** loads JT Live with Morph off. Selecting a factory sound leaves the JT controls alone.

## Live graphs

Toggle **Live graphs** under the pedals. Press Space and try Synth, Motion, Morph, Matrix and Steps. The monitor beside Output at the bottom right of Helm stays visible in full screen. Its scope shows the left channel after A/B and monitor volume. The stereo bars and the peak readout follow the same monitor signal. The volume slider in the player header affects listening only. Graphs start off when reduced motion is requested. Turning graphs off, bypassing Helm or hiding the page stops the additional worker measurements. WAV export and the JT analysis pass never collect them.

During playback the WebAssembly engine samples the most recently processed voice every 256 frames. The browser selects the matching snapshot from the current audio packet. Pitch Lock follows sample offsets within that packet. The previous graph stays visible until a pending pitch transition has played. Oscillator cycles include unison and cross modulation before the level controls. In Synth, the dashed curve shows the original setting. The filter graph estimates the small-signal response using the current cutoff and resonance. Distortion and saturation are excluded. Envelope level and stage come from Helm. The horizontal time scale is compressed for readability. Random LFO shapes show recent values.

## Build from source

Use a Linux shell with Bash, Python 3, Make and WASI SDK 25. Set WASI_SDK_PATH to the extracted SDK directory. The web source archive includes LV2 headers in vendor/lv2. From the main repository, set LV2_INCLUDE_DIR to the directory containing lv2/core/lv2.h and the LV2 COPYING file.

```sh
bash web/build.sh
node web/test-engine.cjs
# With Playwright and a Chromium browser installed
CHROME=/usr/bin/chromium node web/test.cjs
CHROME=/usr/bin/chromium node web/test-graphs.cjs
CHROME=/usr/bin/chromium node web/test-routing.cjs
```

The generated HTML and corresponding source archive are in build/web. The web-only HELM_BASS_WEB build flag provides an extra monitor tap for synth bypass and the optional display data. The tracker and synth otherwise share the release source. See NOTICE.md, FACTORY.txt and COPYING for credits and licenses.
