#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Install Helm Bass Synth Suite over a direct MOD Dwarf USB link."""
import argparse
import base64
import hashlib
import http.client
import json
import subprocess
import sys
import time
from pathlib import Path
from urllib.parse import quote
from zipfile import ZipFile, BadZipFile

HOST = "192.168.51.1"
PLUGINS = {
    "jt": ("JT Bass MIDI CV", "JTBAssMIDI-CV.tar.gz",
           "urn:jt-bassmidi-cv:mod-dwarf-fast", (6, 2), "@JT_SHA256@"),
    "helm": ("Helm Bass", "Helm-Synth-for-bass.tar.gz",
             "urn:helm-bass:mod-dwarf:live-fast", (10, 0), "@HELM_SHA256@"),
}


def read_packages(path, selected):
    result = {}
    with ZipFile(path) as archive:
        for key in selected:
            label, name, _, _, digest = PLUGINS[key]
            if archive.namelist().count(name) != 1:
                raise ValueError(f"Missing or duplicate package for {label}")
            data = archive.read(name)
            if hashlib.sha256(data).hexdigest() != digest:
                raise ValueError(f"SHA-256 mismatch for {label}")
            result[key] = data
            print(f"Verified {name}")
    return result


def request(path, package=None):
    con = http.client.HTTPConnection(HOST, timeout=120 if package else 15)
    try:
        if package is None:
            con.request("GET", path)
        else:
            name, contents = package
            sep = "----DwarfLV2USB"
            prefix = ('--' + sep + '\r\nContent-Disposition: form-data; name="package"; filename="' +
                      name + '"\r\nContent-Type: application/octet-stream\r\n\r\n')
            body = prefix.encode() + base64.b64encode(contents) + ('\r\n--'+sep+'--\r\n').encode()
            con.request("POST", path, body, {"Content-Type": "multipart/form-data; boundary=" + sep})
        response = con.getresponse()
        if response.status != 200:
            raise RuntimeError(f"{path} returned HTTP {response.status}")
        return json.loads(response.read())
    finally:
        con.close()


def usb():
    # Keep network setup under the player's control. Check before sending data.
    route = json.loads(subprocess.check_output(["ip", "-j", "-4", "route", "get", HOST], text=True))
    if not route or route[0].get("gateway") or route[0].get("type") == "local":
        raise RuntimeError("A direct USB route to the Dwarf is required")
    dev = route[0]["dev"]
    product = (Path("/sys/class/net") / dev / "device/../product").read_text().strip()
    if product not in ("Dwarf Ethernet", "MOD Dwarf"):
        raise RuntimeError("Route does not use a Dwarf Ethernet interface")


def inventory():
    entries = request("/effect/list")
    if not isinstance(entries, list) or not all(isinstance(p, dict) and p.get("uri") for p in entries):
        raise RuntimeError("Invalid plug-in inventory")
    return {p["uri"] for p in entries}


def details(uri):
    return request("/effect/get?uri=" + quote(uri, safe="") + "&check=" + str(time.time_ns()))


def revision(meta):
    if not isinstance(meta,dict) or "microVersion" not in meta:
        raise RuntimeError("Could not verify the installed version")
    version = int(meta.get("minorVersion",0)), int(meta["microVersion"])
    if min(version)<0:
        raise RuntimeError("Invalid version")
    return version


def verified(key, meta):
    _, _, uri, version, _ = PLUGINS[key]
    if revision(meta) != version:
        return False
    gui = meta.get("gui") or {}
    if not all(gui.get(k) for k in ("iconTemplate", "stylesheet", "javascript")):
        return False
    ports = meta.get("ports", {})
    direction = "output" if key=="jt" else "input"
    cv = {p.get("symbol") for p in ports.get("cv",{}).get(direction,[])}
    control = ports.get("control",{})
    inputs = control.get("input", [])
    names = {p.get("symbol") for p in inputs}
    outputs = {p.get("symbol") for p in control.get("output",[])}
    if key=="jt":
        return (len(inputs)==28 and {"pitch_cv","trigger_cv","envelope_cv","synth_fade"} <= cv
                and {"repluck","thru_fx","octave","crossfade","out_gain","synth_in","bass_out","tie","legato","legato_gap","legato_sync","legato_fade","host_bpm"} <= names
                and {"strikes","note","pitch_lock","env_meter","legato_clock"} <= outputs
                and "legato_clock" in (gui.get("monitoredOutputs") or []))
    if not (len(inputs)==234 and {"pitch","env","trig","synth_fade"} <= cv
            and {"sf_on","sf_mask_lo","sf_mask_hi","sf_policy","sf_root","sf_scale","mono_lfo_3_waveform","mono_lfo_3_frequency","wt_1_position","wt_2_position"} <= names
            and {"osc_1_pan","osc_2_pan","sub_pan","noise_pan","bass_pan","unison_width","arp_pan","stereo_width","ping_pong","bass_level","mono_bass"} <= names
            and {"formant_on","formant_x","formant_y","route_8_depth","pc_channel","filter_lock","host_bpm","clock_source","delay_sync","delay_tempo","morph_mode","morph_partials","morph_freeze"} <= names
            and {"pc_monitor","clock_monitor","morph_monitor"} <= outputs):
        return False
    info = request("/effect/get_non_cached?uri=" + quote(uri, safe=""))
    ids = {p["uri"] for p in info.get("presets",[])}
    return (all(f"{uri}:preset-{i}" in ids for i in range(48))
            and sum(key.startswith(uri+":original-") for key in ids)==274)


def install(data, dry_run=False):
    info = request("/system/info")
    if not isinstance(info,dict) or not any("dwarf" in str(info.get(k,"")).lower()
                                            for k in ("hwname","model","platform","bin_compat")):
        raise RuntimeError("The connected device did not identify itself as a MOD Dwarf")
    current = inventory()
    todo = []
    for key in data:
        label, name, uri, target, _ = PLUGINS[key]
        if uri in current:
            meta = details(uri)
            actual = revision(meta)
            if actual > target:
                print(f"Keeping newer {label} {actual[0]}.{actual[1]}")
                continue
            if verified(key,meta):
                print(f"Already installed and verified • {label} {target[0]}.{target[1]}")
                continue
        todo.append(key)
        print(f"Queued • {label} {target[0]}.{target[1]}")
    if dry_run:
        print("Dry run complete. No uploads.")
        return
    for key in todo:
        label, name, uri, target, _ = PLUGINS[key]
        print(f"Installing {label} {target[0]}.{target[1]}", flush=True)
        result = request("/sdk/install", (name, data[key]))
        if not isinstance(result,dict) or result.get("ok") is not True:
            raise RuntimeError(f"Upload rejected for {label}. Save your board and open an empty one.")
        if "installed" in result and uri not in (result["installed"] or []):
            raise RuntimeError(f"Unexpected plug-in ID returned for {label}")
        for attempt in range(6):
            if attempt:
                time.sleep(1)
            if uri in inventory() and verified(key,details(uri)):
                print(f"Confirmed • {label}")
                break
        else:
            raise RuntimeError(f"Could not verify {label} after upload. Check the device before retrying.")
    if todo:
        print("Reload the MOD editor with Ctrl+Shift+R, then add the installed plug-ins to your pedalboard.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--only", choices=tuple(PLUGINS), help="Install just this plug-in")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--check", action="store_true", help="Verify package hashes offline")
    mode.add_argument("--dry-run", action="store_true", help="Check device and show planned changes")
    args = parser.parse_args()
    selected = (args.only,) if args.only else tuple(PLUGINS)
    data = read_packages(Path(sys.argv[0]).resolve(),selected)
    if args.check:
        print("Offline verification passed. No device connection.")
        return
    if sys.platform.startswith("linux"):
        usb()
    install(data, args.dry_run)


if __name__ == "__main__":
    try:
        main()
    except (OSError, subprocess.CalledProcessError, ValueError, RuntimeError, BadZipFile, KeyError,
            TypeError, http.client.HTTPException) as exc:
        sys.exit(f"Stopped • {exc}\nCheck the USB link at http://192.168.51.1/ and retry.")
