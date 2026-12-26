# Helm Bass Web

[Play in your browser](https://awkinnunen.github.io/audio-plugins/helm.html) or open the downloaded **Helm-Bass-Web.html** offline. Audio runs in a local worker. No microphone, plug-in installation or account is required.

Press Space to start the included CC0 bass riff. Open a clean bass file up to ten minutes long, drag to loop, and press A or B to compare. The orange marks show JT triggers. Click **i** to inspect controls without changing them. Open **Presets** to browse the factory bank. **My presets → Live Blend · Morph** restores both pedals. Save both sets of controls as JSON to move them between browsers.

The player renders ahead at 48 kHz, so changes can take a moment. Export renders one pass of the selected region as 24-bit stereo WAV. The monitor volume and A/B switch only affect listening. Bypassing Helm sends the JT output before crossfade to both channels.

## Build from source

Use a Linux shell with Bash, Python 3, Make and WASI SDK 25. Set WASI_SDK_PATH to the extracted SDK directory. The web source archive includes LV2 headers in vendor/lv2. From the main repository, set LV2_INCLUDE_DIR to the directory containing lv2/core/lv2.h and the LV2 COPYING file.

```sh
bash web/build.sh
node web/test-engine.cjs
# With Playwright and a Chromium browser installed
CHROME=/usr/bin/chromium node web/test.cjs
```

The generated HTML and corresponding source archive are in build/web. The web-only HELM_BASS_WEB build flag provides an extra monitor tap for synth bypass. The tracker and synth otherwise share the release source. See NOTICE.md, FACTORY.txt and COPYING for credits and licenses.
