"""Feed the actual three snapshot settings to the offline Dwarf host."""
from array import array
from pathlib import Path
import json,wave
from rdflib import Graph, Namespace, RDF
lv=Namespace('http://lv2plug.in/ns/lv2core#')
directory=Path('build/board-test')
directory.mkdir(exist_ok=True)
with wave.open('docs/audio/01-input.wav','rb') as w:
    assert (w.getframerate(),w.getnchannels(),w.getsampwidth())==(48000,2,2)
    audio=array('f',(x/32768 for x in array('h',w.readframes(w.getnframes()))[::2]))
    audio.extend([0.]*(-len(audio)%128))
    (directory/'riff.f32').write_bytes(audio.tobytes())
snapshots=json.loads(Path('build/Helm_Bass_Synth_Suite.pedalboard/snapshots.json').read_text())['snapshots']
for i,s in enumerate(snapshots):
    data=[]
    for key,ttl in [('jt_bass_cv','jt/JTBassMIDICVFast.lv2/JTBassMIDI.ttl'),('helm_bass','helm/dwarf/metadata/helm.ttl')]:
        g=Graph().parse(ttl,format='ttl')
        uri,=g.subjects(RDF.type,lv.Plugin)
        ports=sorted(g.objects(uri,lv.port),key=lambda p:int(g.value(p,lv['index'])))
        settings=s['data'][key]['ports']
        data.extend(settings.get(str(g.value(p,lv.symbol)),0) for p in ports[int(key=='helm_bass'):])
    assert len(data)==223
    (directory/f'{i}.txt').write_text(' '.join(map(str,data)))
