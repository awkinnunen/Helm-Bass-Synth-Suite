# SPDX-License-Identifier: GPL-3.0-or-later
"""Assemble the two ARM bundles and the exact source tree offline."""
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
import hashlib
import shutil

root=Path(__file__).resolve().parents[1]
out=root/"downloads"
name="Helm-Bass-Synth-Suite"
files={"JT":"JTBAssMIDI-CV.tar.gz","HELM":"Helm-Synth-for-bass.tar.gz"}


def add(z, path, data):
    entry=ZipInfo(str(path),(2026,12,14,0,0,0))
    entry.compress_type=ZIP_DEFLATED
    entry.external_attr=(0o100755 if str(path).endswith(".sh") else 0o100644)<<16
    z.writestr(entry,data)


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def source_files():
    for top in ("jt","helm","tools","tests","docs","installer",".github","example","mod-plugin-builder","web"):
        for path in sorted((root/top).rglob("*")):
            rel=path.relative_to(root)
            if set(rel.parts)&{"build","__pycache__",".git"} or path.is_dir():
                continue
            if path.is_symlink() or path.suffix not in {
                ".cpp",".c",".h",".hpp",".py",".sh",".md",".txt",".png",".jpg",".wav",".WAV",
                ".defaults",".mk",".patch",".yml",".ttl",".js",".cjs",".css",".html",".helm",".svg",".am",".json"} and path.name not in {"Makefile","LICENSE"}:
                raise ValueError(f"Unreviewed source file {rel}")
            yield rel,path.read_bytes()
    for path in ("README.md","COPYING","FACTORY.txt","NOTICE.md","RELEASE.md",".gitignore"):
        yield path,(root/path).read_bytes()


def main():
    out.mkdir(exist_ok=True)
    source=out/"Source.zip"
    bundle=out/(name+".zip")
    main=(root/"installer/install.py").read_text()
    with ZipFile(source,"w") as z:
        for path,data in source_files():
            add(z,Path(name)/path,data)
    with ZipFile(bundle,"w") as z:
        for key,file in files.items():
            main=main.replace("@"+key+"_SHA256@",digest(out/file))
            add(z,file,(out/file).read_bytes())
        add(z,"__main__.py",main.encode())
        for path in ["COPYING","FACTORY.txt","NOTICE.md","RELEASE.md","README.md"]:
            add(z,path,(root/path).read_bytes())
        add(z,"Source.zip",source.read_bytes())
        for path in sorted((root/"docs").rglob("*")):
            if path.is_file() and "audio" not in path.parts:
                add(z,path.relative_to(root),path.read_bytes())
    browser=[out/"Helm-Bass-Web.html",out/"Helm-Bass-Study.html",out/"Helm-Bass-Web-Source.zip"]
    for path in browser:
        shutil.copyfile(root/"build/web"/path.name,path)
    with (out/"SHA256SUMS").open("w") as f:
        for path in [out/(name+".modpedalboard"),bundle,*(out/file for file in files.values()),source,*browser]:
            print(digest(path), " "+path.name,file=f)


if __name__=="__main__":
    main()
