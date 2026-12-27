# Helm Bass Web

[Play in your browser](https://awkinnunen.github.io/audio-plugins/helm.html) or open the downloaded **Helm-Bass-Web.html** offline. Audio runs in a local worker. No microphone, plug-in installation or account is required.

Press Space to start the included CC0 bass riff. Open a clean bass file up to ten minutes long, drag to loop, and press A or B to compare. The orange marks show JT triggers. Click **i** to inspect controls without changing them. Open **Presets** to browse the factory bank. **My presets → Live Blend · Morph** restores both pedals. Save both sets of controls as JSON to move them between browsers.

The player renders ahead at 48 kHz, so changes can take a moment. Export renders one pass of the selected region as 24-bit stereo WAV. The monitor volume and A/B switch only affect listening. Bypassing Helm sends the JT output before crossfade to both channels.

## Factory sounds

**Live Blend**, **Round Bass** and **CM Grit Bass** load Waveform. Round Bass sets **Live + FX → Attack level** to 3. CM Grit Bass pairs a resonant filter with distortion and a little reverb. **CM Diddly**, **CM Supersaw**, **OZ Platinum** and **SF Clarinet** load Harmonic. CM Diddly sets **Morph** to 100%. **Glass Pluck** loads JT Live with Morph off. Selecting a factory sound leaves the JT controls alone.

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
```

The generated HTML and corresponding source archive are in build/web. The web-only HELM_BASS_WEB build flag provides an extra monitor tap for synth bypass and the optional display data. The tracker and synth otherwise share the release source. See NOTICE.md, FACTORY.txt and COPYING for credits and licenses.
