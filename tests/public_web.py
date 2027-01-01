# SPDX-License-Identifier: GPL-3.0-or-later
"""Only the shipped CC0 riff may be embedded in the public player."""
import base64
import hashlib
import json
from pathlib import Path
import re
import wave
from zipfile import ZipFile

root = Path(__file__).resolve().parents[1]
downloads = root / 'downloads'
riff = root / 'docs/audio/01-input.wav'
assert hashlib.sha256(riff.read_bytes()).hexdigest() == '831cffba0b08423b34d1e9c8c7bace02a889dc5ebd198e32b09d1ea1648b5161'
with wave.open(str(riff), 'rb') as audio:
    assert audio.getparams()[:3] == (2, 2, 48000)
    stereo = audio.readframes(audio.getnframes())
pcm = b''.join(stereo[i:i+2] for i in range(0, len(stereo), 4))
page = (downloads / 'Helm-Bass-Web.html').read_text()
payload, = re.findall(r'<script id="data" type="application/json">(.*?)</script>', page, re.S)
data = json.loads(payload)
assert set(data) == {'ports','live','presets','demos','wasm','credits'}
assert data['demos'] == [['Bass riff',base64.b64encode(pcm).decode()]]
assert len(data['ports']) == 246 and len(data['presets']) == 323
assert '<html lang="en">' in page and 'data:audio/' not in page
with ZipFile(downloads / 'Helm-Bass-Web-Source.zip') as archive:
    assert archive.testzip() is None
    samples = [f for f in archive.namelist() if f.endswith(('.wav','.flac','.mp3','.f32','.ogg','.m4a','.html'))]
    assert set(samples) == {'Helm-Bass-Web/'+s for s in (
        'web/study/program.html','web/study/library.html','web/study/preset-form.html','web/study/wt-dialog.html',
        'docs/audio/01-input.wav','web/index.html','web/classic/icon.html',
        'jt/JTBassMIDICVFast.lv2/modgui/icon.html')}
    for name in archive.namelist():
        path = Path(name).relative_to('Helm-Bass-Web')
        assert '..' not in path.parts
        if path.parts[0] != 'vendor':
            assert archive.read(name) == (root/path).read_bytes(), path
print('PASS public HTML and source contain only the original CC0 demo')

study=(downloads/'Helm-Bass-Study.html').read_text()
s=json.loads(re.search(r'<script id="data" type="application/json">(.*?)</script>',study,re.S)[1])
assert s['demos']==json.loads((root/'web/study/practice.json').read_text())['demos']
assert len(s['presets'])==323 and len(s['armBank']['rows'])==325
assert s['wasm']==data['wasm']
assert not any('local-preset-' in str(e) for e in s['presets'])
print('PASS Study has both training clips, public bank, measured profiles and the same DSP')
