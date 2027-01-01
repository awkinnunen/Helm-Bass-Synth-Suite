# SPDX-License-Identifier: GPL-3.0-or-later
"""Build a separate bank from the pinned Helm factory files, without JT voicing edits."""
import math
import json
from pathlib import Path
import re

# Stable ordered port scale points. Depth is bipolar, in percent of the
# destination's native range (before Helm applies its parameter skew).
SOURCES = [
    ('mono_lfo_1','LFO 1'), ('mono_lfo_2','LFO 2'), ('poly_lfo','Poly LFO'),
    ('mod_envelope','Mod env'), ('fil_envelope','Filter env'), ('amp_envelope','Amp env'),
    ('step_sequencer','Steps'), ('velocity','Velocity'), ('mod_wheel','Mod wheel'),
    ('aftertouch','Pressure'), ('env','Envelope CV'),
]
TARGETS = [
    ('formant_x','Formant X',1), ('formant_y','Formant Y',1),
    ('cutoff','Cutoff',128), ('resonance','Resonance',1), ('filter_blend','Filter blend',2),
    ('fil_env_depth','Filter sweep',128), ('fil_attack','Filter attack',4),
    ('fil_decay','Filter decay',4), ('fil_sustain','Filter sustain',1),
    ('cross_modulation','Cross mod',.5),
    *[(f'osc_{osc}_{key}',f'Osc {osc} {label}',scale) for osc in (1,2)
      for key,label,scale in [('volume','level',1),('transpose','pitch',96),('tune','fine',2),
                             ('waveform','wave',10),('unison_detune','spread',100),('unison_voices','voices',14)]],
    ('sub_volume','Sub level',1),('sub_shuffle','Sub shuffle',1),('noise_volume','Noise',1),
    ('osc_feedback_amount','Osc feedback',2),('osc_feedback_transpose','Feedback pitch',48),
    ('osc_feedback_tune','Feedback fine',2),('portamento','Glide time',8),
    *[(key+'_'+suffix,label+' '+title,span)
      for key,label in [('mono_lfo_1','LFO 1'),('mono_lfo_2','LFO 2'),('poly_lfo','Poly LFO')]
      for suffix,title,span in [('frequency','rate',13),('amplitude','depth',2),
                                ('waveform','wave',12),('tempo','division',11)]],
    ('arp_octaves','Arp octaves',3),('arp_pattern','Arp pattern',4),('arp_tempo','Arp division',11),
    ('stutter_frequency','Stutter rate',14),('delay_frequency','Delay time',7),
    ('delay_feedback','Delay feedback',1),('delay_dry_wet','Delay mix',1),
    ('distortion_drive','Distortion drive',60),
]
# Keep the original route IDs in order. The shared mixer is sampled once
# per synthesis block. Its first ten controls follow the destination order.
MIX = [('osc_1_pan','Osc 1 pan',-100,100,0), ('osc_2_pan','Osc 2 pan',-100,100,0),
       ('sub_pan','Sub pan',-100,100,0), ('noise_pan','Noise pan',-100,100,0),
       ('bass_pan','Bass pan',-100,100,0), ('unison_width','Unison spread',0,100,0),
       ('arp_pan','Arp pan',-100,100,0), ('stereo_width','Stereo width',0,200,100),
       ('ping_pong','Ping pong',0,100,0), ('bass_level','JT bass level',0,1,1),
       ('mono_bass','Mono bass (Hz)',0,300,0)]
TARGETS += [(p[0],p[1],1 if p[0]=="bass_level" else 100) for p in MIX[:-1]]
SLOTS = 8

def controls():
    out = [('formant_on','Formant',0,1,0,['Off','On']),
           ('formant_x','Formant X',0,1,.5), ('formant_y','Formant Y',0,1,.5)]
    for slot in range(1,SLOTS+1):
        for kind, choices in [('source', SOURCES),('target',TARGETS)]:
            out.append((f'route_{slot}_{kind}',f'Route {slot} {kind}',0,len(choices),0,
                        ['Off']+[p[1] for p in choices]))
        out.append((f'route_{slot}_depth',f'Route {slot} depth (%)',-100,100,0))
    return out + MIX

# Only widen ranges. Keep factory.py's original clamps for the 48 PC sounds.
def extend(ports):
    bounds = dict(voices=(1,20), bend=(0,24), cut=(0,127), sweep=(-128,128),
                  decay=(0,16000), attack=(0,16000), release=(0,16000),
                  amp_decay=(0,16000), fil_attack=(0,16000), fil_release=(0,16000),
                  distortion_drive=(-30,72), space=(0,1),
                  stutter_frequency=(.0078125,128))
    def widen(p):
        key=p[0]
        if key in bounds:
            lo,hi=bounds[key]
            assert lo<=p[2] and hi>=p[3]
            return (*p[:2],lo,hi,*p[4:])
        if key=='filter_lock':
            return (*p[:3],2,p[4],p[5]+['Hit'])
        if key.endswith('_retrigger'):
            return (*p[:3],2,p[4],p[5]+['Transport'])
        return p
    return [widen(p) for p in ports]

# Defaults exported from the pinned Helm engine. Migrations follow
# src/common/load_save.cpp (GPL-3.0-or-later, Matt Tytel).
defaults={k:float(v) for k,v in (l.split() for l in Path(__file__).with_name('original.defaults').read_text().splitlines())}

def migrate(p):
    data=json.loads(p.read_text())
    v=data['synth_version']
    version=tuple(int(n) for n in v.split('.'))
    s=data['settings']
    routes=s.pop('modulations',[])
    if not isinstance(routes,list) or len(routes)>SLOTS:
        raise ValueError(f'Expected at most {SLOTS} modulation routes')
    if version<=(0, 5, 0):
        mix=s.pop('osc_mix')
        s.update(osc_1_volume=math.sqrt(1-mix),osc_2_volume=math.sqrt(mix))
        if any(m['destination']=='osc_mix' for m in routes):
            raise ValueError('Legacy osc_mix modulation is unsupported')
    if version<=(0, 7, 2) and s['stutter_on']:s.update(stutter_resample_sync=0,stutter_sync=0)
    if version<=(0, 8, 6):
        for osc in ('osc_1','osc_2'):
            s[osc+'_volume']=math.sqrt(s[osc+'_volume']**2*math.sqrt(1/(s[osc+'_unison_voices']+1)))
        s['sub_volume']*=math.sqrt(.5)
        if version<=(0, 5, 0):
            s['sub_octave']=1
            s['cutoff']-=s['keytrack']*12
        f=s.pop('filter_type')
        s['filter_on']=int(f<6)
        if 3<=f<6:s.update(filter_shelf=1 if f>=5 else 2 if f>=4 else 0,filter_style=2)
        elif f<3:
            if f>=1:s.update(filter_blend=1 if f>=2 else 2)
            s['filter_style']=0
        s.update(distortion_on=1,distortion_type=0,distortion_mix=1,distortion_drive=s.pop('filter_saturation')+(12 if f<6 else 0))
        if f<6:s['filter_drive']=-12
        for route in routes:
            if route['destination']=='filter_saturation':route['destination']='distortion_drive'
        for fx in ('delay','reverb'):
            wet=s[fx+'_dry_wet']
            if s[fx+'_on'] and 0<wet<1:
                nw=1-1/(1+(wet/(1-wet))**2)
                s[fx+'_dry_wet']=nw
                s['volume']*=math.sqrt(wet/math.sqrt(nw))
        s['beats_per_minute']/=60
    unknown=s.keys()-defaults.keys()
    if unknown:
        raise ValueError('Unsupported Helm settings: '+', '.join(sorted(unknown)))
    if not all(isinstance(x,(int,float)) and math.isfinite(x) for x in s.values()):
        raise ValueError('Expected finite numeric Helm settings')
    return dict(name=p.stem,group=p.parent.name,version=v,settings={**defaults,**s},routes=routes,author=data.get('author',''))

def values(patch):
    raw=migrate(patch)
    s=raw['settings']
    v=dict(s)
    octave=min(2,max(-2,round(s['osc_2_transpose']/12)))
    v.update(mode=3,env_amp=0,voices=s['polyphony'],bend=s['pitch_bend_range'],
             velocity=s['velocity_track'],wave1=s['osc_1_waveform'],wave2=s['osc_2_waveform'],
             osc2=s['osc_2_volume'],octave=octave,osc_2_offset=s['osc_2_transpose']-12*octave,
             tune=s['osc_2_tune']*100,sub=s['sub_volume'],cross=s['cross_modulation']*2,
             cut=s['cutoff'],res=s['resonance'],sweep=s['fil_env_depth'],
             space=s['reverb_dry_wet'] if s['reverb_on'] else 0,level=s["volume"]*.68,
             portamento=1000*2**s['portamento'],delay_frequency=1000*2**-s['delay_frequency'],
             beats_per_minute=s['beats_per_minute']*60,stutter_tempo=s['stutter_tempo']-6,
             step_smoothing=s['step_smoothing']*1000)
    # For very short factory hits, pitch tracking can outlast the entire
    # amplitude envelope. Only change the JT-specific attack timing.
    if raw['name'] in ('SF Cowbell 2','SF HH Silver','SF Horse 1','SF Horse 2',
                       'SF Nocky','SF Snare 1','SF Toms Nock 1'):
        v['filter_lock']=2
    for k in ('osc_1_tune','osc_feedback_tune'):
        v[k]=100*s[k]
    rename={'amp_attack':'attack','amp_release':'release','fil_decay':'decay'}
    for family in ('amp','fil','mod'):
        for part in ('attack','decay','release'):
            k=family+'_'+part
            v[rename.get(k,k)]=1000*s[k]**2
    for k in s:
        if k.endswith('_frequency') and k!='delay_frequency':
            v[k]=2**s[k]
    for i,r in enumerate(raw['routes'],1):
        si=[e[0] for e in SOURCES].index(r['source'])
        ti=[e[0] for e in TARGETS].index(r['destination'])
        v[f'route_{i}_source']=si+1
        v[f'route_{i}_target']=ti+1
        v[f'route_{i}_depth']=100*r['amount']/TARGETS[ti][2]
    return v

def write_header(f):
    f.write('namespace hb {\n')
    for key,items in [('routeSources',SOURCES),('routeTargets',TARGETS)]:
        f.write('constexpr const char* '+key+'[] = {\n')
        for p in items:
            f.write('    "'+p[0]+'",\n')
        f.write('};\n')
    # Topological constraints are installed once, never during audio processing.
    order=['fil_envelope','velocity','mod_envelope','amp_envelope','poly_lfo','aftertouch']
    indices=[str([s[0] for s in SOURCES].index(k)) for k in order]
    f.write('constexpr int routeOrder[] = {'+', '.join(indices)+'};\n')
    f.write('constexpr float routeSpans[] = {'+', '.join(str(float(t[2]))+'f' for t in TARGETS)+'};\n')
    f.write('constexpr int routeCount = '+str(SLOTS)+';\n}\n')

def validated_values(patch,ports):
    v=values(patch)
    result={}
    for key,_,lo,hi,default,*extra in ports:
        x=v.get(key,default)
        if not math.isfinite(x) or not lo-1e-4<=x<=hi+1e-4:
            raise ValueError(f'{patch.name}: {key} value {x} outside {lo}..{hi}')
        if extra:
            if abs(x-round(x))>=1e-4:
                raise ValueError(f'{patch.name}: expected discrete {key}, got {x}')
            x=round(x)
        result[key]=float(min(hi,max(lo,x)))
    return result

def build(uri,ns,ports,folder):
    # Keep one small Turtle file per preset so a recall does not have to
    # parse the entire factory bank. URLs are independent of sort order.
    base=Path('../patches/Factory Presets')
    files=sorted(base.rglob('*.helm'))
    assert len(files)==274 and len({p.stem for p in files})==274
    bank=f'<{uri}:bank-original>'
    manifest=f'{bank} a pset:Bank ; rdfs:label "Original" .\n'
    credits=['','Original · Helm factory bank, 274 patches',
             'https://github.com/mtytel/helm/tree/abdedd527e6e1cf86636f0f1e8a3e75b06ed166a/patches',
             'Converted to LV2 controls and eight modulation routes. JT Live input by default. Output trim 0.68 squared (-6.7 dB).','']
    for path in files:
        patch=json.loads(path.read_text())
        name,category=path.stem,path.parent.name
        author=patch['author'] or patch['license'].split(' by ')[-1].split('.')[0] or 'Author unspecified in source'
        license=patch['license']
        if 'creativecommons.org/licenses/by/4.0' in license:
            url='https://creativecommons.org/licenses/by/4.0/'
        else:
            assert 'GNU General Public License' in license
            url='https://www.gnu.org/licenses/gpl-3.0.html'
        credits.extend([category+'/'+name+' · '+author,license,''])
        slug=re.sub(r'[^a-z0-9._]+','-',name.lower()).strip('-')
        assert all(c.isalnum() or c in '-_.' for c in slug),name
        ref=f'<{uri}:original-{slug}>'
        label='Original · '+name
        header=f'{ref} a pset:Preset ; lv2:appliesTo <{uri}> ; pset:bank {bank} ; rdfs:label "{label}"'
        manifest+=header+f' ; rdfs:seeAlso <original-{slug}.ttl> .\n'
        fields=[f'[ lv2:symbol "{key}" ; pset:value {x} ]'
                for key,x in validated_values(path,ports).items()]
        (folder/f'original-{slug}.ttl').write_text(ns+header+f' ; doap:license <{url}> ; '
            f'rdfs:comment "{category} / {author} · Helm factory preset adapted to LV2." ;\n  lv2:port '+
            ',\n  '.join(fields)+' .\n')
    assert manifest.count('rdfs:seeAlso')==len(files)
    with (folder/'FACTORY.txt').open('a') as f:
        f.write('\n'.join(credits))
    return manifest
