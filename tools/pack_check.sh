#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
(cd downloads && sha256sum -c SHA256SUMS)
python3 -B tests/install.py downloads/Helm-Bass-Synth-Suite.zip
python3 -B - <<'PY'
from pathlib import Path
from zipfile import ZipFile
from tools.pack import source_files, name, files, digest, out, root
with ZipFile(out/"Source.zip") as source, ZipFile(out/(name+".zip")) as installer:
    assert source.testzip() is None and installer.testzip() is None
    assert installer.read("Source.zip") == (out/"Source.zip").read_bytes()
    expected = {str(Path(name)/rel): data for rel, data in source_files()}
    assert len(source.namelist()) == len(expected)
    assert set(source.namelist()) == expected.keys()
    for path, data in expected.items():
        assert source.read(path) == data, path
    main = (root/"installer/install.py").read_text()
    for key, file in files.items():
        main = main.replace("@"+key+"_SHA256@", digest(out/file))
    assert installer.read("__main__.py") == main.encode()
print("PASS source archive matches working tree and installed package")
PY
python3 -B tests/public_web.py
