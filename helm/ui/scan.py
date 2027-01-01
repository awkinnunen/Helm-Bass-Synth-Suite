# SPDX-License-Identifier: GPL-3.0-or-later
"""Validate the same metadata the Dwarf sends to the pedalboard and installer."""
import json
from pathlib import Path
from modtools import utils

uri = "urn:helm-bass:mod-dwarf:live-fast"
utils.init()
assert uri in utils.get_plugin_list()
plugin = utils.get_plugin_info(uri)
details = utils.get_non_cached_plugin_info(uri)
assert plugin["minorVersion"] == 10 and plugin["microVersion"] == 0
assert plugin["name"] == "Helm Bass"
for key in ("iconTemplate", "stylesheet", "javascript", "screenshot", "thumbnail"):
    assert Path(plugin["gui"][key]).is_file(), key
ports = plugin["ports"]
print("MOD scanner",plugin["name"],len(ports["control"]["input"]),"controls",
      len(details["presets"]),"presets")
for kind, direction, expected in (("audio","input",["audio_in"]),("audio","output",["left","right"]),
                                  ("cv","input",["pitch","env","trig","synth_fade"]),("midi","input",["midi"])):
    actual = [p["symbol"] for p in ports[kind][direction]]
    print(kind,direction,actual)
    assert actual == expected
bank = json.loads(Path("panel-data.json").read_text())
assert len(ports["control"]["input"]) == 234
assert [p["symbol"] for p in ports["control"]["output"]]==["clock_monitor","morph_monitor","pc_monitor"]
assert plugin["gui"]["monitoredOutputs"]==["clock_monitor","morph_monitor","pc_monitor"]
assert next(p for p in ports["control"]["input"] if p["symbol"]=="host_bpm")["designation"]=="http://lv2plug.in/ns/ext/time#beatsPerMinute"
bank["outputs"]=ports["control"]["output"]
assert {p["uri"]:p["label"] for p in details["presets"]} == {p["uri"]:p["label"] for p in bank["presets"]}
expected = {p["symbol"]:p["index"] for p in bank["ports"]}
assert {p["symbol"]:p["index"] for p in ports["control"]["input"]} == expected
bank["ports"] = ports["control"]["input"]
Path("panel-data.json").write_text(json.dumps(bank))
utils.cleanup()
print("PASS MOD scanner")
