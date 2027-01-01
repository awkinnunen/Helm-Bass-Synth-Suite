# SPDX-License-Identifier: GPL-3.0-or-later
"""Build a MOD pedal face from the actual LV2 port definitions."""
from pathlib import Path
from html import escape
import json
import shutil
import sys
from rdflib import Graph, Namespace, RDF, RDFS, URIRef

bundle = Path(sys.argv[1])
gui = bundle / "modgui"
gui.mkdir(exist_ok=True)
here = Path(__file__).parent
uri = "urn:helm-bass:mod-dwarf:live-fast"
graph = Graph()
for path in ("manifest.ttl", "helm.ttl", "presets.ttl", "default.ttl",
             *sorted(p.name for p in bundle.glob("original-*.ttl"))):
    graph.parse((bundle / path).as_posix(), format="turtle")
lv2 = Namespace("http://lv2plug.in/ns/lv2core#")
ps = Namespace("http://lv2plug.in/ns/ext/presets#")
ports = {}
for obj in graph.objects(URIRef(uri), lv2.port):
    if (obj, RDF.type, lv2.ControlPort) not in graph:
        continue
    points = sorted([dict(value=int(graph.value(sp, RDF.value)), label=str(graph.value(sp,RDFS.label)))
                     for sp in graph.objects(obj, lv2.scalePoint)], key=lambda p:p["value"])
    symbol = str(graph.value(obj, lv2.symbol))
    ports[symbol] = dict(symbol=symbol, index=int(graph.value(obj,lv2["index"])),
                         name=str(graph.value(obj, lv2.name)), scalePoints=points,
                         ranges={k:float(graph.value(obj, lv2[k])) for k in ("minimum","maximum","default")},
                         properties=[str(p).split("#")[-1] for p in graph.objects(obj,lv2.portProperty)],
                         units={}, designation=str(graph.value(obj,lv2.designation) or ""), comment="")
outputs = [ports.pop(k) for k in ("clock_monitor","morph_monitor","pc_monitor")]
host_input = ports.pop("host_bpm")
groups = {}
presets = []
for obj in graph.subjects(lv2.appliesTo, URIRef(uri)):
    group = graph.value(graph.value(obj, ps.bank), RDFS.label)
    assert group
    if str(group)=="Original":
        group="Original / "+str(graph.value(obj,RDFS.comment)).split(" / ")[0]
    groups[str(obj)] = str(group)
    presets.append(dict(uri=str(obj), label=str(graph.value(obj,RDFS.label)),
                        values={str(graph.value(p,lv2.symbol)):float(graph.value(p,ps.value))
                                for p in graph.objects(obj,lv2.port)}, path=""))
presets.sort(key=lambda p:p["label"])
Path("panel-data.json").write_text(json.dumps(dict(ports=list(ports.values())+[host_input],outputs=outputs,presets=presets)))
used = set()


# Bind the visible controls to the same ordered destinations as the DSP.
# Internal engine names sometimes differ from their LV2 counterparts.
sys.path.insert(0,str(here.parent/'dwarf'))
from original import TARGETS, SOURCES
# The optional controls are routed outside the original Helm engine.
SOURCES = SOURCES + [('mono_lfo_3', 'LFO 3')]
TARGETS = TARGETS + [(f'wt_{n}_position', f'WT {n} position', 1) for n in (1, 2)]
alias = dict(cutoff='cut', resonance='res', fil_env_depth='sweep', fil_decay='decay',
             cross_modulation='cross', osc_1_waveform='wave1', osc_2_waveform='wave2',
             osc_2_volume='osc2', osc_2_transpose='osc_2_offset', osc_2_tune='tune',
             sub_volume='sub')
targets = {alias.get(key,key):i for i,(key,_,_) in enumerate(TARGETS,1)}
assert len(targets)==len(TARGETS) and targets.keys()<=ports.keys()
for suffix,items in [('source', SOURCES), ('target', TARGETS)]:
    points=ports['route_1_'+suffix]['scalePoints']
    assert [(p['value'],p['label']) for p in points[1:]]==[(i,s[1]) for i,s in enumerate(items,1)]
lfo_sources = (1, 2, 12, 3)
graph_sources = {'amp':6, 'fil':5, 'mod':4, 'pattern':7, 'env':11, 'mono_lfo_3':12,
                 **{key:n for n,(key,_) in enumerate(SOURCES[:3],1)}}


def control(key):
    assert key not in used, key
    used.add(key)
    title = escape(ports[key]["name"])
    route=f' data-destination="{targets[key]}"' if key in targets else ''
    return f'mod-role="input-control-port"{route} mod-port-symbol="{key}" aria-label="{title}" title="{title}"'


def select(key):
    options = "".join(f'<option value="{i["value"]}">{escape(i["label"])}</option>'
                      for i in ports[key]["scalePoints"])
    assert options
    return f'<select {control(key)} mod-widget="select">{options}</select>'


def knob(key, label):
    ranges = ports[key]["ranges"]
    assert not ports[key]["scalePoints"]
    return f"""<div class="hb-dial">
      <span>{label}</span>
      <div class="hb-ring" data-min="{ranges['minimum']}" data-max="{ranges['maximum']}">
        <div class="hb-pot" {control(key)} mod-widget="film" mod-widget-rotation="280"></div>
      </div>
      <span class="hb-number" mod-role="input-control-value" mod-port-symbol="{key}"></span>
    </div>"""


def row(*items):
    return '<div class="hb-row">' + "".join(knob(*i) for i in items) + '</div>'


def plot(name, label, small=False):
    role=''
    if name in graph_sources and not small:
        src=graph_sources[name]
        role=f' data-source="{src}" role="button" tabindex="0" aria-pressed="false"'
        label='Route '+SOURCES[src-1][1]
    return f'<canvas class="hb-graph"{role} data-plot="{name}" width="720" height="122" aria-label="{label}"></canvas>'


def source_button(index):
    key, label = SOURCES[index-1]
    short = {'Envelope CV':'Env CV','Mod wheel':'Wheel'}.get(label,label)
    inside = f'<span>{short}</span>'
    if index in lfo_sources:
        inside+=f'<small></small>'+plot(key,label+' waveform',True)
    return (f'<button type="button" data-source="{index}" aria-pressed="false" '
            f'aria-label="Route {label}" title="Drag {label} onto a control, or select it and then choose a destination.">{inside}</button>')


rack = ('<div class="hb-sources" role="group" aria-label="Modulation sources">'
        + ''.join(source_button(i) for i in lfo_sources)
        + '<div class="hb-triggers">'+''.join(source_button(i) for i in (6,5,4,7,11,8,9,10))
        + '</div></div>')


def section(label, content, category="", side="", group=""):
    return f"""<div class="hb-part {category}" data-group="{group}">
      <div class="hb-head"><span>{label}</span>{side}</div>{content}</div>"""


def osc(index):
    return f'<div><div class="hb-wave">OSC {index}{select("wave"+index)}</div>' + plot("wave"+index,"Oscillator "+index) + '</div>'


def adsr(amp):
    ids = ("attack","amp_decay","amp_sustain","release") if amp else ("fil_attack","decay","fil_sustain","fil_release")
    return row(*zip(ids, ("Attack ms","Decay ms","Sustain","Release ms")))


def pair(label, key):
    return f'<label>{label}{select(key)}</label>'


def choices(*items):
    return '<div class="hb-choices">' + "".join(pair(*item) for item in items) + '</div>'


def grid(columns, *items):
    return f'<div class="hb-grid" style="grid-template-columns:{columns}">' + "".join(items) + '</div>'


preview = (here / 'wt-preview.json').read_text().strip()
assert [len(bank) for bank in json.loads(preview)] == [8] * 4
synth = grid("5fr 4fr",
    section("Oscillators", f'<div class="hb-waves" data-curves="{escape(preview)}">'+osc("1")+osc("2")+'</div>' +
            row(("osc_1_volume","Level 1"),("wt_1_position","WT Pos 1"),
                ("osc2","Level 2"),("wt_2_position","WT Pos 2"),("tune","Tune 2 ct"),("sub","Sub"),("cross","Cross"))),
    section("Filter", plot("filter","Filter shape") + row(("cut","Cutoff"),("res","Res"),
            ("filter_drive","Drive"),("sweep","Sweep"),("filter_blend","LP·BP·HP")), "hb-amber hb-filter",
            select("filter_style")+select("filter_shelf")+select("filter_on")))
synth += grid("5fr 4fr",
    section("Amplitude envelope", plot("amp","Amp ADSR")+adsr(True)),
    section("Filter envelope", plot("fil","Filter ADSR")+adsr(False),"hb-amber"))

voices = grid("1fr 1fr",
    section("Oscillator 1",plot("wave1","Oscillator 1")+row(("osc_1_transpose","Pitch st"),
        ("osc_1_tune","Tune ct"),("osc_1_unison_voices","Unison"),("osc_1_unison_detune","Spread ct")),
        side=pair("Harmonize","unison_1_harmonize")),
    section("Oscillator 2",plot("wave2","Oscillator 2")+row(("octave","Octave"),("osc_2_offset","Pitch st"),
        ("osc_2_unison_voices","Unison"),("osc_2_unison_detune","Spread ct")),
        side=pair("Harmonize","unison_2_harmonize")))
voices += grid("3fr 3fr 3fr",
    section("Sub + noise",choices(("Wave","sub_waveform"),("Low sub","sub_octave")) +
        row(("sub_shuffle","Shuffle"),("noise_volume","Noise"))),
    section("Oscillator feedback",plot("feedback","Feedback amount")+
        row(("osc_feedback_amount","Amount"),("osc_feedback_transpose","Pitch st"),("osc_feedback_tune","Tune ct")),"hb-amber"),
    section("Articulation",choices(("Legato","legato"),("Glide","portamento_type")) +
        row(("keytrack","Key track"),("portamento","Glide ms"))))

live = grid("1fr 1fr",
    section("JT Live",plot("fade","Bass to synth transition") +
        row(("direct","Attack level"),("fade","Fade ms"),("blend","Keep bass")),side=pair("Filter lock","filter_lock"),group="live"),
    section("Envelope CV",plot("env","CV level response")+
        row(("env_amp","To level"),("env_cut","To cut st"))))
live += grid("1fr 1fr",
    section("CV input",plot("cv","Trigger length")+
        row(("shift","Pitch st"),("length","Pulse ms")), "hb-amber",group="cv"),
    section("MIDI",plot("midi","Bend range")+
        row(("voices","Voices"),("bend","Bend st"),("velocity","Velocity")),group="midi"))

def channel(label, gain, pan):
    # Reuse the host's bound level controls when the mixer is visible.
    level = knob(gain,"Level") if gain=="bass_level" else f'<i hidden data-level="{gain}"></i>'
    meter = (f'<div class="hb-stagepan" data-pan="{pan}" title="Base position before modulation. '
             'Turn Pan left or right to move the source."><span>L</span><i></i><span>R</span></div>')
    return section(label,meter+'<div class="hb-row">'+level+knob(pan,"Pan")+'</div>',
                   "hb-channel", group=("live" if gain=="bass_level" else ""))

mix = grid("repeat(5,minmax(0,1fr))",
    channel("OSC 1","osc_1_volume","osc_1_pan"),channel("OSC 2","osc2","osc_2_pan"),
    channel("Sub","sub","sub_pan"),channel("Noise","noise_volume","noise_pan"),
    channel("JT Bass","bass_level","bass_pan"))
mix += grid("4fr 2.2fr 4fr",
    section("Delay",choices(("Sync","delay_sync"),("Division","delay_tempo"))+
        row(("delay_frequency","Time ms"),("delay_feedback","Feedback"),("delay_dry_wet","Mix"),("ping_pong","Ping pong")),
        "hb-amber",select("delay_on")),
    section("Reverb",plot("verb","Reverb envelope")+
        row(("reverb_feedback","Feedback"),("reverb_damping","Damping"))),
    section("Stereo",'<div class="hb-image" title="Stereo width after the shared effects. At zero both outputs carry the same signal.">'+
        '<span>L</span><i></i><span>R</span></div>'+
        row(("unison_width","Unison %"),("arp_pan","Arp pan"),("stereo_width","Width %"),("mono_bass","Mono Hz"))))

def timing(key):
    return choices(("Sync",key+"_sync"),("Division",key+"_tempo"))


def lfo(key,label):
    reset = "" if key=="poly_lfo" else pair("Reset",key+"_retrigger")
    return section(label, timing(key)+row((key+"_frequency","Rate Hz"),(key+"_amplitude","Depth"))+
                   plot(key,"Waveform"),"hb-lfo",select(key+"_waveform")+reset)


motion = grid("1fr 1fr 174px",
    *(lfo(*SOURCES[i-1]) for i in lfo_sources),
    section("Mod envelope",plot("mod","Mod ADSR")+
            row(("mod_attack","Attack ms"),("mod_decay","Decay ms"),
                ("mod_sustain","Sustain"),("mod_release","Release ms")),"hb-amber"))

sources = (("lfo1","LFO 1"),("lfo2","LFO 2"),("poly","Poly LFO"),("mod","Mod env"),("steps","Steps"))
matrix = '<div class="hb-matrix-grid"><div class="hb-matrix-titles"><b>Destination</b>' + \
         "".join("<b>"+label+"</b>" for _,label in sources) + '</div>'
for dest,title,unit in (("cut","Cutoff","semitones"),("res","Resonance","amount"),
                        ("pitch","Pitch","semitones"),("cross","Cross mod","amount")):
    matrix += '<div class="hb-lane"><div><b>'+title+'</b><small>'+unit+'</small></div>' + \
              "".join(knob("mx_"+dest+"_"+src,"") for src,_ in sources) + '</div>'
matrix += '</div>'

steps = '<div class="hb-step-grid"><div class="hb-step-clock">' + \
        '<div>'+choices(("Sync","step_sequencer_sync"),("Division","step_sequencer_tempo"),
                        ("Reset","step_sequencer_retrigger"))+'</div>'+ \
        row(("step_frequency","Rate Hz"),("num_steps","Length"),("step_smoothing","Smooth ms"))+ \
        plot("pattern","Sequence")+'</div>'
steps += ('<div class="hb-static">' + pair("Static / Follow", "sf_on") + pair("Mode", "sf_policy") +
          pair("Root", "sf_root") + pair("Scale", "sf_scale") +
          '<button type="button" class="hb-setup" title="Set Input to JT Live, pitch shift to +24, oscillator 1 pitch to +11 and the Steps pitch depth to +24.">Set JT pitch</button>' +
          '<div hidden>' + knob("sf_mask_lo","") + knob("sf_mask_hi","") + '</div></div>')
for start in range(0,32,8):
    steps += row(*[(f"step_seq_{i:02d}",
                    f'<button type="button" data-follow="{i}">{i+1:02d} <b></b></button>')
                   for i in range(start,start+8)])
steps += '</div>'

rhythm = grid("2fr 5fr",
    section("Clock",'<div class="hb-clock-readout"><b>120</b><span>BPM</span><em>LOCAL</em></div>'+
            plot("clock","Quarter notes")+row(("beats_per_minute","Manual BPM")),
            "hb-clock",select("clock_source")),
    section("Arpeggiator",choices(("Pattern","arp_pattern"),("Sync","arp_sync"),("Division","arp_tempo"))+
            row(("arp_frequency","Rate Hz"),("arp_gate","Gate"),("arp_octaves","Octaves")),
            "hb-amber",select("arp_on"),"arp"))
rhythm += grid("1fr 1fr 1fr",
    section("Stutter",plot("repeat","Stutter window")+row(("stutter_softness","Softness")),
            "",select("stutter_on"),"stutter"),
    section("Repeat",timing("stutter")+row(("stutter_frequency","Rate Hz")),group="repeat"),
    section("Resample",timing("stutter_resample")+row(("stutter_resample_frequency","Rate Hz")),
            group="sample"))

capture = """<div class="hb-capture">
  <div><b>Off</b><em></em></div><div class="hb-meter"><i></i></div>
  <div><small>BASS</small><small>OSC 1</small></div>
</div>"""
morph = grid("4fr 6fr",
    section("Bass capture",capture+'<div class="hb-row">'+
        choices(("Freeze","morph_freeze"),("JT Oct","morph_octave"))+
        knob("morph_delay","Delay ms")+'</div>',side=select("morph_mode")),
    section("Morph path",plot("morphPath","Morph position over time before envelope modulation")+
        row(("morph_start","Start %"),("morph_amount","Morph %"),("morph_time","Time ms"),
            ("morph_curve","Curve"),("morph_env","Env %")),"hb-amber",
        '<small class="hb-path-time"></small>',"path"))
morph += grid("6fr 4fr",
    section("Harmonic",plot("partials","Harmonic weights and protected bass harmonics")+
        row(("morph_split","Split"),("morph_partials","Partials"),
            ("morph_balance","Odd / Even"),("morph_tilt","Tilt dB/oct")),
        "hb-partials",'<small><i></i>Keep bass <i></i>Morph</small>',"harmonics"),
    section("Waveform",plot("wave1","Oscillator 1 target waveform")+
        '<div class="hb-row">'+knob("morph_phase","Phase °")+
        '<div class="hb-phase-note">Align the bass cycle<br>with Osc 1. Turn to<br>shift the phase.</div></div>',
        "hb-amber hb-phase",'<small class="hb-form"></small>',"waveform"))

# Separate assignable X and Y ports. The vowel diagram indicates the base
# position, independently of any per-voice motion added by the routes.
routes = '<div class="hb-part hb-cables"><div class="hb-cable hb-titles"><b>#</b><b>Source</b><b>Destination</b><b>Depth %</b></div>'
for slot in range(1,9):
    prefix=f"route_{slot}_"
    routes += (f'<div class="hb-cable" data-slot="{slot}"><b>{slot:02d}</b>'+
               select(prefix+"source")+select(prefix+"target")+knob(prefix+"depth","")+'</div>')
routes += '</div>'
routes += section("Formant", """
    <div class="hb-vowels" title="Base position before modulation. X moves left to right. Y moves from top to bottom.">
      <b>A</b><b>O</b><b>I</b><b>E</b><i></i>
    </div>""" + row(("formant_x","X"),("formant_y","Y")) +
    '<p>Drag the dot, assign X and Y to MIDI, or route a source to either axis.</p>',
    "hb-amber hb-vocal",select("formant_on"))

preferred = ["Synth Bass", "Rhythmic", "Lead Synth", "Pad", "Keys"]
order = [g for g in preferred if g in groups.values()] + sorted(set(groups.values()) - set(preferred))
order = [g for g in order if not g.startswith("Original / ")]
original_order = ["Original / "+g for g in ("Bass","Arp","Chip","Harsh","Keys","Lead","Pad","Percussion","SFX")]
assert set(original_order) <= set(groups.values())
cpu = json.loads((here / "preset-cpu.json").read_text())
assert cpu.keys() == groups.keys() and set(cpu.values()) == {"Light", "Medium", "Heavy"}
catalog = f"""<div class="hb-part hb-folders">
  <div class="hb-head"><span>Sound banks</span>
    <select class="hb-cpu" aria-label="Relative preset CPU load" title="Relative load in the ARM emulator. Actual load depends on playing and settings.">
      <option value="">All CPU</option><option value="Light">Light</option>
      <option value="Medium">Medium</option><option value="Heavy">Heavy</option>
    </select>
  </div>
  <button type="button" class="hb-branch" aria-expanded="true">Factory <small></small></button>
  <div class="hb-categories"></div>
  <button type="button" class="hb-original" aria-expanded="false" title="Open the 274 original Helm factory patches in nine folders.">Original <small></small></button>
  <div class="hb-categories hb-original-list" data-order="{escape(json.dumps(original_order))}" hidden></div>
  <button type="button" data-folder="My presets">My presets <small></small></button>
</div>
<div class="hb-part hb-results" data-order="{escape(json.dumps(order))}" data-groups="{escape(json.dumps(groups, separators=(',',':')))}">
  <div class="hb-head"><span></span><small></small><input type="search" class="hb-search" autocomplete="off" placeholder="Find sound" aria-label="Find sound" title="Search the open bank by preset name. Clear to return to the selected folder."><label class="hb-pc">PC channel {select("pc_channel")}</label></div>
  <div class="hb-items" data-ratings="{escape(json.dumps(cpu, separators=(',',':')))}"></div>
</div>"""

views = (("synth","Synth",synth),("voices","Voices",voices),("live","Live",live),("mix","Mix + FX",mix),("morph","Morph",morph),
         ("motion","Motion",motion),("matrix","Matrix",matrix),("routes","Routes",routes),("steps","Steps",steps),
         ("rhythm","Rhythm",rhythm),("presets","Presets",catalog))

jacks = [('audio','audio_in'),('midi','midi'),('cv','pitch'),('cv','env'),('cv','trig'),('cv','synth_fade')]
inputs = "".join(f'<div mod-role="input-{kind}-port" mod-port-symbol="{symbol}"></div>'
                 for kind,symbol in jacks)
pages = "".join(f'<div class="hb-page hb-{name}">{body}</div>'
                for name,_,body in views)
tabs = "".join(f'<button type="button" data-tab="{key}">{label}</button>'
               for key,label,_ in views)
# Let MOD handle preset loading and addressing, including user presets.
preset_options = ('{{#effect.presets}}<option mod-role="enumeration-option" mod-uri="{{uri}}" '
                  'value="{{uri}}">{{label}}</option>{{/effect.presets}}')
template = f"""<div class="hb-fast" data-view="synth">
  <div class="hb-stage"><div class="hb-shell">
    <div class="hb-top">
      <div mod-role="drag-handle" class="hb-brand" aria-label="Helm Bass"><img class="awk-wave" alt="" width="34" height="24" style="display:block;flex:none;pointer-events:none;margin-right:2px;" src="data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAxNDIgMTAwIiBmaWxsPSJub25lIiBzdHJva2U9InVybCgjd2F2ZSkiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCI+CiAgPGRlZnM+CiAgICA8bGluZWFyR3JhZGllbnQgaWQ9IndhdmUiIGdyYWRpZW50VW5pdHM9InVzZXJTcGFjZU9uVXNlIiB4MT0iMCIgeDI9IjE0MiI+CiAgICAgIDxzdG9wIHN0b3AtY29sb3I9IiM3N2ZmZGMiLz4KICAgICAgPHN0b3Agb2Zmc2V0PSIuMzEiIHN0b3AtY29sb3I9IiM1NGYzYzEiLz4KICAgICAgPHN0b3Agb2Zmc2V0PSIuNTUiIHN0b3AtY29sb3I9IiM2NWRmZmYiLz4KICAgICAgPHN0b3Agb2Zmc2V0PSIuNzIiIHN0b3AtY29sb3I9IiM4ZjliZmYiLz4KICAgICAgPHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjZTRiN2ZmIi8+CiAgICA8L2xpbmVhckdyYWRpZW50PgogIDwvZGVmcz4KICA8c3R5bGU+cGF0aHttaXgtYmxlbmQtbW9kZTpzY3JlZW59PC9zdHlsZT4KICA8ZyBzdHJva2Utd2lkdGg9IjUuOSI+CiAgICA8cGF0aCBkPSJNMyA1M0M0LjkgNTMuMSA2LjkgNTYuMSA4LjkgNTUuOCAxMC45IDU1LjYgMTMgNTMgMTUuMiA1My4xIDE3LjQgNTMuMSAxOS43IDU1LjggMjIuMiA1OSAyNC43IDYyLjIgMjcuNCA2NS40IDMwLjIgNjQuNiAzMyA2My44IDM2IDU4LjYgMzkuMiA1MS42IDQyLjQgNDQuNSA0NS43IDM1LjggNDkuMiAzMy4zIDUwLjkgMzIuMSA1Mi43IDMyLjUgNTQuNSAzNS41IDU2LjMgMzguNSA1OC4xIDQ0LjIgNTkuOSA1MSA2MS43IDU3LjkgNjMuNiA2NS43IDY1LjQgNjkuMSA2Ny4zIDcyLjQgNjkuMSA3MC41IDcxIDYxLjggNzIuOSA1MyA3NC43IDM3LjcgNzYuNiAyNSA3OC40IDEyLjQgODAuMyAzLjggODIuMSA1LjUgODMuOSA3LjIgODUuNyAxOC44IDg3LjUgMzMuMiA4OS4zIDQ3LjYgOTEuMSA2My43IDkyLjggNzQuNCA5NC41IDg1LjIgOTYuMiA5MC44IDk3LjkgOTIuMiA5OS42IDkzLjUgMTAxLjIgOTEuMiAxMDIuOCA4OCAxMDQuNCA4NC44IDEwNS45IDgwLjkgMTA3LjQgNzcuMyAxMDguOSA3My44IDExMC40IDcwLjUgMTExLjggNjcuNiAxMTQuNiA2MS45IDExNy4zIDU3LjUgMTE5LjggNTUgMTIyLjMgNTIuNSAxMjQuNiA1MiAxMjYuOCA1Mi4yIDEyOSA1Mi40IDEzMS4xIDUzLjEgMTMzLjEgNTMuMiAxMzUuMSA1My4yIDEzNy4xIDUzIDEzOSA1MyIvPgogIDwvZz4KICA8ZyBzdHJva2Utd2lkdGg9IjEuOCIgc3Ryb2tlLW9wYWNpdHk9IjAuNjciPgogICAgPHBhdGggZD0iTTMgNTNDNC45IDUzLjEgNi45IDU1LjYgOC45IDU2LjIgMTAuOSA1Ni44IDEzIDU2LjEgMTUuMiA1NS4yIDE3LjQgNTQuMiAxOS43IDUzIDIyLjIgNTIuMiAyNC43IDUxLjUgMjcuNCA1MS41IDMwLjIgNTAuNiAzMyA0OS44IDM2IDQ3LjUgMzkuMiA0NC43IDQyLjQgNDEuOSA0NS43IDM5LjYgNDkuMiA0NC40IDUwLjkgNDYuOCA1Mi43IDUxIDU0LjUgNTUuNiA1Ni4zIDYwLjMgNTguMSA2NS4zIDU5LjkgNjcuOCA2MS43IDcwLjIgNjMuNiA2OS44IDY1LjQgNjUuMiA2Ny4zIDYwLjcgNjkuMSA1Mi4xIDcxIDQzLjUgNzIuOSAzNC45IDc0LjcgMjYuOSA3Ni42IDI0LjUgNzguNCAyMi4xIDgwLjMgMjUuNSA4Mi4xIDMzLjUgODMuOSA0MS40IDg1LjcgNTMuNCA4Ny41IDYzLjcgODkuMyA3NCA5MS4xIDgyLjMgOTIuOCA4Ni4zIDk2LjMgOTQuNCA5OS42IDg1LjcgMTAyLjggNzguMSAxMDQuNCA3NC4zIDEwNS45IDcwLjcgMTA3LjQgNjggMTA4LjkgNjUuMiAxMTAuNCA2My4yIDExMS44IDYxLjQgMTE0LjYgNTcuOSAxMTcuMyA1NS4yIDExOS44IDUyLjggMTIyLjMgNTAuMyAxMjQuNiA0OC44IDEyNi44IDQ4LjggMTI5IDQ4LjggMTMxLjEgNTAuMiAxMzMuMSA1MS4yIDEzNS4xIDUyLjIgMTM3LjEgNTMgMTM5IDUzIi8+CiAgICA8cGF0aCBkPSJNMyA1M0M0LjkgNTMuMSA2LjkgNTMuNyA4LjkgNTQuMiAxMC45IDU0LjYgMTMgNTUuMiAxNS4yIDUzLjkgMTcuNCA1Mi42IDE5LjcgNDguOCAyMi4yIDQ0LjQgMjQuNyAzOS45IDI3LjQgMzUuNyAzMC4yIDM3LjUgMzEuNiAzOC4zIDMzLjEgNDAuNiAzNC42IDQ0LjMgMzYuMSA0Ny45IDM3LjYgNTIuOSAzOS4yIDU4LjMgNDIuNCA2OS4xIDQ1LjcgODEuMyA0OS4yIDgzLjEgNTAuOSA4NCA1Mi43IDgyLjMgNTQuNSA3Ny45IDU2LjMgNzMuNSA1OC4xIDY2LjMgNTkuOSA1OC4yIDYxLjcgNTAgNjMuNiA0MS4xIDY1LjQgMzQuMiA2Ny4zIDI3LjQgNjkuMSAyMi45IDcxIDIyLjUgNzIuOSAyMi4yIDc0LjcgMjYgNzYuNiAzMi44IDc4LjQgMzkuNiA4MC4zIDQ5LjIgODIuMSA1OC4yIDgzLjkgNjcuMiA4NS43IDc1LjQgODcuNSA4MC4zIDg5LjMgODUuMiA5MS4xIDg2LjkgOTIuOCA4NS40IDk2LjMgODIuNiA5OS42IDY4LjMgMTAyLjggNTguOSAxMDQuNCA1NC4zIDEwNS45IDUwLjggMTA3LjQgNDguOCAxMDguOSA0Ni44IDExMC40IDQ2LjQgMTExLjggNDYuNyAxMTQuNiA0Ny4zIDExNy4zIDUwLjIgMTE5LjggNTAuOCAxMjIuMyA1MS41IDEyNC42IDUwLjIgMTI2LjggNDkuNyAxMjkgNDkuMSAxMzEuMSA0OS45IDEzMy4xIDUxLjIgMTM0LjEgNTEuOCAxMzUuMSA1Mi40IDEzNi4xIDUyLjggMTM3LjEgNTMuMSAxMzggNTMgMTM5IDUzIi8+CiAgICA8cGF0aCBkPSJNMyA1M0M0LjkgNTMgNi45IDUxLjkgOC45IDUxLjQgMTAuOSA1MC45IDEzIDUxLjIgMTUuMiA1MC4zIDE2LjMgNDkuOCAxNy40IDQ4LjkgMTguNiA0Ny40IDE5LjggNDYgMjEgNDQuMSAyMi4yIDQyLjUgMjMuNSA0MC45IDI0LjggMzkuNyAyNi4xIDQwLjEgMjcuNCA0MC42IDI4LjggNDIuNyAzMC4yIDQ2LjggMzMgNTUgMzYgNzEuNSAzOS4yIDgwLjIgNDAuOCA4NC41IDQyLjQgODYuNyA0NC4xIDg1LjkgNDUuOCA4NS4xIDQ3LjUgODEuMiA0OS4yIDc1LjUgNTIuNyA2My45IDU2LjIgNDUuNCA1OS45IDM0LjggNjEuNyAyOS41IDYzLjYgMjYuMSA2NS40IDI1LjEgNjcuMyAyNC4xIDY5LjEgMjUuNSA3MSAyOC43IDc0LjcgMzUuMSA3OC40IDQ4LjUgODIuMSA1Ny42IDgzLjkgNjIuMiA4NS43IDY1LjYgODcuNSA2Ny4yIDg5LjMgNjguOCA5MS4xIDY4LjQgOTIuOCA2Ni41IDk2LjMgNjIuNyA5OS42IDUyLjUgMTAyLjggNDUuOSAxMDQuNCA0Mi42IDEwNS45IDQwLjIgMTA3LjQgMzkuMSAxMDguOSAzOCAxMTAuNCAzOC4zIDExMS44IDM5LjIgMTE0LjYgNDEuMSAxMTcuMyA0NS40IDExOS44IDQ4LjEgMTIyLjMgNTAuOCAxMjQuNiA1Mi42IDEyNi44IDU0IDEyOSA1NS40IDEzMS4xIDU1LjkgMTMzLjEgNTUuMyAxMzUuMSA1NC43IDEzNy4xIDUzLjEgMTM5IDUzIi8+CiAgICA8cGF0aCBkPSJNMyA1M0M0LjkgNTMgNi45IDUxLjggOC45IDUwLjggMTAuOSA0OS45IDEzIDQ5LjEgMTUuMiA0Ny42IDE2LjMgNDYuOCAxNy40IDQ1LjcgMTguNiA0NC45IDE5LjggNDQuMSAyMSA0My42IDIyLjIgNDUgMjMuNSA0Ni40IDI0LjggNDkuOCAyNi4xIDU1LjQgMjcuNCA2MC45IDI4LjggNjguNSAzMC4yIDc0LjggMzEuNiA4MS4xIDMzLjEgODUuOCAzNC42IDg1LjkgMzYuMSA4NiAzNy42IDgxLjQgMzkuMiA3NC4yIDQwLjggNjcgNDIuNCA1Ny42IDQ0LjEgNDkuOSA0NS44IDQyLjIgNDcuNSAzNi42IDQ5LjIgMzQuMiA1Mi43IDI5LjUgNTYuMiAzNy44IDU5LjkgNDMuNCA2MS43IDQ2LjIgNjMuNiA0OC40IDY1LjQgNDkuMiA2Ny4zIDUwIDY5LjEgNDkuNiA3MSA0OC41IDc0LjcgNDYuNCA3OC40IDQyLjMgODIuMSA0MS4xIDg1LjggMzkuOCA4OS4zIDQxLjIgOTIuOCA0Mi43IDk5LjcgNDUuOCAxMDYuMSA0Ny45IDExMS44IDQ2LjYgMTE0LjYgNDUuOSAxMTcuMyA0NC44IDExOS44IDQ4LjEgMTIyLjMgNTEuNSAxMjQuNiA1OS4yIDEyNi44IDYxLjUgMTI5IDYzLjggMTMxLjEgNjAgMTMzLjEgNTYuOCAxMzQuMSA1NS4yIDEzNS4xIDU0IDEzNi4xIDUzLjQgMTM3LjEgNTIuOCAxMzggNTMgMTM5IDUzIi8+CiAgPC9nPgogIDxnIHN0cm9rZS13aWR0aD0iNS45Ij4KICAgIDxwYXRoIGQ9Ik0zIDUzQzYuOSA1MyAxMC44IDU1LjcgMTUuMiA0OC4yIDE3LjQgNDQuNCAxOS43IDM3LjUgMjIuMiA0Ni4zIDIzLjUgNTAuNiAyNC44IDU5LjUgMjYuMSA2OS40IDI3LjQgNzkuMyAyOC44IDg5LjYgMzAuMiA5MyAzMS42IDk2LjUgMzMuMSA5Mi40IDM0LjYgODIuNCAzNi4xIDcyLjQgMzcuNiA1Ny4zIDM5LjIgNDUuNSA0MC44IDMzLjcgNDIuNCAyNS42IDQ0LjEgMjMuMyA0NS44IDIwLjkgNDcuNSAyMy44IDQ5LjIgMjguNSA1MC45IDMzLjEgNTIuNyAzOS4yIDU0LjUgNDQuMSA1Ni4zIDQ5IDU4LjEgNTIuOSA1OS45IDU1LjEgNjMuNiA1OS41IDY3LjMgNTcuMyA3MSA1Mi4xIDc0LjcgNDYuOSA3OC40IDM5LjEgODIuMSAzNS4xIDg1LjggMzEgODkuMyAzMS4zIDkyLjggMzYgOTYuMyA0MC44IDk5LjYgNTAgMTAyLjggNTYuMiAxMDQuNCA1OS4yIDEwNS45IDYxLjMgMTA3LjQgNjEuNiAxMDguOSA2MS45IDExMC40IDYwLjIgMTExLjggNTcuNyAxMTMuMiA1NS4zIDExNC42IDUyLjMgMTE1LjkgNTEuMyAxMTcuMiA1MC4zIDExOC41IDUxLjcgMTE5LjggNTQuNiAxMjEgNTcuNSAxMjIuMiA2MS41IDEyMy40IDYzLjUgMTI0LjYgNjUuNiAxMjUuNyA2NS41IDEyNi44IDYzLjYgMTI3LjkgNjEuNyAxMjkgNTguNSAxMzAgNTYgMTMxLjEgNTMuNiAxMzIuMSA1MiAxMzMuMSA1MS41IDEzNS4xIDUwLjQgMTM3LjEgNTIuOSAxMzkgNTMiLz4KICA8L2c+Cjwvc3ZnPgo=">Helm <b>Bass</b></div>
      <div class="hb-bank">
        <button type="button" data-step="-1" aria-label="Previous preset">‹</button>
        <select mod-role="presets" mod-widget="select" aria-label="Preset">
          <option value="" disabled selected>Choose preset</option>{preset_options}
        </select>
        <button type="button" data-step="1" aria-label="Next preset">›</button>
      </div>
      {pair("Input","mode")}
      <button type="button" class="hb-fullscreen" aria-pressed="false" aria-label="Full screen" title="Full screen">
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor"
             stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M3 7V3h4 M13 3h4v4 M17 13v4h-4 M7 17H3v-4"/>
          <path d="M7 3v4H3 M17 7h-4V3 M13 17v-4h4 M3 13h4v4"/>
        </svg>
      </button>
      <div mod-role="bypass" title="Bypass" class="hb-power"><i mod-role="bypass-light"></i></div>
    </div>
    <div class="hb-nav">{tabs}<div mod-role="drag-handle"></div>
      {pair("Distortion","distortion_on")}</div>
    {pages}
    {rack}
    <div class="hb-strip">
      <div class="hb-guide" mod-role="drag-handle"><strong>HELM SYNTH FOR BASS</strong><span></span></div>
      <div class="hb-clip">{pair("Type","distortion_type")}</div>
      {row(("distortion_drive","Drive dB"),("distortion_mix","Dist mix"),("space","Reverb"),("level","Output"))}
    </div>
  </div></div>
  <div class="mod-pedal-input">{inputs}</div>
  <div class="mod-pedal-output">
    <div mod-role="output-audio-port" mod-port-symbol="left"></div>
    <div mod-role="output-audio-port" mod-port-symbol="right"></div>
  </div>
</div>"""
assert used == set(ports), set(ports)-used
(gui / "icon.html").write_text(template)
for file in ("panel.css","panel.js"):
    shutil.copy(here / file, gui / file)
with (bundle / "manifest.ttl").open("a") as out:
    out.write(f'\n<{uri}> rdfs:seeAlso <modgui.ttl> .\n')
port_list = ",\n      ".join(
    f'[ lv2:index {i} ; lv2:symbol "{k}" ; lv2:name "{ports[k]["name"]}" ]'
    for i,k in enumerate(("cut","res","sweep","decay","attack","release","blend","level")))
(bundle / "modgui.ttl").write_text(f"""@prefix modgui: <http://moddevices.com/ns/modgui#> .
@prefix lv2: <http://lv2plug.in/ns/lv2core#> .
<{uri}> modgui:gui [
    modgui:brand "awkinnunen" ; modgui:label "Helm Bass" ;
    modgui:resourcesDirectory <modgui> ;
    modgui:iconTemplate <modgui/icon.html> ;
    modgui:stylesheet <modgui/panel.css> ;
    modgui:javascript <modgui/panel.js> ;
    modgui:screenshot <modgui/screenshot.png> ;
    modgui:thumbnail <modgui/thumbnail.png> ;
    modgui:monitoredOutputs [ lv2:symbol "clock_monitor" ], [ lv2:symbol "morph_monitor" ], [ lv2:symbol "pc_monitor" ] ;
    modgui:port {port_list}
] .
""")
