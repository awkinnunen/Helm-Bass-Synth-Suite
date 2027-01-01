#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Render sampled bass into a real pair of LV2 instances. Run from repository root."""
from pathlib import Path
from array import array
import math, statistics, struct, subprocess, sys, re, wave

rate = 48000
block = 128
samples = Path(sys.argv[1]) if len(sys.argv)>1 else None
out = Path("build/demo")
out.mkdir(parents=True, exist_ok=True)
keys = {"b1":23,"e2":28,"a2":33,"g2":31,"g3":43,"g4":55}
styles = ("darkblack","babyblue")


def load_take(style, key, rep, seconds):
    name = f'{style}_{key}_{"mf" if style=="darkblack" else "f"}_rr{rep}.wav'
    b = (samples / name).read_bytes()
    assert b[:4]==b'RIFF' and b[72:76]==b'data' and b[34]==24 and b[22]==1
    assert struct.unpack_from('<I', b,24)[0]==44100
    src = [int.from_bytes(b[i:i+3],"little",signed=True)/8388608 for i in range(80,164997,3)]
    result = []
    for i in range(int(seconds*rate)):
        t = i*44100/rate
        j = int(t)
        result.append(src[j]+(t-j)*(src[j+1]-src[j]))
    return result


def fade_tail(take, frames=960):
    for i in range(frames):
        take[-1-i] *= .5-.5*math.cos(math.pi*i/frames)
    return take


def wav(file, left, right):
    peak=max(max(map(abs,left)),max(map(abs,right)))
    assert peak>0.001
    gain=0.71/peak
    with wave.open(str(out / file), "wb") as w:
        w.setparams((2,2,rate,0,"NONE",""))
        w.writeframes(array("h",(round(x*gain*32767) for pair in zip(left,right) for x in pair)).tobytes())


def values(patch, morph=0, crossfade=True):
    jt=[0,0,0,1,1,1,0,-48,.7,2,0,-1,0,0,0,0,0,2.5,5,0,1,2,55,0,0,60,0,0,0,1,10,120,0,0,0,200,0,150,120,0]
    meta=Path("helm/dwarf/metadata")
    ports=re.findall(r'lv2:index (\d+) ; lv2:symbol "([^"]+)"',(meta/"helm.ttl").read_text())
    rows=(meta/"presets.ttl").read_text().split(" a pset:Preset ;")[1:]
    row,=[r for r in rows if f'rdfs:label "{patch}"' in r]
    settings=dict(re.findall(r'lv2:symbol "([^"]+)" ; pset:value ([-+\d.eE]+)',row))
    assert len(settings)==231 and float(settings["mode"])==3 and len(ports)==246
    jt[29]=int(crossfade)
    if not crossfade:
        settings.update(fade=0,blend=0)
    settings.update(clock_source=1, host_bpm=120, morph_mode=morph)
    data=jt+[settings.get(k,0) for i,k in sorted(ports,key=lambda t:int(t[0])) if int(i)]
    (out/"params.txt").write_text(" ".join(map(str,data)))


def play(patch, source, runs, morph=0, crossfade=True):
    values(patch, morph, crossfade)
    times = []
    x=array('f',source+[0.]*(-len(source)%block)).tobytes()
    for _ in range(runs):
        proc=subprocess.run(["build/pair","build/JTBassMIDICVFast.lv2/JTBassMIDI.so",
                             "build/HelmBassLiveFast.lv2/helm_bass.so",out/"params.txt"],
                             input=x,capture_output=True)
        if proc.returncode:
            raise RuntimeError(proc.stderr.decode())
        times.append(list(map(float,proc.stderr.split())))
    jt,helm=[statistics.median(c) for c in zip(*times)]
    name=patch if crossfade else f"{patch} {('Off','Waveform','Harmonic')[morph]}"
    print(f"{name}    JT {jt:.2f}%    Helm {helm:.2f}%    median pair {statistics.median(sum(t) for t in times):.2f}%")
    trace=array("f",proc.stdout)
    assert len(trace)==len(x)//4*7
    return [trace[i::7] for i in range(7)]


if len(sys.argv)==2 and sys.argv[1]=="--smoke":
    with wave.open("docs/audio/01-input.wav", "rb") as w:
        assert w.getframerate()==rate and w.getnchannels()==2 and w.getsampwidth()==2
        riff=[x/32768 for x in array("h",w.readframes(w.getnframes()))[::2]]
    for patch in ("MT Filtered Bass 1","CM Kleer Arp","SF Brass Soft Stutter"):
        play(patch, riff, 1)
    print("PASS five-cable test using the included bass riff")
    off,waveform,harmonic=[play("MT Filtered Bass 1",riff,1,kind,False) for kind in (0,1,2)]
    assert off[2:]==waveform[2:]==harmonic[2:]
    for a,b in [(off,waveform),(off,harmonic),(waveform,harmonic)]:
        assert max(abs(x-y) for x,y in zip(a[0],b[0]))>.001
    print("PASS both Morph methods with JT Crossfade off and identical tracker outputs")
    sys.exit(0)

if len(sys.argv)!=2:
    sys.exit("Run tools/demos.py --smoke or tools/demos.py /path/to/recordings")

test=[]
cases=[]
for k in keys:
    for style in styles:
        for rep in [1,2]:
            cases.append((len(test),k,style,rep))
            test += fade_tail(load_take(style,k,rep,.70))+[0.]*int(rate*.55)
trace=play("MT Filtered Bass 1",test,3)
latencies=[]
for k,key in keys.items():
    measurements=[]
    for start,note,style,rep in cases:
        if k!=note: continue
        def first(x,threshold):
            return next(i for i in range(start,start+rate//3) if abs(x[i])>threshold)
        trigger=first(trace[4],1)
        pitch=first(trace[2],.1)
        full=first(trace[5],9.99)
        assert pitch>=trigger and 455<=full-pitch<=485
        for t in (0,2400,4800):
            err=abs(trace[2][pitch+t]*12-key)
            if err>=.7:
                print(f"At {t/48:.0f} ms from lock, {style} {note} take {rep} deviates {err:.2f} semitones")
            if t==0 or t==4800:
                assert err<.7,(style,note,rep,t,err)
        latencies.append((pitch-trigger)/48)
        measurements.append((pitch-trigger)/48)
    print(f"MIDI {key}    trigger-to-pitch ms    "+' '.join(f"{d:.2f}" for d in measurements))
print("Trigger to pitch ms, min / median / max",*(round(x,2) for x in (min(latencies),statistics.median(latencies),max(latencies))))
riff=[]
for i,(k,length) in enumerate([("e2",.5),("e2",.25),("g2",.25),("a2",.75),("g2",.25),
                               ("b1",.5),("e2",.25),("g2",.25),("a2",1.)]):
    take=fade_tail(load_take("darkblack",k,1+i%2,length-.04))
    riff+=take+[0.]*(int(rate*length)-len(take))
riff += [0.]*rate
wav("01-input.wav",riff,riff)
for patch,file in [("MT Filtered Bass 1","02-filtered.wav"),("CM Kleer Arp","03-arp.wav"),("SF Brass Soft Stutter","04-stutter.wav")]:
    left,right,*_=play(patch,riff,7)
    wav(file,fade_tail(left,4800),fade_tail(right,4800))
print("PASS 24 sample checks, five connections, three processed demos")
