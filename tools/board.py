# SPDX-License-Identifier: GPL-3.0-or-later
"""Build a standalone Dwarf pedalboard from the two LV2 bundles."""
import json, sys, shutil
from pathlib import Path
from rdflib import Graph, Namespace, RDF, RDFS, URIRef

LV = Namespace('http://lv2plug.in/ns/lv2core#')
PS = Namespace('http://lv2plug.in/ns/ext/presets#')
src = Path(__file__).resolve().parents[1] / 'example'
bundles, output = map(Path, sys.argv[1:])
output.mkdir(parents=True,exist_ok=True)
board = 'Helm_Bass_Synth_Suite'
out = output / (board + '.pedalboard')
out.mkdir(exist_ok=True)
names = ['MT Filtered Bass 1','CM Kleer Arp','SF Brass Soft Stutter']
snapshots = [dict(name=name, data={}) for name in names]
blocks = []
for number,(instance,folder,x,y) in enumerate([
    ('jt_bass_cv','JTBassMIDICVFast.lv2',275,160),
    ('helm_bass','HelmBassLiveFast.lv2',990,180)],1):
    g=Graph()
    for path in (bundles/folder).glob('*.ttl'):
        g.parse(path,format='ttl')
    uri,=g.subjects(RDF.type,LV.Plugin)
    ports=sorted(g.objects(uri,LV.port),key=lambda p:int(g.value(p,LV['index'])))
    symbols={p:str(g.value(p,LV.symbol)) for p in ports}
    defaults={symbols[p]:float(g.value(p,LV.default)) for p in ports
              if (p,RDF.type,LV.ControlPort) in g and (p,RDF.type,LV.InputPort) in g}
    assert len(defaults)==(28 if number==1 else 234)
    for snap in snapshots:
        values=defaults.copy()
        if number==1:
            values.update(crossfade=1,sync=0,synth_in=10,bass_out=120,host_bpm=120)
        else:
            preset,=[p for p in g.subjects(LV.appliesTo,uri) if str(g.value(p,RDFS.label))==snap['name']]
            sound={str(g.value(p,LV.symbol)):float(g.value(p,PS.value)) for p in g.objects(preset,LV.port)}
            assert len(sound)==231 and sound.keys()<=values.keys() and sound['mode']==3
            values.update(sound,clock_source=1,host_bpm=120)
            # Keep the named factory sounds intact. Only trim the board copies.
            values.update(space=0,osc_1_unison_voices=1,osc_2_unison_voices=1)
            values['level']*=0.80
        # Embed controls so recalling a snapshot does not require user presets.
        snap['data'][instance]=dict(parameters={},ports=values,bypassed=False,preset='')
    initial=snapshots[0]['data'][instance]['ports']
    refs=',\n        '.join(f'<{instance}/{s}>' for s in [*symbols.values(),':bypass'])
    blocks.append(f"""<{instance}>
    ingen:canvasX {x}.0 ; ingen:canvasY {y}.0 ;
    ingen:enabled true ; ingen:polyphonic false ;
    lv2:minorVersion {g.value(uri,LV.minorVersion)} ; lv2:microVersion {g.value(uri,LV.microVersion)} ;
    mod:builderVersion 0 ; mod:releaseNumber 0 ;
    lv2:port {refs} ;
    lv2:prototype <{uri}> ; pedal:instanceNumber {number} ;
    pedal:preset <> ; a ingen:Block .""")
    for p,sym in symbols.items():
        direction='InputPort' if (p,RDF.type,LV.InputPort) in g else 'OutputPort'
        kind=next(('lv2:'+k for k in ['AudioPort','CVPort','ControlPort'] if (p,RDF.type,LV[k]) in g),'atom:AtomPort')
        props='atom:bufferType atom:Sequence ; atom:supports midi:MidiEvent ; ' if kind=='atom:AtomPort' else ''
        if sym=='view':
            props='atom:bufferType atom:Sequence ; atom:supports <http://lv2plug.in/ns/ext/patch#Message> ; '
        if sym in initial:
            assert float(g.value(p,LV.minimum))<=initial[sym]<=float(g.value(p,LV.maximum))
            props+=f'ingen:value {initial[sym]} ; '
        blocks.append(f'<{instance}/{sym}> {props}a {kind}, lv2:{direction} .')
    blocks.append(f'<{instance}/:bypass> ingen:value 0 ; a lv2:ControlPort, lv2:InputPort .')
shutil.copyfile(src/'manifest.ttl',out/'manifest.ttl')
(out/'addressings.json').write_text('{}\n')
(out/'snapshots.json').write_text(json.dumps(dict(current=0,snapshots=snapshots),indent=2,sort_keys=True)+'\n')
graph=out/(board+'.ttl')
graph.write_text((src/'graph.ttl').read_text().replace('# PLUGINS','\n\n'.join(blocks)))
parsed=Graph().parse(graph,format='ttl')
assert len(list(parsed.triples((None,URIRef('http://drobilla.net/ns/ingen#head'),None))))==9
print(out, names)
