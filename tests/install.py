# SPDX-License-Identifier: GPL-3.0-or-later
"""Test the shipped zipapp, with an in-memory MOD Dwarf and no network traffic."""
import base64
import email
import email.policy
import hashlib
import io
import json
from pathlib import Path
import runpy
import subprocess
import sys
import tarfile
import tempfile
from unittest.mock import patch
from urllib.parse import parse_qs,urlparse
from zipfile import ZipFile

archive = Path(sys.argv[1])
mod = runpy.run_path(str(archive))
plugins = mod["PLUGINS"]
uri_to_key = {spec[2]:key for key,spec in plugins.items()}
data = mod["read_packages"](archive,plugins)
for key, (label, name, uri, target, digest) in plugins.items():
    assert data[key] == (archive.parent/name).read_bytes()
    with tarfile.open(fileobj=io.BytesIO(data[key])) as tf:
        root={"jt":"JTBassMIDICVFast.lv2","helm":"HelmBassLiveFast.lv2"}[key]
        metadata=tf.extractfile(root+("/JTBassMIDI.ttl" if key=="jt" else "/helm.ttl")).read().decode()
        assert f'doap:name "{label}"' in metadata
        assert b"default.ttl" in tf.extractfile(root+"/manifest.ttl").read()
        assert b"#default>" in tf.extractfile(root+"/default.ttl").read()
        assert f'lv2:minorVersion {target[0]} ' in metadata
        assert f'lv2:microVersion {target[1]} ' in metadata
        assert f'aria-label="{label}"' in tf.extractfile(root+"/modgui/icon.html").read().decode()
        assert all(m.name.split("/")[0]==root and ".." not in m.name.split("/")
                   and (m.isfile() or m.isdir()) for m in tf)
        assert uri.encode() in tf.extractfile(root+"/manifest.ttl").read()
        lib,=[m for m in tf if m.name.endswith(".so")]
        header=tf.extractfile(lib).read(20)
        assert header[:6]==b"\x7fELF\x02\x01" and header[18:20]==b"\xb7\x00"
        for f in ["icon.html","panel.js","thumbnail.png","screenshot.png"]:
            assert tf.getmember(root+"/modgui/"+f).size>50
        if key=="jt":
            controls, monitors = metadata.split("modgui:monitoredOutputs")
            for name in ("legato", "legato_gap", "legato_sync", "legato_fade"):
                assert f'lv2:symbol "{name}"' in controls.split("modgui:port ")[1]
            assert 'lv2:symbol "legato_clock"' in monitors
        if key=="helm":
            assert sum(p.name.startswith(root+"/original-") and p.name.endswith(".ttl") for p in tf)==274
            assert tf.extractfile(root+"/presets.ttl").read().count(b"a pset:Preset")==48
        print("Verified ARM64 bundle",root)


def expect_error(fn):
    try:
        fn()
    except (ValueError,RuntimeError) as err:
        print("Correctly rejected",err)
        return
    raise AssertionError("Unexpected success")


with tempfile.TemporaryDirectory() as work:
    bad = Path(work)/"bad.zip"
    with ZipFile(bad,"w") as z:
        z.writestr(plugins["jt"][1],data["jt"]+b"x")
    expect_error(lambda:mod["read_packages"](bad,["jt"]))
    expect_error(lambda:mod["read_packages"](bad,["helm"]))

for key in [None,"jt","helm"]:
    args=["--only",key] if key else []
    subprocess.run([sys.executable,"-B",str(archive),"--check"]+args,check=True)
with patch("subprocess.check_output",return_value='[{"gateway":"test"}]'):
    expect_error(mod["usb"])
with patch("subprocess.check_output",return_value='[{"dev":"test"}]'):
    with patch.object(Path,"read_text",return_value="Other Ethernet"):
        expect_error(mod["usb"])
    with patch.object(Path,"read_text",return_value="MOD Dwarf"):
        mod["usb"]()
    with patch.object(Path,"read_text",return_value="Dwarf Ethernet"):
        mod["usb"]()


class Device:
    model="MOD Dwarf"
    versions={}
    posted=[]
    fail=None
    missing=False
    missing_clock=False

    def __init__(self,host,timeout):
        assert host=="192.168.51.1" and timeout in (15,120)

    def request(self,method,path,body=None,headers=None):
        def answer(result):
            self.payload=json.dumps(result).encode()
        if path=="/sdk/install":
            assert method=="POST"
            form=email.message_from_bytes(b"Content-Type: "+headers["Content-Type"].encode()+b"\r\n\r\n"+body,
                                          policy=email.policy.default)
            part,=form.iter_parts()
            assert part.get_param("name",header="content-disposition")=="package"
            key,=[k for k,s in plugins.items() if s[1]==part.get_filename()]
            assert base64.b64decode(part.get_payload())==data[key]
            if key==self.fail:
                return answer({"ok":False})
            self.posted.append(key)
            self.versions[key]=plugins[key][3]
            if key=="jt":
                Device.missing_clock=False
            return answer({"ok":True,"installed":[plugins[key][2]]})
        assert method=="GET"
        if path=="/system/info":
            return answer({"hwname":self.model})
        if path=="/effect/list":
            return answer([{"uri":plugins[k][2]} for k in self.versions])
        uri=parse_qs(urlparse(path).query)["uri"][0]
        key=uri_to_key[uri]
        if path.startswith("/effect/get_non_cached?"):
            return answer({"presets":[{"uri":uri+":preset-"+str(i)} for i in range(48)]+
                           [{"uri":uri+":original-"+str(i)} for i in range(273 if self.missing else 274)]})
        assert path.startswith("/effect/get?")
        jt=key=="jt"
        cv="pitch_cv envelope_cv trigger_cv synth_fade" if jt else "pitch env trig synth_fade"
        ins="repluck thru_fx octave crossfade out_gain synth_in bass_out tie legato legato_gap legato_sync legato_fade host_bpm" if jt else "formant_on formant_x formant_y route_8_depth pc_channel filter_lock host_bpm clock_source delay_sync delay_tempo morph_mode morph_partials morph_freeze osc_1_pan osc_2_pan sub_pan noise_pan bass_pan unison_width arp_pan stereo_width ping_pong bass_level mono_bass sf_on sf_mask_lo sf_mask_hi sf_policy sf_root sf_scale mono_lfo_3_waveform mono_lfo_3_frequency wt_1_position wt_2_position"
        outs="strikes note pitch_lock env_meter legato_clock" if jt else "pc_monitor clock_monitor morph_monitor"
        monitors=[s for s in outs.split() if s!="legato_clock" or not self.missing_clock]
        def ports(names):
            return [{"symbol":x} for x in names.split()]
        inputs=ports(ins)
        inputs += [{}]*((28 if jt else 234)-len(inputs))
        return answer(dict(minorVersion=self.versions[key][0],microVersion=self.versions[key][1],gui=dict(iconTemplate=True,javascript=True,stylesheet=True,monitoredOutputs=monitors),
                     ports={"control":{"input":inputs,"output":ports(outs)},"cv":{"output" if jt else "input":ports(cv)}}))

    status=200
    def getresponse(self): return self
    def read(self): return self.payload
    def close(self): pass


install=mod["install"]
with patch("http.client.HTTPConnection",Device), patch("time.sleep"):
    Device.model="MOD Duo"
    expect_error(lambda:install(data))
    Device.model="MOD Dwarf"
    install(data,True)
    assert not Device.posted
    Device.fail="helm"
    expect_error(lambda:install(data))
    assert Device.posted==["jt"]
    Device.fail=None
    install(data)
    install(data)
    assert Device.posted==["jt","helm"]
    Device.versions.update(jt=(6,4),helm=(0,18))
    install(data)
    assert Device.versions=={"jt":(6,4),"helm":(10,0)}
    Device.versions.update(jt=(2,0),helm=(10,2))
    install(data)
    assert Device.versions=={"jt":(6,2),"helm":(10,2)}
    Device.versions.clear()
    install({"helm":data["helm"]})
    assert Device.versions=={"helm":(10,0)}
    install({"jt":data["jt"]})
    assert Device.posted==["jt","helm","helm","jt","helm","jt"]
    Device.versions.update(jt=(4,0),helm=(10,0))
    before = list(Device.posted)
    install(data)
    install(data)
    assert Device.posted == before + ["jt"]
    assert Device.versions == {"jt": (6,2), "helm": (10,0)}
    Device.versions.update(jt=(6,2),helm=(7,2))
    before = list(Device.posted)
    install(data)
    assert Device.posted == before + ["helm"]
    assert Device.versions == {"jt": (6,2), "helm": (10,0)}
    Device.missing_clock=True
    before = list(Device.posted)
    install(data)
    install(data)
    assert Device.posted == before + ["jt"]
    print("PASS JT 6.2 with missing panel clock repaired once, Helm untouched")
    Device.missing=True
    expect_error(lambda:install(data))
print("PASS JT 4.0 to 6.2 with Helm 10.0 unchanged, version checks, dry run, separate installs, repeat, partial recovery, wrong device, corrupt payload, missing preset")
