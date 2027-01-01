#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Run in dwarf/ to regenerate matching LV2 port IDs, ranges and presets."""
from pathlib import Path
import original
from factory import extra_ports, import_bank
uri = "urn:helm-bass:mod-dwarf:live-fast"
ns = """@prefix lv2: <http://lv2plug.in/ns/lv2core#> .
@prefix mod: <http://moddevices.com/ns/mod#> .
@prefix doap: <http://usefulinc.com/ns/doap#> .
@prefix urid: <http://lv2plug.in/ns/ext/urid#> .
@prefix atom: <http://lv2plug.in/ns/ext/atom#> .
@prefix time: <http://lv2plug.in/ns/ext/time#> .
@prefix units: <http://lv2plug.in/ns/extensions/units#> .
@prefix midi: <http://lv2plug.in/ns/ext/midi#> .
@prefix pset: <http://lv2plug.in/ns/ext/presets#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
@prefix rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .
"""
waves = ['Sine','Triangle','Square','Saw down','Saw up','3 steps','4 steps','8 steps','3 pyramid','5 pyramid','9 pyramid']
ports = [
 ('midi','MIDI In','atom:AtomPort ; atom:bufferType atom:Sequence ; atom:supports midi:MidiEvent, time:Position'),
 ('pitch','Pitch CV','lv2:CVPort, mod:CVPort'),
 ('env','Envelope CV','lv2:CVPort, mod:CVPort'),
 ('trig','Trigger CV','lv2:CVPort, mod:CVPort'),
 ('left','Left','lv2:AudioPort'),('right','Right','lv2:AudioPort'), ('audio_in','Bass In','lv2:AudioPort')]
# symbol, display name, minimum, maximum, default, optional enumeration or integer
controls = [
 ('mode','Input',0,3,3,['MIDI','CV Gate','CV Trigger','JT Live']),
 ('shift','CV Transpose (st)',-24,24,0,True),
 ('length','Trigger Length (ms)',5,3000,240),
 ('env_amp','Envelope to Level',0,1,0.5),
 ('env_cut','Envelope to Cutoff (st)',-72,72,0),
 ('voices','MIDI Voices',1,8,1,True),
 ('bend','MIDI Bend (st)',1,24,2,True),
 ('velocity','Velocity',-1,1,0.65),
 ('wave1','Osc 1 Wave',0,10,4,waves),
 ('wave2','Osc 2 Wave',0,10,2,waves),
 ('osc2','Osc 2 Level',0,1,0.32),
 ('tune','Osc 2 Detune (ct)',-100,100,4),
 ('octave','Osc 2 Octave',-2,2,0,True),
 ('sub','Sub Level',0,1,0.15),
 ('cross','Cross Mod',0,1,0),
 ('cut','Cutoff (MIDI)',28,127,74),
 ('res','Resonance',0,1,0.24),
 ('sweep','Filter Sweep (st)',-72,72,24),
 ('decay','Filter Decay (ms)',10,4000,230),
 ('attack','Attack (ms)',0,3000,0),
 ('release','Release (ms)',0,4000,110),
 ('space','Reverb Mix',0,0.7,0),
 ('level','Output',0,1,0.42),
 ('fade','Fade to synth (ms)',0,60,10),
 ('direct','Attack level',0,3,1),
 ('blend','Keep bass',0,1,0)]
controls.extend(extra_ports(waves))
controls.append(('filter_lock','Filter Lock',0,1,0,['Off','On']))
assert len(ports)+len(controls)==70
# 0.10 appended a CV port after the controls. Keep the hole in the enum
# and Range table, but never write CV data as part of a preset.
legacy = controls[:]
fade_cv = ('synth_fade','Synth Fade CV',0,10,0)
switch = ['Off','On']
divisions = ['32/1','16/1','8/1','4/1','2/1','1/1','1/2','1/4','1/8','1/16','1/32','1/64']
def choice(key, title, labels, default=0):
    return (key, title, 0, len(labels)-1, default, labels)

def clock(key, label, division, low, high, hz, free=None):
    skip = 6 if key == 'stutter' else 0
    return [
        choice(key+'_sync',label+' Sync',['Hz','Beat','Dotted','Triplet'],1),
        choice(key+'_tempo',label+' Division',divisions[skip:],division-skip),
        ((free or key)+'_frequency',label+' Rate (Hz)',low,high,hz),
    ]

motion = [
    choice('filter_style','Filter Style',['12 dB','24 dB','Shelf']),
    choice('filter_shelf','Shelf Type',['Low','Band','High']),
    ('filter_blend','Filter LP / BP / HP',0,2,0),
    choice('distortion_type','Distortion Type',['Soft clip','Hard clip','Linear fold','Sine fold']),
    ('distortion_mix','Distortion Mix',0,1,1),
    ('beats_per_minute','Tempo (BPM)',20,300,120),
    choice('arp_on','Arpeggiator',switch),
    choice('arp_pattern','Arp Pattern',['Up','Down','Up-down','As played','Random']),
    ('arp_octaves','Arp Octaves',1,4,2,True),
    ('arp_gate','Arp Gate',0,1,.5),
    *clock('arp','Arp',9,.5,16,4),
    choice('stutter_on','Stutter',switch),
    ('stutter_softness','Stutter Softness',0,1,.2),
    *clock('stutter','Stutter',9,1,128,8),
    *clock('stutter_resample','Resample',7,.0078125,16,2),
    ('mod_attack','Mod Attack (ms)',0,16000,0),
    ('mod_decay','Mod Decay (ms)',0,16000,2250),
    ('mod_sustain','Mod Sustain',0,1,.5),
    ('mod_release','Mod Release (ms)',0,16000,2250),
]
for key,label,division in [('mono_lfo_1','LFO 1',6),('mono_lfo_2','LFO 2',7),('poly_lfo','Poly LFO',8)]:
    motion.extend([choice(key+'_waveform',label+' Wave',waves+['S&H','Glide']),
                   (key+'_amplitude',label+' Depth',-1,1,1),
                   *clock(key,label,division,.0078125,64,2)])
    if key != 'poly_lfo':
        motion.append(choice(key+'_retrigger',label+' Reset',['Free','Note']))
motion.extend([('num_steps','Steps',1,32,8,True),('step_smoothing','Step Smooth (ms)',0,500,0),
               choice('step_sequencer_retrigger','Step Reset',['Free','Note'],1),
               *clock('step_sequencer','Steps',9,.03125,64,4,'step')])
motion.extend((f'step_seq_{i:02d}',f'Step {i+1}',-1,1,0) for i in range(32))
# Destination-major, matching BassMatrix in helm_voice_handler.cpp.
matrix = [(f'mx_{key}_{src}',f'{label} to {title}',-depth,depth,0)
          for key,title,depth in [('cut','Cutoff (st)',60),('res','Resonance',1),
                                  ('pitch','Pitch (st)',24),('cross','Cross Mod',.5)]
          for src,label in [('lfo1','LFO 1'),('lfo2','LFO 2'),('poly','Poly LFO'),
                            ('mod','Mod Env'),('steps','Steps')]]
delay_clock = [choice('delay_sync','Delay Sync',['ms','Beat','Dotted','Triplet']),
               choice('delay_tempo','Delay Division',divisions,9)]
# Append after the original 176 ports. Morph stays off unless a patch opts in.
morph = [
    choice('morph_mode','Morph Mode',['Off','Waveform','Harmonic']),
    choice('morph_freeze','Freeze Capture',switch),
    choice('morph_octave','Match JT Octave',['-1','0','+1','+2'],1),
    ('morph_delay','Capture Delay (ms)',0,120,0),
    ('morph_start','Morph Start (%)',0,100,0),
    ('morph_amount','Morph Target (%)',0,100,70),
    ('morph_time','Morph Time (ms)',0,2000,150),
    ('morph_curve','Morph Curve',-1,1,0),
    ('morph_env','Envelope to Morph (%)',-100,100,0),
    ('morph_phase','Waveform Phase (degrees)',-180,180,0),
    ('morph_split','Keep Bass Harmonics',0,32,3,True),
    ('morph_partials','Harmonic Count',1,32,32,True),
    ('morph_balance','Odd to Even',-1,1,0),
    ('morph_tilt','Harmonic Tilt (dB/oct)',-3,3,0),
]
morph_monitor = ('morph_monitor','Morph Position (%)',-1,100,-1)
controls.extend(motion+matrix+delay_clock+morph)
# Clock source belongs to the board. Factory patches leave it alone.
# MOD writes the designated BPM port even with the transport stopped.
clock_source = choice('clock_source','Clock Source',['Internal','Host'])
host_bpm = ('host_bpm','Host Tempo',0,300,0)
clock_monitor = ('clock_monitor','Available Host Tempo',0,300,0)
ordered = legacy+[fade_cv]+motion+matrix+[clock_source,host_bpm,clock_monitor]+delay_clock+morph+[morph_monitor]
view=('view','Live Graphs',0,0,0)
ordered.append(view)
# PC routing is per instrument, independent of the selected sound. Keep the
# original 192 indices, including the graph atom port, intact.
pc_channel=choice('pc_channel','Program Change Channel',['Omni']+[str(i) for i in range(1,17)]+['Off'])
pc_monitor=('pc_monitor','Last Program Change',-1,47,-1,True)
ordered.extend([pc_channel,pc_monitor])
# Keep the old 194 port indices and all existing default values.
pc_ranges = controls[:]
# Treat the original engine's source/target lists separately. New routes
# connect directly to LFO 3 and the two wavetable positions in routes.hpp.
def additions(p):
    key = p[0]
    if key in ('wave1', 'wave2'):
        labels = ['WT SineSaw', 'WT Bend', 'WT Reso', 'WT Vowel']
    elif key.startswith('route_') and key.endswith('_source'):
        labels = ['LFO 3']
    elif key.startswith('route_') and key.endswith('_target'):
        labels = ['WT 1 position', 'WT 2 position']
    else:
        return p
    return choice(key, p[1], p[5]+labels, p[4])

extended = [additions(p) for p in original.controls()]
study = [
    choice('mono_lfo_3_waveform','LFO 3 Wave',waves+['S&H','Glide'],11),
    ('mono_lfo_3_amplitude','LFO 3 Depth',-1,1,1),
    choice('mono_lfo_3_sync','LFO 3 Sync',['Hz','Beat','Dotted','Triplet','Steps'],4),
    choice('mono_lfo_3_tempo','LFO 3 Division',divisions,8),
    ('mono_lfo_3_frequency','LFO 3 Rate (Hz)',.0078125,64,2),
    choice('mono_lfo_3_retrigger','LFO 3 Reset',['Free','Note'],1),
    ('wt_1_position','WT 1 position',0,1,.5),
    ('wt_2_position','WT 2 position',0,1,.5),
    choice('sf_on','Static/Follow',switch),
    ('sf_mask_lo','Follow mask 1–16',0,65535,43690,True),
    ('sf_mask_hi','Follow mask 17–32',0,65535,43690,True),
    choice('sf_policy','Step policy',['Steps','All S','All F']),
    choice('sf_root','Step root',['C','C♯/D♭','D','D♯/E♭','E','F','F♯/G♭','G','G♯/A♭','A','A♯/B♭','B']),
    choice('sf_scale','Step scale',['Chromatic','Major · Ionian','Minor · Aeolian',
           'Dorian','Phrygian','Lydian','Mixolydian','Locrian','Harmonic minor',
           'Melodic minor ↑','Major pentatonic','Minor pentatonic','Minor blues']),
]
ordered = [additions(p) for p in original.extend(ordered)] + extended
assert len(ports)+len(ordered)==232
ordered += study
names=[p[0] for p in ports+ordered]
assert len(controls)==179, len(controls)
assert len(set(names))==len(names)
out=[]
for i,p in enumerate(ports+ordered):
    sym,name=p[:2]
    if p is view:
        assert i==191
        out.append('[ a lv2:OutputPort, atom:AtomPort ; lv2:index 191 ; lv2:symbol "view" ; lv2:name "Live Graphs" ; atom:bufferType atom:Sequence ; atom:supports <http://lv2plug.in/ns/ext/patch#Message> ; lv2:designation lv2:control ; lv2:portProperty lv2:connectionOptional ; <http://lv2plug.in/ns/ext/resize-port#minimumSize> 1024 ]')
        continue
    if p is fade_cv:
        out.append('[ a lv2:InputPort, lv2:CVPort, mod:CVPort ; lv2:index 70 ; lv2:symbol "synth_fade" ; lv2:name "Synth Fade CV" ; lv2:portProperty lv2:connectionOptional ; lv2:minimum 0.0 ; lv2:maximum 10.0 ]')
        continue
    typ='lv2:OutputPort' if sym in ('left','right','clock_monitor','morph_monitor','pc_monitor') else 'lv2:InputPort'
    kind=p[2] if i<len(ports) else 'lv2:ControlPort'
    body=f'[ a {typ}, {kind} ;\n    lv2:index {i} ; lv2:symbol "{sym}" ; lv2:name "{name}"'
    if sym in ('beats_per_minute','host_bpm','clock_monitor'):
        body+=' ; units:unit units:bpm'
    if p is host_bpm:
        body+=' ; lv2:designation time:beatsPerMinute ; lv2:portProperty lv2:connectionOptional, <http://lv2plug.in/ns/ext/port-props#notOnGUI>'
    if p in (clock_monitor, morph_monitor, pc_channel, pc_monitor) or p in extended or p in study:
        body+=' ; lv2:portProperty lv2:connectionOptional'
    if i<4 or sym=='audio_in': body+=' ; lv2:portProperty lv2:connectionOptional'
    if 1<=i<=3: body+=' ; lv2:minimum 0.0 ; lv2:maximum 10.0'
    if i>=len(ports):
        body+=f' ;\n    lv2:minimum {p[2]} ; lv2:maximum {p[3]} ; lv2:default {p[4]}'
        if len(p)>5:
            body+=' ; lv2:portProperty lv2:integer'
            if isinstance(p[5],list):
                body+=', lv2:enumeration ;\n    lv2:scalePoint '+', '.join(f'[ rdfs:label "{v}" ; rdf:value {j} ]' for j,v in enumerate(p[5]))
    out.append(body+' ]')
metadata=Path('metadata')
metadata.mkdir(exist_ok=True)
manifest=ns+f'<{uri}> a lv2:Plugin ; lv2:binary <helm_bass.so> ; rdfs:seeAlso <helm.ttl> .\n'
(metadata/'helm.ttl').write_text(ns+f"""
<{uri}#graphs> a lv2:Parameter ; rdfs:label "Live Graphs" ; rdfs:range atom:Vector .
<{uri}> a lv2:Plugin, lv2:InstrumentPlugin, doap:Project ;
  doap:homepage <https://github.com/awkinnunen/Helm-Bass-Synth-Suite> ;
  doap:maintainer [ <http://xmlns.com/foaf/0.1/name> "awkinnunen" ; <http://xmlns.com/foaf/0.1/homepage> <https://github.com/awkinnunen/Helm-Bass-Synth-Suite> ] ;
  doap:name "Helm Bass" ; mod:brand "awkinnunen" ; mod:label "Helm Bass" ;
  doap:license <https://www.gnu.org/licenses/gpl-3.0.html> ;
  rdfs:comment "Bass synth adapted from Helm by Matt Tytel. JT Live takes Audio, Pitch, Envelope, Trigger and optional Synth Fade CV. The bass feeds the voice filter until Pitch rises above zero. Waveform and 32-partial Harmonic morphing use Bass In to shape Osc 1 in JT Live. Modes 0 to 2 retain the standalone synth." ;
  lv2:requiredFeature urid:map ; lv2:minorVersion 10 ; lv2:microVersion 0 ;
  lv2:optionalFeature <http://kx.studio/ns/lv2ext/control-input-port-change-request> ;
  <http://lv2plug.in/ns/ext/patch#readable> <{uri}#graphs> ;
  lv2:port """+',\n  '.join(out)+' .\n')
sounds=[
 ('Live Round',dict(mode=3,attack=0,env_amp=.50,env_cut=15,cut=78,fade=10,release=45)),
 ('Live Synth',dict(mode=3,attack=0,env_amp=.65,cut=80,fade=8,direct=0,release=40)),
 ('Live Blend',dict(mode=3,attack=0,env_amp=.4,env_cut=20,blend=.35,fade=16,sub=.08,morph_mode=1)),
 ('Round Bass',dict(mode=3,env_amp=0,direct=3,morph_mode=1)),
 ('Glass Pluck',dict(mode=3,env_amp=0,wave1=0,wave2=0,cross=.28,octave=1,osc2=.22,cut=102,sweep=16,sub=.08,release=180)),
 ('Slow Octave',dict(wave1=1,wave2=4,octave=1,tune=8,attack=240,release=650,space=.24,voices=3,sweep=10,sub=0)),
 ('CV Gate Bass',dict(mode=1,shift=12,env_cut=20,cut=64,res=.36)),
 ('CV Pulse',dict(mode=2,wave1=2,sweep=38,decay=125,length=180,release=60))]
# Keep the original eight presets together and identify every preset by URI.
sounds = [(name, values, "Live + MIDI / CV", "") for name, values in sounds]
sounds.extend(import_bank(legacy, pc_ranges, metadata))
controls = [additions(p) for p in original.extend(controls)] + extended + study
manifest += original.build(uri,ns,controls,metadata)
assert len(sounds)==48 and len({s[0] for s in sounds})==48
presets=ns
banks={}
for group in ("Synth Bass", "Rhythmic", "Lead Synth", "Pad", "Keys", "Live + MIDI / CV"):
    key = group.split()[0].lower()
    banks[group] = f'<{uri}:bank-{key}>'
    presets += f'{banks[group]} a pset:Bank ; rdfs:label "{group}" .\n'
for j,(name,settings,group,author) in enumerate(sounds):
    if settings.get('mode',0)!=3: settings.setdefault('env_amp',0)
    assert set(settings)<=set(names)
    ref=f'<{uri}:preset-{j}>'
    manifest+=f'{ref} a pset:Preset ; lv2:appliesTo <{uri}> ; rdfs:seeAlso <presets.ttl> .\n'
    credits = ""
    if author:
        credits = (f'doap:license <https://creativecommons.org/licenses/by/4.0/> ; '
                   f'rdfs:comment "Helm factory patch by {author}, adapted for JT Live and gain-matched." ; ')
    presets+=f'\n{ref} a pset:Preset ; lv2:appliesTo <{uri}> ; pset:bank {banks[group]} ; {credits}rdfs:label "{name}" ;\n  lv2:port '+',\n  '.join(
        f'[ lv2:symbol "{p[0]}" ; pset:value {float(settings.get(p[0],p[4]))} ]' for p in controls)+' .\n'
(metadata/'manifest.ttl').write_text(manifest + f'<{uri}#default> a pset:Preset ; lv2:appliesTo <{uri}> ; rdfs:label "Default" ; rdfs:seeAlso <default.ttl> .\n')
default_ports = [p for p in ordered if p not in (fade_cv, clock_monitor, morph_monitor, view, pc_channel, pc_monitor)]
(metadata/'default.ttl').write_text(ns+f'<{uri}#default> a pset:Preset ; lv2:appliesTo <{uri}> ; pset:bank {banks["Live + MIDI / CV"]} ; lv2:port '+',\n  '.join(
    f'[ lv2:symbol "{p[0]}" ; pset:value {p[4]} ]' for p in default_ports)+' .\n')
(metadata/'presets.ttl').write_text(presets)
# Matching numeric preset URI suffixes and MIDI programs are part of the ABI.
# Use the same values as presets.ttl but never change how notes reach Helm.
program_controls = [p for p in controls if p[0] != 'mode']
with Path('programs.hpp').open('w') as f:
    f.write('// Generated by generate.py. GPL-3.0-or-later. See FACTORY.txt for patch credits.\n')
    f.write('#pragma once\n#include "ports.hpp"\nnamespace hb {\n')
    f.write('constexpr Port programPorts[] = {\n')
    for i in range(0,len(program_controls),8):
        f.write('    '+', '.join(p[0] for p in program_controls[i:i+8])+',\n')
    f.write('};\nconstexpr unsigned programSize = sizeof(programPorts)/sizeof(*programPorts);\n')
    f.write('constexpr float programs[][programSize] = {\n')
    for pc,(name,settings,_,_) in enumerate(sounds):
        f.write('  { // PC %d · %s\n' % (pc,name))
        for i in range(0,len(program_controls),12):
            f.write('    '+', '.join(str(float(settings.get(p[0],p[4])))+'f'
                                    for p in program_controls[i:i+12])+',\n')
        f.write('  },\n')
    f.write('};\nconstexpr unsigned programCount = sizeof(programs)/sizeof(*programs);\n}\n')
Path('ports.hpp').write_text('// Generated by generate.py. GPL-3.0-or-later\n#pragma once\nnamespace hb {\nconstexpr char uri[] = "'+uri+'";\nenum Port { '+', '.join(names)+', count };\nstruct Range { float lo, hi, def; };\nconstexpr Range ranges[] = {\n'+''.join('    {%s, %s, %s}, // %s\n'%(*p[2:5],p[0]) for p in ordered)+'};\n}\n')

# Compile a port map for the extra controls. Resolve the names only at startup.
extra = extra_ports(waves)
with Path('ports.hpp').open('a') as header:
    header.write('\nnamespace hb {\nconstexpr const char* extra_names[] = {\n')
    for symbol, *_ in extra:
        engine_name = "osc_2_transpose" if symbol == "osc_2_offset" else symbol
        header.write(f'    "{engine_name}",\n')
    header.write('};\n}\n')

    header.write('namespace hb {\nstruct MotionPort { const char* name; bool discrete; };\n')
    header.write('constexpr MotionPort motion_ports[] = {\n')
    for port in motion:
        header.write('    {"%s",%s},\n' % (port[0], 'true' if len(port)>5 else 'false'))
    header.write('};\n}\n')

with Path("ports.hpp").open("a") as header:
    original.write_header(header)
