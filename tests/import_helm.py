# SPDX-License-Identifier: GPL-3.0-or-later
"""Compare both offline import formats to all generated LV2 presets."""
import io
import json
from pathlib import Path
import re
import sys
import tarfile
import tempfile

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / 'tools'))
import import_helm as importer


def values(text):
    return {k:float(v) for k,v in re.findall(r'lv2:symbol "(\w+)" ; pset:value ([-+\d.eE]+)',text)}


sources = sorted((root / 'helm/patches').rglob('*.helm'))
assert len(sources) == 274
for path in sources:
    slug = re.sub(r'[^a-z0-9._]+','-',path.stem.lower()).strip('-')
    expected = values((root / 'helm/dwarf/metadata' / f'original-{slug}.ttl').read_text())
    web = json.loads(importer.convert(path, '.json'))
    assert len(expected) == 231 and web['params'].keys() == importer.ports.keys() | {'helm.'+k for k in json.loads((root/'web/extension.json').read_text())}
    assert web['format'] == 'helm-bass-web-1' and web['name'] == path.stem
    assert {k:web['params']['helm.'+k] for k in expected} == expected, path
    with tarfile.open(fileobj=io.BytesIO(importer.convert(path, '.modpreset'))) as archive:
        assert len(archive.getnames()) == 3
        assert json.load(archive.extractfile('modpreset.json'))['plugin_uri'] == importer.uri
        preset, = [name for name in archive.getnames() if name.endswith('/preset.ttl')]
        assert values(archive.extractfile(preset).read().decode()) == expected

with tempfile.TemporaryDirectory() as tmp:
    path = Path(tmp) / 'Invalid.helm'
    for route in ([{'source':'unknown','destination':'formant_x','amount':.3}], [{}]*9):
        path.write_text(json.dumps(dict(synth_version='0.9.0',settings=dict(modulations=route))))
        try:
            importer.convert(path, '.json')
        except ValueError:
            continue
        raise AssertionError('Invalid routes accepted')
print('PASS 274 Helm imports in both formats and rejection of unsupported routes')
