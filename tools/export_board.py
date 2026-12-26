# SPDX-License-Identifier: GPL-3.0-or-later
"""Run from the project root. Supply the path to MOD UI's mod directory."""
from pathlib import Path
import tempfile, sys
from rdflib import Graph, Namespace
sys.path.insert(0,sys.argv[1])
import pedalboard_share as pb

path=Path('build/Helm_Bass_Synth_Suite.pedalboard')
graph=Graph().parse(path/'Helm_Bass_Synth_Suite.ttl',format='ttl')
lv=Namespace('http://lv2plug.in/ns/lv2core#')
plugins=[dict(uri=str(uri),minorVersion=int(graph.value(block,lv.minorVersion)),
              microVersion=int(graph.value(block,lv.microVersion)))
         for block,uri in graph.subject_objects(lv.prototype)]
assert len(plugins)==2
header=pb.make_header("Helm Bass Synth Suite",plugins,[], "", "dwarf")
data=pb.pack(str(path),header)
with tempfile.TemporaryDirectory() as d:
    h,b=pb.unpack(data,d)
    assert h==header and all((Path(b)/p.name).read_bytes()==p.read_bytes() for p in path.iterdir())
Path('downloads/Helm-Bass-Synth-Suite.modpedalboard').write_bytes(data)
