# SPDX-License-Identifier: GPL-3.0-or-later
"""Add the study's two WT positions and extend the existing wave menus."""
import json,re
from pathlib import Path

def add_waves(html,data):
    def once(old,new):
        nonlocal html
        assert html.count(old)==1,(old[:90],html.count(old))
        html=html.replace(old,new)
    banks=['WT SineSaw','WT Bend','WT Reso','WT Vowel']
    data['credits']='Wavetables adapted from WaveEdit Online (CC0 1.0)\nhttps://github.com/smpldsnds/wavedit-online\nSINE2SAW, SAW_BEND, RESO_SQU, VOCAL_FO\nSee banks/README.md in the study sources for individual files and frame selections.\n\n'+data['credits']
    for n in (1,2):
        desc=data['ports'][f'helm.wave{n}']
        assert desc[3]==10 and len(desc[5])==11
        desc[3]=14
        desc[5].extend([[11+i,name] for i,name in enumerate(banks)])
        choices=''.join(f'<option value="{11+i}">{name}</option>' for i,name in enumerate(banks))
        end=html.index('</select>',html.index(f'mod-port-symbol="wave{n}"'))
        html=html[:end]+'<optgroup label="Wavetable">'+choices+'</optgroup>'+html[end:]
        key=f'wt_{n}_position'
        label=f'Osc {n} WT Position'
        data['ports']['helm.'+key]=[1007+n,label,0,1,.5,[],False,'',False,'']
        data['live']['helm.'+key]=.5
        for patch in data['presets']:
            patch[2]['helm.'+key]=.5
        dial=f'''<div class="hb-dial hfwtpos" data-wt="{n}">
      <span>WT Pos</span>
      <div class="hb-ring" data-min="0" data-max="1">
        <div class="hb-pot" mod-role="input-control-port" data-destination="{59+n}" mod-port-symbol="{key}" aria-label="{label}" mod-widget="film" mod-widget-rotation="280"></div>
      </div>
      <span class="hb-number" mod-role="input-control-value" mod-port-symbol="{key}"></span>
    </div>'''
        j=html.index(f'mod-port-symbol="osc_{n}_unison_detune"')
        end=html.index('</div></div></div>',j)+len('</div>')
        html=html[:end]+dial+html[end:]
    for i in range(1,9):
        desc=data['ports'][f'helm.route_{i}_target']
        assert desc[3]==59 and len(desc[5])==60
        desc[3]=61
        desc[5].extend([[60,'WT 1 position'],[61,'WT 2 position']])
    last='<option value="59">JT bass level</option>'
    assert html.count(last)==8
    html=html.replace(last,last+'<option value="60">WT 1 position</option><option value="61">WT 2 position</option>')
    once("const optional=k.startsWith('helm.mono_lfo_3_')","const optional=k.startsWith('helm.wt_')||k.startsWith('helm.mono_lfo_3_')")
    once('const destinations={cut:',"""for(const n of [1,2]){
 helmHints['wave'+n]+=' Choose a WT bank to enable WT Pos. A modulation route to this selector then scans the bank.';
 helmHints['wt_'+n+'_position']='Select a WT waveform for oscillator '+n+'. Sweep between eight wave shapes. Drag LFO 3 here for movement on each step.';
}
const destinations={cut:""")
    # Use the same aligned table for the dashed reference, even while stopped.
    preview=Path(__file__).with_name('wt-preview.json').read_text().strip()
    once('function wave(type,t){','const wtPreview='+preview+';\n function wave(type,t){')
    once('path(t=>level(.86*wave(type,t)),192,live,.5);',"""if(type>=11){
       const curves=type<15?wtPreview[type-11]:hfWT.preview(type);
       const p=7*unit(v['wt_'+(n+1)+'_position']??.5);
       const k=Math.min(6,Math.floor(p)),a=curves[k],b=curves[k+1];
       path((t,i)=>{const j=i&127;return level(.86*(a[j]+(p-k)*(b[j]-a[j]))/128)},128,live,.5);
     }else path(t=>level(.86*wave(type,t)),192,live,.5);""")
    once("tips[root.dataset.view] || guidance[mode];","""tips[root.dataset.view] || guidance[mode];
        if(root.dataset.view==="synth" && (values.wave1>=11||values.wave2>=11))
            hint.textContent="Turn WT Pos to scan the bank. Drag LFO 3 onto WT Pos or the wave selector to automate it.";""")
    once('<p><b>LFO 3</b>','''<p><b>Wavetable</b> · Try the second preset, WT · LFO 3. On Synth select a WT bank in OSC 1 or OSC 2, then sweep WT Pos from 0 to 1. SineSaw adds harmonics, Bend shifts the saw shape, Reso gives a hollow buzz and Vowel brings out vowel sounds. The dashed curve shows the base position. The live trace shows the result. A route to either the wave selector or WT Pos scans the active bank. In Harmonic Morph, the target uses the manual position at capture.</p>
  <p><b>My wavetables</b> · Open Synth → Wavetables in Study. Load a WAV or drop it in that window. Check Samples per cycle and move WT Pos to preview the shapes. Add only stores the table for later. Add to OSC 1 or 2 also selects it. Use the bin to delete a table from the local list. Saved presets and JSON exports keep copies of their active tables. The player’s Open file control loads a bass performance.</p>
  <p><b>Input + Morph</b> · Set Input to JT Live. Choose Waveform or Harmonic in Bass Capture or click the matching button below Morph Path. Click the active button again to turn Morph off.</p>
  <p><b>LFO 3</b>''')
    return html
