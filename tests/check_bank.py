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
for obj in graph.objects(uri, lv2.port):
    if (obj, RDF.type, lv2.ControlPort) in graph:
        symbol = str(graph.value(obj, lv2.symbol))
        controls[symbol] = tuple(float(graph.value(obj, lv2[p])) for p in ("index","minimum","maximum"))
assert len(controls) == 168
default = URIRef(str(uri)+"#default")
values = {str(graph.value(port, lv2.symbol)): float(graph.value(port, ps.value))
          for port in graph.objects(default, lv2.port)}
assert values.keys() == controls.keys() - {"clock_monitor"}
for port in graph.objects(uri, lv2.port):
    symbol = str(graph.value(port, lv2.symbol))
    if symbol in values:
        assert values[symbol] == float(graph.value(port, lv2.default)), symbol
assert controls.pop("clock_source")[0] == 171
assert controls.pop("host_bpm")[0] == 172
assert controls.pop("clock_monitor")[0] == 173
assert len(controls) == 165
patches = [patch for patch in graph.subjects(lv2.appliesTo, uri) if patch != default]
assert len(patches) == 48
for patch in sorted(patches):
    bank = graph.value(patch, ps.bank)
    assert (bank, RDF.type, ps.Bank) in graph and graph.value(bank, RDFS.label)
    label = str(graph.value(patch, RDFS.label)).replace(" ", "_")
    values = {str(graph.value(port, lv2.symbol)): float(graph.value(port, ps.value))
              for port in graph.objects(patch, lv2.port)}
    assert values.keys() == controls.keys()
    for symbol, value in values.items():
        idx, low, high = controls[symbol]
        assert low <= value <= high, (patch, symbol)
    print(label, *(values[s] for s in sorted(values, key=controls.get)))
