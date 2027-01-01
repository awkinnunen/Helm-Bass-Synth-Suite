# SPDX-License-Identifier: GPL-3.0-or-later
"""Check the pitch intended by a step even if its second harmonic is stronger."""
from pathlib import Path
import numpy as np
from scipy.io.wavfile import read
for mode in ('steps', 'allS', 'allF', 'scale', 'wt'):
    sr, samples = read(Path('check-' + mode + '.wav'))
    assert sr == 48000 and samples.shape == (192000, 2)
    a = samples / 2147483648
    peak = float(np.abs(a).max())
    assert .001 < peak < 1 and not np.allclose(a[:,0],a[:,1])
    mono = a.mean(1)
    results = []
    for i in range(16):
        # Exclude attacks, measure harmonic energy and find the local spectral peak.
        t = mono[12000*i+3450:12000*i+11040]
        z = np.abs(np.fft.rfft(t*np.hanning(len(t)), 65536))
        f = np.fft.rfftfreq(65536, 1/sr)
        idx = np.nonzero((f>=190)&(f<=333))[0]
        j = idx[np.argmax(z[idx])]
        assert z[j] > 0.24 * z.max()
        note = 69+12*np.log2(f[j]/440)
        expected = 60 if mode=='allS' or (mode in ('steps','wt') and i%2==0) else (57 if i<8 else 59)
        if mode=='scale' and i%2==0: expected=63
        assert abs(note-expected)<.3, (mode,i,note,expected)
        results.append(round(float(note)))
    print('PASS',mode,results,'peak',round(peak,4))
