#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Convert a local Helm patch to a Helm Bass 10.0 web or MOD preset."""
import argparse
import io
import json
from pathlib import Path
import re
import sys
import tarfile
import time

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / 'helm/dwarf'))
from original import validated_values

uri = 'urn:helm-bass:mod-dwarf:live-fast'
ports = json.loads((root / 'web/ports.json').read_text())
live = json.loads((root / 'web/live.json').read_text())
controls = [(key[5:], *info[1:5], *([info[5]] if info[6] or info[5] else []))
            for key, info in ports.items() if key.startswith('helm.') and
            key not in ('helm.clock_source', 'helm.host_bpm')]


def modpreset(name, params):
    slug = re.sub('[^A-Za-z0-9_]+', '_', name).strip('_') or 'Helm'
    header = dict(format=1, plugin_uri=uri, plugin_version='10.0', name=name,
                  os_version='', platform='desktop', files_left_out=[],
                  created=time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()))
    prefixes = ('@prefix lv2: <http://lv2plug.in/ns/lv2core#> .\n'
                '@prefix pset: <http://lv2plug.in/ns/ext/presets#> .\n'
                '@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .\n')
    label = json.dumps(name, ensure_ascii=False)
    preset = f'a pset:Preset ; lv2:appliesTo <{uri}> ; rdfs:label {label} ;'
    entries = ',\n  '.join(f'[ lv2:symbol "{k}" ; pset:value {x} ]' for k, x in params.items())
    files = {'modpreset.json': json.dumps(header),
             f'{slug}.lv2/manifest.ttl': prefixes + f'<preset.ttl> {preset} rdfs:seeAlso <preset.ttl> .\n',
             f'{slug}.lv2/preset.ttl': prefixes + f'<> {preset}\n  lv2:port {entries} .\n'}
    data = io.BytesIO()
    with tarfile.open(fileobj=data, mode='w:gz') as archive:
        for path, text in files.items():
            raw = text.encode('utf-8')
            info = tarfile.TarInfo(path)
            info.size = len(raw)
            archive.addfile(info, io.BytesIO(raw))
    return data.getvalue()


def convert(path, suffix):
    name = path.stem.strip()
    if not name or len(name.encode('utf-16-le')) > 128 or not name.isprintable():
        raise ValueError('Choose a printable file name of 1 to 64 characters')
    if path.suffix.lower() != '.helm' or path.stat().st_size > 1024 * 1024:
        raise ValueError('Expected a .helm patch of at most 1 MiB')
    values = validated_values(path, controls)
    # Reset the appended optional controls when importing classic patches.
    extension=json.loads((root/'web/extension.json').read_text())
    values.update(extension)
    if suffix == '.modpreset':
        return modpreset(name, values)
    if suffix != '.json':
        raise ValueError('Output must end in .json or .modpreset')
    params = dict(live)
    params.update(('helm.' + k, x) for k, x in values.items())
    return json.dumps(dict(format='helm-bass-web-1', name=name, params=params),
                      ensure_ascii=False, indent=2, allow_nan=False).encode('utf-8')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('input', type=Path, help='Source file (.helm)')
    parser.add_argument('output', type=Path, help='New file (.json or .modpreset)')
    args = parser.parse_args()
    try:
        converted = convert(args.input, args.output.suffix.lower())
        with args.output.open('xb') as f:
            f.write(converted)
    except (OSError, ValueError, TypeError, KeyError, ArithmeticError, AttributeError) as error:
        parser.error(str(error))
