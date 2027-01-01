// SPDX-License-Identifier: GPL-3.0-or-later
// Pitch choices for the Static/Follow sound. Leave the tracker and live CV intact.
const hfScale=(()=>{
  const scales=[
    ['chromatic','Chromatic',[0,1,2,3,4,5,6,7,8,9,10,11]],
    ['major','Major · Ionian',[0,2,4,5,7,9,11]],
    ['minor','Minor · Aeolian',[0,2,3,5,7,8,10]],
    ['dorian','Dorian',[0,2,3,5,7,9,10]],
    ['phrygian','Phrygian',[0,1,3,5,7,8,10]],
    ['lydian','Lydian',[0,2,4,6,7,9,11]],
    ['mixolydian','Mixolydian',[0,2,4,5,7,9,10]],
    ['locrian','Locrian',[0,1,3,5,6,8,10]],
    ['harmonic_minor','Harmonic minor',[0,2,3,5,7,8,11]],
    ['melodic_minor','Melodic minor ↑',[0,2,3,5,7,9,11]],
    ['major_pent','Major pentatonic',[0,2,4,7,9],[0,1,2,4,5]],
    ['minor_pent','Minor pentatonic',[0,3,5,7,10],[0,2,3,4,6]],
    ['blues','Minor blues',[0,3,5,6,7,10],[0,2,3,4,4,6]]
  ];
  const roots=['C','C♯/D♭','D','D♯/E♭','E','F','F♯/G♭','G','G♯/A♭','A','A♯/B♭','B'];
  const letters='CDEFGAB', naturals=[0,2,4,5,7,9,11];
  const sharp=['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'];
  const flat =['C','D♭','D','E♭','E','F','G♭','G','A♭','A','B♭','B'];
  const keys=Array.from({length:32},(_,i)=>'helm.step_seq_'+String(i).padStart(2,'0'));
  const route=['helm.mode','helm.shift','helm.osc_1_transpose','helm.mx_pitch_steps'];
  const compatible=()=>params[route[0]]===3&&params[route[1]]===24&&params[route[2]]===11&&params[route[3]]===24;
  const enabled=()=>hfMode&&compatible();
  const isStep=k=>k.startsWith('helm.step_seq_');
  const toMidi=v=>Math.round(66+24*v);
  const toValue=n=>(n-66)/24;
  const parse=state=>({
    root:Number.isInteger(state?.root)&&state.root>=0&&state.root<12?state.root:0,
    mode:scales.some(s=>s[0]===state?.mode)?state.mode:'chromatic',
    original:Array.isArray(state?.original)&&state.original.length===32&&state.original.every(n=>Number.isFinite(n)&&Math.abs(n)<=1)?state.original.slice():null
  });
  // Spell each scale degree with its own letter, choosing the simpler key signature.
  function spell(root,intervals,degrees){
    if(intervals.length===12)return [3,5,8,10].includes(root)?flat:sharp;
    const naturalRoots=naturals.map((n,i)=>[i,(root-n+18)%12-6]).filter(([,alter])=>Math.abs(alter)<=1);
    let best,score=Infinity;
    for(const [first] of naturalRoots){
      const names=sharp.slice();
      let cost=0;
      intervals.forEach((v,i)=>{
        const pitch=(root+v)%12,letter=(first+(degrees?degrees[i]:i))%7;
        const delta=(pitch-naturals[letter]+18)%12-6;
        cost+=delta*delta;
        names[pitch]=letters[letter]+(delta<0?'♭':'♯').repeat(Math.abs(delta));
      });
      if(cost<score){score=cost;best=names;}
    }
    return best;
  }
  function table(key,mode){
    const [,label,intervals,degrees]=scales.find(s=>s[0]===mode);
    const names=spell(key,intervals,degrees);
    const classes=intervals.map(i=>(key+i)%12);
    const notes=Array.from({length:49},(_,i)=>42+i).filter(n=>classes.includes(n%12));
    function name(n){
      const s=names[n%12];
      // Use the octave of the written note even at a C-flat or B-sharp boundary.
      const offset=s.includes('♯')?s.length-1:1-s.length;
      return s+(Math.floor((n-offset)/12)-1);
    }
    return {root:key,mode,label,notes,name,strip:classes.map(i=>names[i])};
  }
  let active=table(0,'chromatic'),original=[],saved=null;
  function nearest(n){
    // If distances tie, take the lower note. At either dial limit stay in the scale.
    return active.notes.reduce((a,b)=>Math.abs(n-b)<Math.abs(n-a)?b:a);
  }
  function snap(value){
    return enabled()&&active.mode!=='chromatic'?toValue(nearest(66+24*value)):value;
  }
  function adjust(key,v){
    if(!hfMode||!isStep(key)||!Number.isFinite(v))return v;
    return enabled()&&active.mode!=='chromatic'?snap(v):Math.round(v*24)/24;
  }
  function arrow(key,dir){
    const n=toMidi(params[key]),notes=active.notes;
    if(dir>0)return notes.find(m=>m>n)??notes[notes.length-1];
    for(let i=notes.length-1;i>=0;i--)if(notes[i]<n)return notes[i];
    return notes[0];
  }
  // params and the audio worker always receive the same audible values.
  // Keep the unfiltered values separately so that trying a mode is reversible.
  function apply(paint=true){
    const changed={};
    keys.forEach((k,i)=>{
      const v=snap(original[i]);
      if(params[k]!==v){params[k]=v;changed[k]=v;if(paint)paintControl(k);}
    });
    return changed;
  }
  function set(key,mode){
    active=table(key,mode);
    sendChanges(apply());markChanges();
  }
  function snapshot(){return {root:active.root,mode:active.mode,original:original.slice()};}
  function restore(state,revert){
    const s=revert?saved:parse(state);
    active=table(s.root,s.mode);
    original=s.original?s.original.slice():keys.map(k=>params[k]);
    apply(false);
    if(!revert)saved=snapshot();
  }
  const dirty=()=>!!saved&&(saved.mode!==active.mode||saved.root!==active.root||original.some((v,i)=>v!==saved.original[i]));
  function edit(key,v){
    if(isStep(key))original[Number(key.slice(-2))]=v;
    return route.includes(key)?apply():{};
  }
  return {scales,roots,compatible,enabled,isStep,toMidi,toValue,adjust,arrow,parse,set,snapshot,restore,dirty,edit,apply,
    get active(){return active;}};
})();
