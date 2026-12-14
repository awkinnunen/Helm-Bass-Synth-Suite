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
for path in ("manifest.ttl", "helm.ttl", "presets.ttl"):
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
outputs = [ports.pop("clock_monitor")]
host_input = ports.pop("host_bpm")
groups = {}
presets = []
for obj in graph.subjects(lv2.appliesTo, URIRef(uri)):
    group = graph.value(graph.value(obj, ps.bank), RDFS.label)
    assert group
    groups[str(obj)] = str(group)
    presets.append(dict(uri=str(obj), label=str(graph.value(obj,RDFS.label)),
                        values={str(graph.value(p,lv2.symbol)):float(graph.value(p,ps.value))
                                for p in graph.objects(obj,lv2.port)}, path=""))
presets.sort(key=lambda p:p["label"])
Path("panel-data.json").write_text(json.dumps(dict(ports=list(ports.values())+[host_input],outputs=outputs,presets=presets)))
used = set()


def control(key):
    assert key not in used, key
    used.add(key)
    title = escape(ports[key]["name"])
    return f'mod-role="input-control-port" mod-port-symbol="{key}" aria-label="{title}" title="{title}"'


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


def plot(name, label):
    return f'<canvas class="hb-graph" data-plot="{name}" width="720" height="122" aria-label="{label}"></canvas>'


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


synth = grid("5fr 4fr",
    section("Oscillators", '<div class="hb-waves">'+osc("1")+osc("2")+'</div>' +
            row(("osc_1_volume","Level 1"),("osc2","Level 2"),("tune","Tune 2 ct"),("sub","Sub"),("cross","Cross mod"))),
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

live = grid("4fr 3fr 3fr",
    section("JT Live",plot("fade","Bass to synth transition") +
        row(("direct","Attack level"),("fade","Fade ms"),("blend","Keep bass")),side=pair("Filter lock","filter_lock"),group="live"),
    section("CV input",plot("cv","Trigger length")+
        row(("shift","Pitch st"),("length","Pulse ms")), "hb-amber",group="cv"),
    section("MIDI",plot("midi","Bend range")+
        row(("voices","Voices"),("bend","Bend st"),("velocity","Velocity")),group="midi"))
live += grid("3fr 4fr 3fr",
    section("Envelope CV",plot("env","CV level response")+
        row(("env_amp","To level"),("env_cut","To cut st"))),
    section("Delay",choices(("Sync","delay_sync"),("Division","delay_tempo"))+
        row(("delay_frequency","Time ms"),("delay_feedback","Feedback"),("delay_dry_wet","Mix")),
        "hb-amber",select("delay_on")),
    section("Reverb",plot("verb","Reverb envelope")+
        row(("reverb_feedback","Feedback"),("reverb_damping","Damping"))))

def timing(key):
    return choices(("Sync",key+"_sync"),("Division",key+"_tempo"))


def lfo(key,label):
    reset = "" if key=="poly_lfo" else pair("Reset",key+"_retrigger")
    return section(label, timing(key)+row((key+"_frequency","Rate Hz"),(key+"_amplitude","Depth"))+
                   plot(key,"Waveform"),"hb-lfo",select(key+"_waveform")+reset)


motion = grid("1fr 1fr",lfo("mono_lfo_1","LFO 1"),lfo("mono_lfo_2","LFO 2"))
motion += grid("1fr 1fr",lfo("poly_lfo","Poly LFO"),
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
for start in range(0,32,8):
    steps += row(*[(f"step_seq_{i:02d}",str(i+1).zfill(2)) for i in range(start,start+8)])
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

preferred = ["Synth Bass", "Rhythmic", "Lead Synth", "Pad", "Keys"]
order = [g for g in preferred if g in groups.values()] + sorted(set(groups.values()) - set(preferred))
catalog = f"""<div class="hb-part hb-folders">
  <div class="hb-head"><span>Sound banks</span></div>
  <button type="button" class="hb-branch" aria-expanded="true">Factory <small></small></button>
  <div class="hb-categories"></div>
  <button type="button" data-folder="My presets">My presets <small></small></button>
</div>
<div class="hb-part hb-results" data-order="{escape(json.dumps(order))}" data-groups="{escape(json.dumps(groups, separators=(',',':')))}">
  <div class="hb-head"><span></span><small></small></div>
  <div class="hb-items"></div>
</div>"""

views = (("synth","Synth",synth),("voices","Voices",voices),("live","Live + FX",live),
         ("motion","Motion",motion),("matrix","Matrix",matrix),("steps","Steps",steps),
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
  <div class="hb-shell">
    <div class="hb-top">
      <div mod-role="drag-handle" class="hb-brand" aria-label="Helm Synth for bass"><i></i>Helm <b>Synth</b> <small>for bass</small></div>
      <div class="hb-bank">
        <button type="button" data-step="-1" aria-label="Previous preset">‹</button>
        <select mod-role="presets" mod-widget="select" aria-label="Preset">
          <option value="" disabled selected>Choose preset</option>{preset_options}
        </select>
        <button type="button" data-step="1" aria-label="Next preset">›</button>
      </div>
      {pair("Input","mode")}
      <div mod-role="bypass" title="Bypass" class="hb-power"><i mod-role="bypass-light"></i></div>
    </div>
    <div class="hb-nav">{tabs}<div mod-role="drag-handle"></div>
      {pair("Distortion","distortion_on")}</div>
    {pages}
    <div class="hb-strip">
      <div class="hb-guide" mod-role="drag-handle"><strong>HELM SYNTH FOR BASS</strong><span></span></div>
      <div class="hb-clip">{pair("Type","distortion_type")}</div>
      {row(("distortion_drive","Drive dB"),("distortion_mix","Dist mix"),("space","Reverb"),("level","Output"))}
    </div>
  </div>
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
    modgui:resourcesDirectory <modgui> ;
    modgui:iconTemplate <modgui/icon.html> ;
    modgui:stylesheet <modgui/panel.css> ;
    modgui:javascript <modgui/panel.js> ;
    modgui:screenshot <modgui/screenshot.png> ;
    modgui:thumbnail <modgui/thumbnail.png> ;
    modgui:monitoredOutputs [ lv2:symbol "clock_monitor" ] ;
    modgui:port {port_list}
] .
""")
