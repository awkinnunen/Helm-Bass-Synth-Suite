# SPDX-License-Identifier: GPL-3.0-or-later
"""Add the third mono modulator to the browser panel without changing LV2 indices."""
import re
from copy import deepcopy

def add_lfo3(html,data):
    # Web-only controls live past the LV2 port table, after the step mode word.
    fields=('waveform','amplitude','sync','tempo','frequency','retrigger')
    factory=(11,1,4,8,2,1)
    for i,field in enumerate(fields):
        name='helm.mono_lfo_3_'+field
        row=deepcopy(data['ports']['helm.mono_lfo_1_'+field])
        row[0],row[1],row[4]=1002+i,row[1].replace('LFO 1','LFO 3'),factory[i]
        if field=='sync':
            row[3]=4
            row[5].append([4,'Steps'])
        data['ports'][name]=row
        data['live'][name]=factory[i]
        for patch in data['presets']:
            patch[2][name]=factory[i]
    for i in range(1,9):
        desc=data['ports'][f'helm.route_{i}_source']
        assert desc[3]==11 and len(desc[5])==12
        desc[3]=12
        desc[5].append([12,'LFO 3'])
    after='<option value="11">Envelope CV</option>'
    assert html.count(after)==8
    html=html.replace(after,after+'<option value="12">LFO 3</option>')

    # Match the existing knobs, keyboard editing and host readout. Source IDs
    # already in use keep their original meaning, including 3 for Poly LFO.
    def duplicate(htmlpart):
        out=htmlpart.replace('mono_lfo_1','mono_lfo_3').replace('LFO 1','LFO 3')
        out=out.replace('data-source="1"','data-source="12"')
        return re.sub(r' data-destination="\d+"','',out)
    first='<div class="hb-part hb-lfo"'
    a=html.index(first,html.index('class="hb-page hb-motion"'))
    b=html.index(first,a+1)
    end=html.index('</canvas></div>',b)+len('</canvas></div>')
    lfo=duplicate(html[a:b]).replace('hb-part hb-lfo','hb-part hb-lfo hf-lfo3',1)
    lfo=lfo.replace('value="3">Triplet</option>','value="3">Triplet</option><option value="4">Steps</option>')
    html=html[:end]+lfo+html[end:]
    a=html.index('<button',html.index('class="hb-sources"'))
    b=html.index('</button>',a)+len('</button>')
    c=html.index('<button type="button" data-source="3"',b)
    html=html[:c]+duplicate(html[a:b])+html[c:]

    def once(old,new):
        nonlocal html
        assert html.count(old)==1,(old,html.count(old))
        html=html.replace(old,new)
    once("const optional=k==='helm.pc_channel'", "const optional=k.startsWith('helm.mono_lfo_3_')||k==='helm.pc_channel'")
    once("const label=sync ? choices", "const label=sync===4?'Steps':sync ? choices")
    once("mono_lfo_2:'LFO 2 cycles',poly_lfo:", "mono_lfo_2:'LFO 2 cycles',mono_lfo_3:'LFO 3 cycles',poly_lfo:")
    once("mono_lfo_2:'LFO 2',poly_lfo:'Poly LFO'", "mono_lfo_2:'LFO 2',mono_lfo_3:'LFO 3',poly_lfo:'Poly LFO'")
    once("mono_lfo_2:helmHints.mono_lfo_2_waveform,poly_lfo:", "mono_lfo_2:helmHints.mono_lfo_2_waveform,mono_lfo_3:helmHints.mono_lfo_3_waveform,poly_lfo:")
    once("const destinations={cut:", """helmHints.mono_lfo_3_waveform='Drag LFO 3 to a control or select it in Matrix + Routes. S&H holds one random value per cycle. Glide connects successive values smoothly.';
helmHints.mono_lfo_3_sync+=' Steps shares the sequencer clock, phase and reset, including tempo changes.';
helmHints.mono_lfo_3_retrigger='Note restarts the cycle on note onset. Free keeps running. The offline player starts a new transport with each play. Steps uses the sequencer reset.';
const destinations={cut:""")
    once("if(k.startsWith('step_seq_')&&", """if((k==='mono_lfo_3_retrigger'||k==='mono_lfo_3_tempo'||k==='mono_lfo_3_frequency')&&v('mono_lfo_3_sync')===4)return 'The step sequencer supplies timing and reset. Edit these on Steps + Arp.';
 if(k.startsWith('step_seq_')&&""")
    html=html.replace("'mono_lfo_1','mono_lfo_2','poly_lfo'", "'mono_lfo_1','mono_lfo_2','mono_lfo_3','poly_lfo'")
    once("dim('select[mod-port-symbol=\"'+k+'_tempo\"]',!v[k+\"_sync\"]);", """const stepsClock=k==="mono_lfo_3"&&v.mono_lfo_3_sync===4;
            dim('select[mod-port-symbol="'+k+'_tempo"]',!v[k+"_sync"]||stepsClock);
            if(k==="mono_lfo_3"){
                for(const suffix of ["retrigger","tempo"]){
                    const c=root.querySelector('select[mod-port-symbol="mono_lfo_3_'+suffix+'"]');
                    c.disabled=stepsClock;
                    if(suffix==="retrigger")c.classList.toggle("hb-dim",stepsClock);
                }
            }""")
    html=html.replace('Create movement with two shared LFOs','Create movement with three shared LFOs')
    once('<p>To modulate a control,','''<p><b>LFO 3</b> starts on S&amp;H with Sync set to Steps. Drag LFO 3 to Cutoff on Synth to hear one random value per step. On Motion, choose Glide for a smooth change or select another wave. For an independent rhythm choose Beat, Dotted, Triplet or Hz. Depth scales every LFO 3 connection. Adjust individual amounts on Matrix + Routes. In the 8.0 layout the study settings stay active.</p>
  <p>To modulate a control,''')
    once("if(canvas.closest('.hb-sources')){","if(canvas.closest('.hb-sources,.hf-lfo3')){")
    return html
