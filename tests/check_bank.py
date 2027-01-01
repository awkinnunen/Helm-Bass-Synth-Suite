import json
from pathlib import Path
from rdflib import Graph, Namespace, RDF, RDFS, URIRef

directory = Path("build/HelmBassLiveFast.lv2")
graph = Graph()
for path in directory.glob("*.ttl"):
    graph.parse(path.as_posix(), format="turtle")
lv2 = Namespace("http://lv2plug.in/ns/lv2core#")
ps = Namespace("http://lv2plug.in/ns/ext/presets#")
uri = URIRef("urn:helm-bass:mod-dwarf:live-fast")
controls = {}
extra=json.loads(Path("web/extension.json").read_text())
for obj in graph.objects(uri, lv2.port):
    if (obj, RDF.type, lv2.ControlPort) in graph:
        symbol = str(graph.value(obj, lv2.symbol))
        controls[symbol] = tuple(float(graph.value(obj, lv2[p])) for p in ("index","minimum","maximum"))
view,=[p for p in graph.objects(uri,lv2.port) if str(graph.value(p,lv2.symbol))=='view']
assert int(graph.value(view,lv2['index']))==191 and (view,RDF.type,lv2.OutputPort) in graph
assert (view,lv2.portProperty,lv2.connectionOptional) in graph
assert len(controls) == 237
assert controls.pop("pc_channel") == (192,0,17)
assert controls.pop("pc_monitor") == (193,-1,47)
for obj in graph.objects(uri,lv2.port):
    if int(graph.value(obj,lv2['index']))>=192:
        assert (obj,lv2.portProperty,lv2.connectionOptional) in graph
assert controls.pop("clock_source")[0] == 171
assert controls.pop("host_bpm")[0] == 172
assert controls.pop("clock_monitor")[0] == 173
assert controls.pop("morph_monitor")[0] == 190
assert controls["morph_mode"][0] == 176
assert len(controls) == 231
patches = [p for p in graph.subjects(lv2.appliesTo, uri) if str(p).startswith(str(uri)+":preset-")]
assert len(patches) == 48
waveform = {"Live_Blend", "Round_Bass", "CM_Grit_Bass"}
harmonic = {"CM_Diddly", "CM_Supersaw", "OZ_Platinum", "SF_Clarinet"}
inputs = {"CV_Gate_Bass": 1, "CV_Pulse": 2}
# Protect the existing assignments against an accidental reorder of the bank.
program_map = (Path(__file__).resolve().parents[1]/"docs/MIDI.md").read_text().splitlines()
seen = set()
for pc,patch in enumerate(sorted(patches, key=lambda p:int(str(p).rsplit("-",1)[1]))):
    assert str(patch) == f"{uri}:preset-{pc}"
    bank = graph.value(patch, ps.bank)
    assert (bank, RDF.type, ps.Bank) in graph and graph.value(bank, RDFS.label)
    name = str(graph.value(patch, RDFS.label))
    assert f"| {pc:02} | {pc+1:02} | {name} | {pc//4+1} | {pc%4+1} |" in program_map, (pc, name)
    label = name.replace(" ", "_")
    values = {str(graph.value(port, lv2.symbol)): float(graph.value(port, ps.value))
              for port in graph.objects(patch, lv2.port)}
    seen.add(label)
    assert values["mode"] == inputs.get(label, 3), label
    assert values["morph_mode"] == (1 if label in waveform else 2 if label in harmonic else 0), label
    assert values["morph_amount"] == (100 if label == "CM_Diddly" else 70), label
    if label == "Round_Bass":
        assert values["direct"] == 3 and values["attack"] == 0
    if label == "CM_Grit_Bass":
        assert values["filter_on"] == values["distortion_on"] == 1
        assert values["cut"] == 94.64821625 and values["res"] == 0.28392899
        assert values["filter_blend"] == 0.182143 and values["sweep"] == 2.31428599
        assert values["filter_drive"] == 1.31428599 and values["distortion_drive"] == 6.42857122
        assert values["space"] == 0.02375 and values["level"] == 0.39107099
    assert values.keys() == controls.keys()
    for symbol, value in values.items():
        idx, low, high = controls[symbol]
        assert low <= value <= high, (patch, symbol)
    for symbol in values:
        if controls[symbol][0]>=232:
            assert values[symbol]==extra[symbol]
        elif controls[symbol][0]>=194:
            assert values[symbol]==(1 if symbol=='bass_level' else 100 if symbol=='stereo_width' else .5 if symbol in ('formant_x','formant_y') else 0)
    print(label, *(values[s] for s in sorted(values, key=controls.get) if controls[s][0]<194))
assert waveform | harmonic | {"Glass_Pluck"} | inputs.keys() <= seen
