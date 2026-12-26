# SPDX-License-Identifier: GPL-3.0-or-later
"""Compare shipped AArch64 pairs on the same core. Run after tools/native.sh."""
from pathlib import Path
import hashlib, os, statistics, subprocess, sys, tarfile
before=Path(sys.argv[1])
now=Path('build')
reference=now/'reference'
reference.mkdir(exist_ok=True)
for path,digest in [
    ('JTBAssMIDI-CV.tar.gz','9272bf3e9752cd447fa084d30012aa6ef44d47d134afe50898c3e5ddc74ee10f'),
    ('Helm-Synth-for-bass.tar.gz','4ebbed65caf61e4f06a7d787c8d00b1787dd4f2322170341116cd2498083f4f8')]:
    p=before/path
    assert hashlib.sha256(p.read_bytes()).hexdigest()==digest
    with tarfile.open(p) as t:t.extractall(reference,filter='data')
assert os.uname().machine=='aarch64'
subprocess.run(['python3','-B','tools/board.py','build','build'],check=True)
subprocess.run(['python3','-B','tests/board_inputs.py'],check=True)
subprocess.run(['g++','-std=c++14','-O2','-DCPU_PROFILE','-Ihelm/dwarf','tests/pair.cpp','-o','build/profile','-ldl'],check=True)
os.sched_setaffinity(0,{min(os.sched_getaffinity(0))})
print('ARM64 core',os.sched_getaffinity(0),'48 kHz, 128 frames, thread CPU % of real time')
riff=(now/'board-test/riff.f32').read_bytes()
flags=dict(os.environ)
flags.pop('HELM_METER',None)
def run(mode,index):
    root=reference if mode=='1.1.0' else now
    args=['build/profile',root/'JTBassMIDICVFast.lv2/JTBassMIDI.so',root/'HelmBassLiveFast.lv2/helm_bass.so',
          now/'board-test'/f'{index}.txt']
    result=subprocess.run(args,input=riff,capture_output=True,env={**flags,'HELM_METER':'1'} if mode=='live' else flags)
    if result.returncode:raise RuntimeError(result.stderr)
    jt,helm,p99,maximum,frames=map(float,result.stderr.split())
    assert (frames>0)==(mode=='live')
    return result.stdout,(jt+helm,p99,maximum,jt,helm,frames)
failed=[]
for index in range(3):
    modes=['1.1.0','disconnected','live']
    results={name:[] for name in modes}
    baseline=None
    for trial in range(10):
        for mode in modes[::1 if trial%2==0 else -1]:
            output,stats=run(mode,index)
            if baseline is None:baseline=output
            assert output==baseline,(index,mode,'audio or CV changed')
            if trial:results[mode].append(stats)
    for name in modes:
        avg,p99,peak,jt,helm,frames=map(statistics.median,zip(*results[name]))
        if name=='1.1.0':a0,b0=avg,p99
        print(f'ARM64 preset={index} {name:12} avg={avg:.4f} p99={p99:.4f} max={peak:.4f} JT={jt:.4f} Helm={helm:.4f} packets={frames:.0f} delta={avg-a0:+.4f} p99delta={p99-b0:+.4f}',flush=True)
        if avg-a0>max(.35,.08*a0) or p99-b0>max(.75,.15*b0):failed.append((index,name))
assert not failed,('ARM64 CPU regression',failed)
print('PASS ARM64 reference matches all seven channels and CPU thresholds')
