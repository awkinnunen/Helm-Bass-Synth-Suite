// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Explain the sound and the next adjustment, keeping the labels on the pedals.
const jtHints={
 enabled:'Turns on pitch tracking, pluck detection and JT effects. With JT off, Helm receives no new notes. Bypass both pedals to hear the original bass.',
 sensitivity:'Lower the threshold if soft plucks go missing. Raise it if finger noise or string buzz sets off the synth.',
 repluck:'Raise this if repeated notes run together. Lower it if one pluck triggers twice. Zero disables the extra detector.',
 slew:'Smooths pitch changes after JT locks on. Short times follow fast runs closely. Longer times steady a wavering pitch.',
 env_gain:'Scales the envelope sent to Helm. If Env stays at 10 V, turn this down so Helm can tell soft plucks from hard ones.',
 thru:'Sets the bass level sent to Helm and Morph. At zero JT still tracks pitch, but Morph has no audio to capture.',
 thru_fx:'Clean passes the bass through. Fuzz adds grit and Fuzz + Env responds to playing strength. JT always tracks the clean input.',
 fuzz_mix:'Blends fuzz into the clean bass. A little brings out the attack. Morph captures this blend too.',
 out_gain:'Sets the bass level after Thru and its effects. Turn it down if the pluck masks the synth. Tracking sensitivity stays the same.',
 legato:'Let Helm follow pitch changes without restarting envelopes or the arpeggiator. The first pluck starts the phrase. Legato takes priority over Tie and leaves MIDI note changes intact.',
 legato_gap:'Sets how long the last pitch stays at full synth level after a mute. A pluck in this gap continues the phrase. Choose ms in Gap sync to use this knob.',
 legato_sync:'Choose milliseconds or a fraction of a whole note. The browser uses the Rhythm clock. MOD uses the pedalboard tempo. At 120 BPM a quarter note lasts 500 ms.',
 legato_fade:'Sets how long the synth takes to fade after Gap. A pluck during the fade brings it back. Connect FAD to Synth Fade CV on MOD. A positive Fade uses JT Synth in even with Crossfade off.',
 tie:'Keep one voice for repeated plucks of the same pitch, including short mutes. A new note waits for pitch detection. Legato overrides Tie while enabled.',
 crossfade:'Lets JT time the handover from bass to synth on the next pluck. Bass out sets the bass fade. With Legato Fade above zero, JT controls synth level even if Crossfade is off.',
 synth_in:'Sets how quickly the synth fades in once JT finds the pitch. Increase the time if the synth comes in too abruptly.',
 bass_out:'Sets how long the string rings under the synth after pitch lock. Shorten it for less overlap. An instant cut can click.',
 octave:'Transposes both MIDI and pitch CV. Match JT Oct on the Morph tab so Helm captures one full cycle of the string.',
 dynamics:'Controls how strongly plucks affect MIDI velocity. Zero sends every note at velocity 100. In JT Live, use Env gain instead.',
 channel:'Selects the channel for outgoing MIDI notes. Helm listens on all channels.',
 bend_range:'Sets the range of a MIDI pitch bend. Match Bend in Helm for accurate slides. Zero rounds pitches to the nearest semitone.',
 hold:'Keeps a MIDI note sounding after the string stops. Use Hold mode to replace, latch or stack notes.',
 hold_mode:'Normal replaces the note on the next pluck. Latch keeps one note until Release. Stack holds up to three notes and disables pitch bend.',
 release:'Releases the MIDI notes JT is holding. The amp Release setting in Helm determines how long the sound takes to fade.',
 predict:'Waits for a clearer pitch before sending a MIDI note on uncertain attacks. This can prevent wrong notes at the cost of a small delay.',
 pulse_ms:'Sets the length of the trigger pulse. This is the note length in CV Gate mode. JT Live uses only the leading edge.',
 sync:'Waits for pitch lock before sending a trigger. Switch off for an immediate attack. Try switching it on for short CV notes.'
};
const helmHints={
 pc_channel:'Receive factory programs 0–47 from all channels (Omni) or one MIDI channel. Off ignores program changes. The selected input stays active.',
 mode:'JT Live blends the string attack into the synth. MIDI plays incoming notes. CV Gate follows the trigger pulse and CV Trigger uses Pulse on Live + FX.',
 wave1:'Choose the basic tone of oscillator 1. Sine is mellow and saw is bright. This wave is also the synth end of the Morph blend.',
 wave2:'Choose a second tone. Try a square wave against a saw, then raise Level 2 until you can hear them together.',
 osc_1_volume:'Sets how much oscillator 1 contributes to the mix. Turn down Level 2 and Sub to hear this oscillator and Morph in isolation.',
 osc2:'Blends oscillator 2 into the sound. Raise this and move Tune 2 a few cents to hear a slow beating between the two waves.',
 tune:'Fine-tunes oscillator 2. A few cents of detuning thickens the sound. A hundred cents is one semitone.',
 octave:'Moves just oscillator 2 by whole octaves. Try one octave up to bring out the note on small speakers.',
 osc_1_transpose:'Transposes oscillator 1 in semitones. Try +7 alongside oscillator 2 to hear a perfect fifth.',
 osc_2_offset:'Adds semitones to the octave setting of oscillator 2. Try +7 for a fifth or leave it at zero for unison.',
 osc_1_tune:'Fine-tunes oscillator 1 in cents. A small difference between the two oscillators creates a gentle beating sound.',
 sub:'Adds a low oscillator under the main sound. A little reinforces the bottom end. Too much can blur the notes.',
 sub_waveform:'Changes the tone of the sub oscillator. Sine adds smooth bass and square makes the sub easier to hear on smaller speakers.',
 sub_octave:'Drops the sub oscillator one more octave. On low bass notes this can put the fundamental below the range of your speakers.',
 sub_shuffle:'Changes the relative lengths of alternate cycles of the sub wave. Turn it up for a rougher sound with more overtones.',
 noise_volume:'Adds noise before the filter. A small amount can give a short note a breathy or raspy attack.',
 cross:'Makes the two oscillators modulate each other. Turn up slowly for a more metallic edge and try changing the tuning of oscillator 2.',
 osc_feedback_amount:'Feeds some oscillator output back through a short delay. Either direction adds resonance with a different polarity. Zero turns feedback off.',
 osc_feedback_transpose:'Tunes the feedback resonance relative to the note. With Amount above zero, try +12 for an octave.',
 osc_feedback_tune:'Fine-tunes the feedback loop in cents. Listen for changes in the metallic ringing as you move away from zero.',
 filter_on:'Switches the filter into the signal path. Bypass it briefly to hear how bright the raw oscillators are.',
 filter_style:'12 dB gives a gentler slope and 24 dB a steeper one. In Shelf mode, select a frequency band and use Res to boost or cut it.',
 filter_shelf:'Selects the low, middle or high band for Shelf mode. Use Cutoff to move the band and Res to set its gain.',
 cut:'Moves the filter cutoff. Raising it brightens a low-pass sound or thins out the bass with a high-pass filter. Add 12 for one octave.',
 res:'Emphasizes frequencies near the cutoff. In Shelf mode the center is neutral. Turn left to cut or right to boost.',
 filter_drive:'Drives the filter input harder for a denser tone that can break up. Use Output to match the final volume.',
 filter_blend:'Move from low-pass on the left through band-pass in the middle to high-pass on the right. Turn right to remove low frequencies.',
 keytrack:'Moves the cutoff with the note. Positive values brighten high notes and negative values darken them. At zero the cutoff stays fixed.',
 sweep:'Sets the filter envelope depth in semitones. Positive values open a low-pass filter on attack. Negative values close it. Zero removes the sweep.',
 fil_attack:'Sets the time for the filter envelope to reach its peak. Keep it short for a sharp attack or raise it for a gradual opening.',
 decay:'Sets how quickly the filter settles to Sustain after its peak. Shorten it for a pluck that quickly mellows.',
 fil_sustain:'Sets how much of the filter sweep remains while the note rings. Lower this to settle closer to the Cutoff setting.',
 fil_release:'Sets how slowly the filter envelope returns to rest after the note ends. Lengthen the amp Release too so you can hear the change.',
 attack:'Sets the time to reach full volume. A few milliseconds soften a sharp attack. A long rise can hide fast plucks.',
 amp_decay:'Sets the time for the volume to fall from its peak to Sustain. Lower Sustain to bring out a short, punchy attack.',
 amp_sustain:'Sets the volume after the initial attack and decay. At zero the synth fades out over the Decay time even if the string keeps ringing.',
 release:'Sets how long the sound fades after the note ends. Shorten it for fast sixteenths or lengthen it a little if the note cuts off sharply.',
 legato:'Joins overlapping notes without restarting the attack each time. Try this with one MIDI voice.',
 portamento_type:'Off changes pitch instantly. Auto glides between overlapping notes and On also glides between separate notes.',
 portamento:'Sets glide time in milliseconds per octave. To smooth continuous tracking in JT Live, use Pitch glide on JT.',
 filter_lock:'Off starts at the pluck. On restarts the filter envelope when JT finds the pitch. Hit waits for pitch before starting the whole note so a short drum attack comes through.',
 osc_1_pan:'Places oscillator 1 in the stereo mix. Try a negative value here and a positive value on OSC 2 to separate the two sounds.',
 osc_2_pan:'Moves oscillator 2 left or right. Bring up its level first. Drop an LFO here to make it travel between speakers.',
 sub_pan:'Positions the sub oscillator. Keep it at zero for solid, centred lows or use Mono Hz to centre just the deepest notes.',
 noise_pan:'Positions the noise layer. Try it off centre for an attack that stands apart from the bass.',
 bass_pan:'Positions the bass audio from JT Live while the string is audible. This leaves pitch and envelope tracking unchanged.',
 bass_level:'Trims the JT Live string signal after Attack level and Keep bass. At 1 its gain is unchanged. At zero the string still drives tracking and Morph.',
 unison_width:'Spreads the stacked voices of both oscillators across the stereo field. Set Unison to 2 or more on Voices. This leaves their tuning unchanged.',
 arp_pan:'Alternates the stereo position on each arpeggiator note. Positive starts left, negative starts right. Enable Arpeggiator on Rhythm first.',
 stereo_width:'Controls the whole stereo image, including reverb. Zero folds to mono, 100% keeps the original width and higher values exaggerate stereo differences.',
 ping_pong:'Sends the first echo to the left and alternates later echoes between speakers. Switch Delay on and turn up Mix and Feedback to hear the repeats.',
 mono_bass:'Gradually centres frequencies below this cutoff in Hz. Try 100 Hz to keep the bass steady while the harmonics move. Zero switches it off.',
 direct:'Sets the level of the string attack. At zero you can still use the bass from JT Thru as a source for Morph.',
 fade:'Sets how long the bass takes to give way to the synth after pitch lock. Try 5–10 ms to soften clicks, or more to keep the attack longer.',
 blend:'Sets how much bass remains after the fade. At zero you hear only the synth. At maximum you hear only the bass.',
 shift:'Transposes the synth in JT Live and CV modes. Try +12 for one octave up. The original string attack stays at its played pitch.',
 length:'Sets the length of each note in CV Trigger mode. Shorten this for evenly spaced, separate notes even when the string rings on.',
 voices:'Limits the number of simultaneous MIDI notes. Use at least three for JT Stack. JT Live follows one pitch at a time.',
 bend:'Sets the MIDI pitch bend range in semitones. Match Bend range on JT to keep slides and bends in tune.',
 velocity:'Positive values make harder MIDI attacks louder. Zero evens out the notes and negative values reverse the response.',
 env_amp:'Controls how closely synth volume follows the string as it fades. Turn up for a more dynamic response or down for a steadier level.',
 env_cut:'Moves the cutoff with the JT envelope. Try +12 to open a low-pass filter by up to an octave on hard plucks.',
 level:'Sets the overall Helm output level. Match preset volumes here before comparing sounds.',
 distortion_on:'Turns on synth distortion. Adjust Drive and Dist mix in the effects row. JT Fuzz works independently.',
 distortion_type:'Soft clip rounds peaks and Hard clip cuts them sharply. The Fold modes fold peaks back into the wave for extra harmonics.',
 distortion_drive:'Drives the distortion harder for more bite. Reduce Output to compare tones at the same volume.',
 distortion_mix:'Blends distorted synth with the clean sound. A little adds grit while keeping the bass notes clear.',
 delay_on:'Adds distinct echoes. Try a tempo-synced eighth note with a little feedback.',
 delay_frequency:'Sets the gap between echoes in milliseconds. Short gaps thicken the tone and longer gaps produce distinct repeats.',
 delay_feedback:'Feeds each echo into the next. Both directions extend the tail. Negative values flip the polarity on each repeat.',
 delay_dry_wet:'Blends echoes into the main sound. Turn up to bring out the rhythm. At zero you hear no repeats.',
 space:'Adds reverb to the synth. A little gives a sense of space without blurring fast notes. Zero switches it off.',
 reverb_feedback:'Sets how long the reverb rings. Shorten the tail on busy lines to keep the next note clear.',
 reverb_damping:'Softens high frequencies in the reverb. Turn up for a darker tail that leaves more room for the pluck.'
};
Object.assign(helmHints,{
 morph_mode:'In JT Live, Helm captures one cycle of the string. Waveform blends it with oscillator 1. Harmonic blends the strengths of individual harmonics. Off restores the normal oscillator.',
 morph_freeze:'Keep the captured tone for later notes. If nothing has been captured yet, the first successful capture becomes the frozen tone.',
 morph_octave:'Match Oct on JT so Helm can recover the original pitch of the string and capture exactly one cycle.',
 morph_delay:'Delays capture after pitch lock. Try 25–50 ms for a steadier tone. A long wait can miss short notes.',
 morph_start:'Sets the blend just after capture. Zero starts with the bass and 100 starts with oscillator 1.',
 morph_amount:'Sets the final blend. Zero is the captured bass and 100 is oscillator 1. Match Start for a fixed blend.',
 morph_time:'Sets the travel time from Start to Morph. Zero jumps to the final blend. Lengthen this to hear the tone evolve.',
 morph_curve:'Bends the transition. Negative values start slowly and positive values start quickly. At zero the blend moves at a steady rate.',
 morph_env:'Moves the blend with the string envelope. Positive values push hard attacks towards oscillator 1 and negative values towards the bass.',
 morph_phase:'Shifts the captured wave against oscillator 1. Try it near a 50% blend if the two sounds cancel each other out.',
 morph_split:'Keeps the lowest harmonics at their captured levels. If Split reaches Partials, every active harmonic keeps its bass level.',
 morph_partials:'Sets how many harmonics to use, starting with the fundamental. Fewer give a smoother tone. More preserve detail in the attack.',
 morph_balance:'Turn left to reduce even harmonics or right to reduce odd ones. At the far right even the fundamental fades out.',
 morph_tilt:'Tilts the harmonic levels in decibels per octave. Positive values brighten the sound and negative values darken it.',
 clock_source:'Internal uses Manual BPM from the preset. Host follows a shared tempo across preset changes.',
 host_bpm:'Use Host to share a tempo across patches. Set 20–300 BPM, or zero to fall back to Manual BPM. The audio file plays at its original speed.',
 beats_per_minute:'Sets the tempo stored with the preset for synced effects, steps and LFOs. Match it to the bass part by ear.',
 arp_on:'Turns held notes into a repeating pattern. For a single bass note, try two octaves and Up-down.',
 arp_pattern:'Sets the order of the held notes and their octaves. As played follows the order in which you played them.',
 arp_octaves:'Extends the pattern into higher octaves. With two octaves a single note can alternate with the octave above it.',
 arp_gate:'Sets the fraction of each step that sounds. Turn down and shorten amp Release if the notes run together.',
 stutter_on:'Repeats short slices of the filtered sound. Try Repeat at 1/16 and Resample at 1/4 to hear each slice four times.',
 stutter_softness:'Rounds the edges of each repeated slice. Raise this to soften clicks, or lower it for a sharper rhythmic edge.',
 num_steps:'Sets how many steps play before the sequence starts again. Later steps keep their values. Try an odd length against a steady beat.',
 step_smoothing:'Smooths the jumps between steps. Zero switches instantly. Higher values turn the steps into glides.',
 step_sequencer_retrigger:'Note restarts the pattern on each new note. Free lets it run across plucks. Transport follows position messages when the host sends them.',
 mod_attack:'Sets how long modulation takes to peak. Route Mod env to Cutoff in the Matrix and turn this up for a slow sweep.',
 mod_decay:'Sets the time for modulation to fall from its peak to Sustain. Keep it short for a quick change at the start of the note.',
 mod_sustain:'Sets the modulation level held during the note. At zero the movement fades away before the note ends.',
 mod_release:'Sets how long modulation takes to return to zero after the note ends. Lengthen amp Release to hear the movement.'
});
for(const n of [1,2]){
 const who='Oscillator '+n;
 helmHints['osc_'+n+'_unison_voices']=who+' can play several copies of the same note. Use at least two voices and raise Spread for a thicker sound.';
 helmHints['osc_'+n+'_unison_detune']=who+' spreads its voices apart in cents. A small spread adds movement and a wide spread creates a chorus effect.';
 helmHints['unison_'+n+'_harmonize']='Tunes the extra voices of oscillator '+n+' to multiples of the fundamental. Raise Unison to hear the added harmonics.';
}
const clocks={
 delay:'delay repeats',arp:'arpeggio steps',stutter:'slice repeats',stutter_resample:'fresh slice captures',
 step_sequencer:'sequence steps',mono_lfo_1:'LFO 1 cycles',mono_lfo_2:'LFO 2 cycles',mono_lfo_3:'LFO 3 cycles',poly_lfo:'per-voice LFO cycles'
};
for(const [key,what] of Object.entries(clocks)){
 const unit=key==='delay'?'ms':'Hz';
 helmHints[key+'_sync']='Sets the timing of '+what+'. Choose '+unit+' for free timing or Beat to follow the tempo. Dotted gives one and a half times the duration and Triplet gives two thirds.';
 helmHints[key+'_tempo']='Sets the interval between '+what+' relative to the tempo on the Rhythm tab. A 1/16 note is twice as fast as a 1/8 note.';
 if(key!=='delay')helmHints[(key==='step_sequencer'?'step':key)+'_frequency']='Sets the rate of '+what+' independently of the tempo. At 2 Hz you hear two per second.';
}
for(const [key,who] of Object.entries({mono_lfo_1:'LFO 1',mono_lfo_2:'LFO 2',mono_lfo_3:'LFO 3',poly_lfo:'Poly LFO'})){
 helmHints[key+'_waveform']=who+' moves the destinations set in Routes or Matrix. Sine glides, square jumps and S&H picks a new random value each cycle.';
 helmHints[key+'_amplitude']='Sets the depth of '+who+' for all its destinations together. Negative values invert the wave.';
 if(key!=='poly_lfo')helmHints[key+'_retrigger']='Note restarts '+who+' with each note. Free keeps running. Transport follows position messages when the host sends them.';
}
helmHints.mono_lfo_3_waveform='Route LFO 3 to a control. S&H holds a random value for each cycle. Glide moves smoothly between values.';
helmHints.mono_lfo_3_sync+=' Steps follows the sequencer clock and reset.';
helmHints.mono_lfo_3_retrigger='Note restarts each cycle on a new note. Free runs continuously. In Steps mode the sequencer controls reset.';
for(const n of [1,2])
 helmHints['wt_'+n+'_position']='Choose a WT waveform for oscillator '+n+'. Sweep across eight shapes, or drag LFO 3 here to automate the position.';
Object.assign(helmHints,{
 sf_on:'Enable Static and Follow steps in JT Live. Use Set JT pitch to configure the pitch controls.',
 sf_mask_lo:'Steps 1–16. Each set bit selects Follow for that step.',
 sf_mask_hi:'Steps 17–32. Each set bit selects Follow for that step.',
 sf_policy:'Steps plays each S or F setting. All S and All F override every step while preserving the pattern.',
 sf_root:'Root of the scale used to tune Static steps. Follow uses the note from JT.',
 sf_scale:'Snap Static notes to the selected scale with JT pitch set. Chromatic leaves the original values unchanged.'
});
const destinations={cut:'filter cutoff',res:'filter resonance',pitch:'pitch',cross:'cross modulation between the oscillators'};
const sources={lfo1:'LFO 1',lfo2:'LFO 2',poly:'the per-voice LFO',mod:'the modulation envelope',steps:'the step sequence'};
for(const [dst,what] of Object.entries(destinations))for(const [src,who] of Object.entries(sources)){
 helmHints['mx_'+dst+'_'+src]='Controls how much '+who+' changes '+what+'. Negative values reverse the movement. Zero disconnects this route.';
}
for(let n=0;n<32;n++)helmHints['step_seq_'+String(n).padStart(2,'0')]='Step '+(n+1)+' sends this value to the Steps column of the Matrix. Raise it for a positive change or lower it below zero to reverse the movement.';
Object.assign(helmHints,{
 formant_on:'Passes the signal through a bank of resonant filters that imitate vowel sounds. Switch this on to hear changes to X and Y.',
 formant_x:'Moves from A towards O on the top row, or I towards E on the bottom row. Assign this axis to MIDI or modulate Formant X with a route.',
 formant_y:'Moves from A and O down towards I and E. Try Envelope CV as a source to move the vowel with the strength of a pluck.'
});
for(let i=1;i<=8;i++){
 helmHints['route_'+i+'_source']='Choose the signal that moves the destination in route '+i+'. Try Steps for a pattern, Envelope CV for bass dynamics or Mod wheel for MIDI CC 1. Off disconnects it.';
 helmHints['route_'+i+'_target']='Choose which Helm parameter follows this source. Formant X and Y move the vowels. Osc 1 pitch and Osc 2 pitch move the oscillators independently.';
 helmHints['route_'+i+'_depth']='Sets how far the destination moves as a percentage of the modulation span. Turn left of zero to reverse it. Zero disconnects this route.';
}
const tabHints={
 routes:'Edit eight modulation routes. Switch Formant on and drag an LFO or envelope to X or Y to move the vowel.',
 'jt.live':'Match tracking to your bass. Try Repluck if repeats go missing. Thru FX shapes the attack and Crossfade controls when the synth takes over.',
 'jt.legato':'Bridge short rests and change the bass note without restarting the rhythm. Set Gap in milliseconds or in time with the arpeggiator, then set the fade time.',
 'jt.midi':'Set MIDI dynamics, pitch bend and hold, plus the length of the CV pulse. Select MIDI as the Helm input to hear the MIDI settings.',
 synth:'Choose the two main waves, blend in the sub oscillator and shape the tone with the filter. Use the amp envelope for the attack and tail.',
 voices:'Tune the oscillators, stack voices in unison and shape the sub, noise and feedback. Try Unison at 2 with a little Spread.',
 live:'Blend the string attack into the synth and use plucking strength to shape the sound. Set up MIDI and CV input here.',
 mix:'Adjust five source levels and pan positions. Set the shared delay, reverb and stereo width. Distortion and reverb amount stay in the bottom strip.',
 morph:'Capture one cycle of the bass to shape oscillator 1. Choose JT Live and try Waveform with Start at 0 and Morph at 100.',
 motion:'Create movement with two shared LFOs, one LFO per voice and an envelope. Drag any graph to a highlighted control.',
 matrix:'Columns are modulation sources and rows are destinations. Try turning up the knob where LFO 1 meets Cutoff. Zero disconnects a route.',
 steps:'Draw a repeating pattern of 1–32 values. Drag Steps to Cutoff and set a tempo division to sync the movement.',
 rhythm:'Set the tempo and turn a single bass note into a pattern. Arpeggiator plays notes and Stutter repeats slices of sound.',
 presets:'Browse factory sounds and saved patches. Opening a folder keeps the current sound. Choose a preset to hear it.'
};
const graphHints={
 wave1:'The last complete cycle of oscillator 1, including unison. The dashed line shows the selected waveform before modulation.',
 wave2:'The last complete cycle of oscillator 2 before its level control. Compare it with the dashed reference or raise Level 2 to hear it.',
 filter:'Estimated response from bass to treble. The dot tracks cutoff and the dashed line shows the unmodulated setting. Drive can change the sound.',
 amp:'Volume over time. The rise is Attack, the fall is Decay and the plateau is Sustain. The final slope shows Release.',
 fil:'Filter movement over the note. Sweep sets the depth and direction. At zero this envelope leaves the filter alone.',
 mod:'This envelope starts with the note. Use the Mod env column in the Matrix to route it to pitch or filter cutoff.',
 feedback:'A sketch of oscillator feedback. Amount controls how much signal returns and tuning moves the resonance.',
 fade:'Shows how much bass remains as the synth fades in. Crossfade on JT can take over this transition.',
 cv:'Note length in CV Trigger mode. A wider pulse lets each note ring longer.',
 midi:'MIDI pitch bend range. Match Bend to the Bend range setting on JT.',
 env:'The horizontal axis shows the envelope from JT and the vertical axis shows the response. A steeper line gives plucks more influence.',
 verb:'A sketch of the reverb tail. Feedback sets its length and Damping softens the high frequencies.',
 morphPath:'The programmed path between the bass and oscillator 1. Env can move the actual blend as the string fades.',
 partials:'The bars run from low to high harmonics. Teal keeps the captured bass levels, orange shows the harmonics that change and gray marks inactive ones.',
 pattern:'The highlighted step is playing now. Length limits the pattern and Smooth softens the transitions.',
 repeat:'A slice repeats until Resample captures a new one. Use a shorter interval for Repeat than for Resample.',
 clock:'Quarter notes follow the current tempo. This clock drives the Beat, Dotted and Triplet settings.',
 mono_lfo_1:helmHints.mono_lfo_1_waveform,mono_lfo_2:helmHints.mono_lfo_2_waveform,
 mono_lfo_3:'LFO 3 shape and depth. Random curves are illustrative.',poly_lfo:helmHints.poly_lfo_waveform
};
function contextHint(key){
 const [device,k]=key.split('.'),v=s=>params['helm.'+s],jt=s=>params['jt.'+s];
 if(device==='jt'){
   if(!jt('enabled')&&k!=='enabled')return 'Switch JT on with the footswitch at the bottom.';
   if(k==='fuzz_mix'&&!jt('thru_fx'))return 'Select Fuzz or Fuzz + Env under Thru FX first.';
   if(['synth_in','bass_out'].includes(k)&&!jt('crossfade'))return 'Turn on Crossfade. It takes effect on the next pluck.';
   if(['dynamics','channel','hold','hold_mode','bend_range','release','predict'].includes(k)&&v('mode')!==0)return 'Set Input in Helm to MIDI to hear this change.';
   return '';
 }
 if(!helmEnabled)return 'Helm is bypassed. Turn it on at the top right to hear the change.';
 if(['filter_lock','direct','blend','fade'].includes(k)||k.startsWith('morph_')){
   if(v('mode')!==3)return 'Set Input to JT Live first.';
   if(['blend','fade'].includes(k)&&jt('crossfade'))return 'JT is controlling the fade. Turn off Crossfade before the next pluck.';
   if(k.startsWith('morph_')&&k!=='morph_mode'){
     if(['morph_split','morph_partials','morph_balance','morph_tilt'].includes(k)&&v('morph_mode')!==2)return 'Choose Harmonic mode to use this control.';
     if(k==='morph_phase'&&v('morph_mode')!==1)return 'Choose Waveform mode to use this control.';
     if(!v('morph_mode'))return 'Select Waveform or Harmonic first.';
     if(!v('osc_1_volume'))return 'Turn up Level 1 on Synth to hear Morph.';
     if(!jt('thru'))return 'Raise Thru on JT to capture a new wave.';
     if(k==='morph_octave'&&v(k)-1!==jt('octave'))return 'Oct on JT is currently '+jt('octave')+'.';
   }
 }
 if(['voices','bend','velocity'].includes(k)&&v('mode')!==0)return 'Set Input to MIDI to use this control.';
 if(k==='length'&&v('mode')!==2)return 'Set Input to CV Trigger.';
 if(k==='shift'&&!v('mode'))return 'Available in CV modes and JT Live.';
 if(k==='filter_shelf'&&v('filter_style')!==2)return 'Set the filter style to Shelf.';
 if(k==='filter_blend'&&v('filter_style')===2)return 'Set the filter style to 12 dB or 24 dB.';
 if(/^(cut|res|sweep|decay|fil_.*|filter_(?!on).*|keytrack|env_cut|mx_(cut|res)_.*)$/.test(k)&&!v('filter_on'))return 'Turn on the filter on the Synth tab.';
 if(k==='filter_lock'&&v('filter_lock')===2)return 'Hit waits for a valid pitch. Connect JT Pitch CV to hear the note.';
 if(k==='filter_lock'&&jt('sync'))return 'With JT Sync on, the trigger already arrives at pitch lock. Turn Sync off to hear a separate filter restart.';
 if((k.startsWith('fil_')||k==='decay'||k==='filter_lock')&&!v('sweep'))return 'Move Sweep away from zero.';
 for(const prefix of ['arp','stutter','delay','distortion']){
   if(k.startsWith(prefix+'_')&&k!==prefix+'_on'&&!v(prefix+'_on'))return 'Turn on '+({arp:'Arpeggiator',stutter:'Stutter',delay:'Delay',distortion:'Distortion'})[prefix]+' first.';
 }
 if(k.startsWith('reverb_')&&!v('space'))return 'Turn up Reverb in the effects row.';
 for(const prefix of Object.keys(clocks)){
   if(k===prefix+'_tempo'&&!v(prefix+'_sync'))return 'Choose Beat, Dotted or Triplet under Sync.';
   if(k===(prefix==='step_sequencer'?'step':prefix)+'_frequency'&&v(prefix+'_sync'))return 'Set Sync to '+(prefix==='delay'?'ms':'Hz')+'.';
 }
 if(k.startsWith('step_seq_')&&+k.slice(-2)>=v('num_steps'))return 'Increase Length to at least '+(+k.slice(-2)+1)+' to include this step.';
 for(const [prefix,s] of Object.entries({mono_lfo_1:'lfo1',mono_lfo_2:'lfo2',poly_lfo:'poly',mod_:'mod',step_:'steps',num_steps:'steps'})){
   if(k.startsWith(prefix)&&!Object.keys(destinations).some(d=>v('mx_'+d+'_'+s)))return 'Choose a destination in the Matrix and turn its knob away from zero.';
 }
 for(const i of [1,2])if([('osc_'+i+'_unison_detune'),'unison_'+i+'_harmonize'].includes(k)&&v('osc_'+i+'_unison_voices')<2)return 'Raise Unison to at least two voices.';
 if(['sub_waveform','sub_shuffle','sub_octave'].includes(k)&&!v('sub'))return 'Turn up Sub on the Synth tab.';
 if(k==='beats_per_minute'&&v('clock_source')&&v('host_bpm')>=20)return 'Host tempo is active.';
 return '';
}
const interfaceHints={
 '#save':['Save preset','Save both pedals in this browser or export their settings as JSON. You can also open a saved file here.'],
 '#revert':['Revert preset','Undo changes made since you loaded this preset. An orange line under the preset indicates unsaved changes.'],
 '#outputPanel':['Playback monitor','The name shows which signal you hear. The peak readout holds the louder channel briefly. Adjust the monitor volume to change listening level without changing WAV export.'],
 '#meter':['Playback meters','The top row shows the left channel and the bottom row shows the right. Reduce the monitor level if the meters reach red.'],
 '.volume':['Monitor volume','Sets the listening level for both original and processed sound. Use the pedal outputs to change the WAV level.'],
 '#export':['Export WAV','Render the selection once as 24-bit stereo. Pedal bypass settings are included. Monitor volume and the A/B switch affect playback only.'],
 '#full':['Full screen','Show both pedals and the player full screen. Press again or use Esc to return.'],
 '#inspect':['Inspect controls','Turn this on and tap any control or tab to read its help without changing the sound. Press again or use Esc to resume editing.'],
 '#help':['Help','Open keyboard shortcuts and instructions for files, presets and WAV export. Credits and licenses are here too.'],
 '#play':['Play or pause','Start at the playhead or pause in place. The space bar does the same.'],
 '#stop':['Stop','Return to the start of the selection. Tracking and effect tails reset for the next pass.'],
 '#scope':['Monitor waveform','A 40 ms view of the left channel after monitor volume. Switch between Original and Synth to compare their shapes. The scale adapts to louder signals.'],
 '#graphs':['Live graphs','Follow the sound inside Helm as the track plays. Turn this off to keep the graphs still and reduce CPU use. This only changes the display.'],
 '#loop':['Loop','Repeat the selection while you adjust the sound. Press L to switch looping on or off.'],
 '.time':['Playback position','The top number shows your position in the file. The bottom number shows its total length.'],
 '.clipwrap':['Audio track','Choose a demo or the most recent file you opened. Changing tracks stops playback and clears the selection.'],
 '#open':['Open audio','Choose a clean bass recording up to ten minutes long or drop a file on the window. Your audio stays on this device.'],
 '#dry':['Original · A','Hear the unprocessed track at the same position. Press A and B to compare even in the middle of a note.'],
 '#wet':['Processed · B','Hear JT and Helm together. Bypass Helm to hear the JT bass signal before the crossfade.'],
 '#wave':['Waveform and tracking','Click to seek or drag to select a loop. Orange marks show triggers and letters show the detected notes. Double-click to clear the selection.'],
 '#in':['Selection start','Drag just before the first pluck. Arrow keys move the boundary by 100 ms. Hold Shift for 10 ms steps.'],
 '#out':['Selection end','Leave room for the tail. Loop playback returns to the start here and WAV export ends here. Shift and an arrow move the boundary by 10 ms.'],
 '#region':['Selected region','The same region is used for playback and export. Select a range to see its start, end and duration.'],
 '#clear':['Clear selection','Restore the full track. The original audio stays intact.'],
 '#marks':['JT tracking','Show or hide detected notes and triggers. The count covers one pass through the selected region.'],
 '.format':['Export format','Audio is processed at 48 kHz. Export saves the stereo result as a 24-bit WAV file.'],
 '#expandWave':['Waveform size','Enlarge the waveform for precise editing or return to the compact view. Playback position and settings stay the same.'],
 '#presets':['Preset list','Choose a sound directly from the list. Open the Presets tab in Helm to browse the same sounds by folder.'],
 '#prev':['Previous preset','Step back through all folders. Save your edits first if you want to keep them.'],
 '#next':['Next preset','Try the next sound while the bass keeps playing. Browsing continues across folders.'],
 '#helmFull':['Full-screen Helm','Enlarge the synth on its own. The space bar still controls playback. Press again or use Esc to return.'],
 '#helmPower':['Helm on or off','Bypass the synth to hear JT before the crossfade. Bypass also affects WAV export and stays in effect when you switch presets.'],
 '.j9-note':['Note','The MIDI note and octave sent by JT. A1 and A2 are the same note one octave apart.'],
 '.j9-num':['MIDI number','The last MIDI note number from JT. One step is a semitone and twelve steps make an octave.'],
 '.j9-hits':['Trigger count','The light flashes for each new trigger. Compare the count with the plucks you hear. The display shows the last two digits.'],
 '.j9-time':['Gap and fade','The horizontal line shows how long JT holds the last pitch after muting. The slope shows the level sent to Synth Fade CV. Gap sync follows the selected tempo.'],
 '.j9-lock':['Pitch lock','Lights when JT has a usable pitch. You may hear the string attack before this lights up.'],
 '.j9-meter':['String envelope','Shows the control signal sent to Helm. If it stays at 10 V, reduce Env gain to recover more dynamics.'],
 '.hb-path-time':['Transition time',helmHints.morph_time],
 '.hb-form':['Target wave',graphHints.wave1],
 '.hb-wave':['Oscillators','The wave of oscillator 1 is the destination for Morph. Oscillator 2 keeps its own sound.'],
 '.j9-in':['Bass input','JT receives one channel of audio. The player mixes stereo files down to mono.'],
 '.j9-help':['MIDI hold',jtHints.hold_mode],
 '.j9-brand':['JT Bass MIDI CV','Detects the pitch, strength and timing of your plucks and sends them to Helm. Adjust tracking on Live.'],
 '.hb-brand':['Helm Bass','Synthesizes a new sound under the control of JT. Use Input to choose how Helm follows the bass.'],
 '.hb-original':['Original','Browse all 274 original Helm patches. Category names follow the original factory folders.'],
 '.hb-search':['Find sound','Search the open bank by preset name. Clear the search to return to the current folder.'],
 '.hb-vowels':['Vowel position','Drag the dot to set X and Y together. Routes can move individual voices away from this base position.'],
 '.hb-branch':['Factory presets','Expand or collapse the folders without changing sounds. The number is the total count of factory sounds.'],
 '.hb-capture':['Captured tone','Waiting means Helm needs a stable note and a cycle of bass audio. The bar shows the blend between the bass and oscillator 1.'],
 '.hb-guide':['Helm tips','Shows a suggestion for this tab. With Helm bypassed, the processed channel carries JT alone.'],
 '.hb-phase-note':['Phase alignment',helmHints.morph_phase],
 '#pname':['Preset name','Type a new name to make a copy. You will be asked before replacing a preset with the same name.'],
 '#keep':['Save in browser','Store both pedals in My presets. Moving the HTML file can change where your browser looks for saved presets.'],
 '#del':['Delete preset','Remove the named preset from this browser. Exported JSON files stay intact.'],
 '#loadfile':['Open JSON','Load settings for both pedals from a Helm Bass Web JSON file. Save them in the browser to keep them here.'],
 '#savefile':['Export JSON','Back up the settings or move them to another browser. The audio track stays out of the preset file.'],
 '#cancel':['Cancel export','Stop rendering. You can change the selection and start again.'],
 'dialog .close':['Close window','Return to the player with your settings intact. Esc also closes this window.'],
 'summary':['Credits and licenses','See the sources and licenses for the plug-ins, factory sounds and demo material.']
};
let inspecting=false;
function installHints(){
 const info=new WeakMap(),badge=$('inspect'),tip=make('div','',document.body);
 tip.id='tooltip';tip.setAttribute('role','tooltip');
 const native=typeof tip.showPopover==='function';
 if(native)tip.setAttribute('popover','manual');
 tip.hidden=true;
 const title=make('strong','',tip),description=make('div','',tip),condition=make('p','',tip);
 const focusable='select,button,input,[role=slider],[role=button],summary';
 function describe(el,label,body,key){
   if(!el||!body)throw Error('Missing hint for '+label);
   info.set(el,{label,body,key});
   el.dataset.hint=label;
   const targets=el.matches(focusable)?[el]:[...el.querySelectorAll(focusable)];
   for(const node of targets)node.setAttribute('aria-description',body);
 }
 for(const [selector,h] of Object.entries(interfaceHints)){
   for(const el of document.querySelectorAll(selector))describe(el,...h);
 }
 for(const [key,{panel}] of widgets){
   const [device,sym]=key.split('.');
   describe(panel,key==='jt.enabled'?'JT Bass':ports[key][1],(device==='jt'?jtHints:helmHints)[sym],key);
 }
 for(const el of document.querySelectorAll('[data-tab]')){
   describe(el,el.textContent,tabHints[(el.closest('#jt')?'jt.':'')+el.dataset.tab]);
 }
 const liveHints={
   wave1:'The bright line shows one cycle after Morph, unison and cross modulation, before Level 1. The dashed line is the selected wave.',
   wave2:'The bright line follows one cycle before Level 2. Compare it with the dashed line as you turn up unison or cross modulation.',
   filter:'The dashed curve shows your settings. The bright curve estimates the response at the current cutoff and resonance. The dot marks the cutoff frequency.',
   pattern:'The lit dial is the current step. The dot shows the smoothed value sent to the Matrix.',
   morphPath:'The dot follows the actual blend, including any movement from Env.',
   env:'The dot follows the envelope supplied by JT.',
   fade:'The marker at the right shows how much bass remains, including any external crossfade.'
 };
 for(const k of ['amp','fil','mod'])liveHints[k]='The dot follows the envelope stage and level. The vertical guides separate attack, decay, sustain and release.';
 for(const k of ['mono_lfo_1','mono_lfo_2','poly_lfo'])liveHints[k]='The dot follows the rate and depth of one cycle. Random shapes show a short history of real values.';
 for(const el of document.querySelectorAll('[data-plot]')){
   const k=el.dataset.plot;
   describe(el,el.getAttribute('aria-label'),graphHints[k]+(liveHints[k]?' '+liveHints[k]:''));
 }
 for(const el of document.querySelectorAll('#helm [data-source]')){
   const graph=info.get(el);
   const detail='Drag to a highlighted control, or select the source and then a destination. Pause over a tab to switch pages. Hover to see links. Drag the outer ring for depth or click it to remove a route.';
   describe(el,el.getAttribute('aria-label'),(graph?graph.body+' ':'')+detail);
   for(const c of el.querySelectorAll('canvas'))describe(c,el.getAttribute('aria-label'),detail);
 }
 for(const el of document.querySelectorAll('#helm .hb-amount'))describe(el,'Modulation depth','Drag up or down to adjust the amount. Click to show the assigned sources or remove a route. The inner knob sets the base value.');
 for(const el of document.querySelectorAll('[data-folder]')){
   const name=el.dataset.folder;
   const detail={'Synth Bass':'From mellow low end to gritty bass sounds.',Rhythmic:'Patterns built from arpeggios and chopped audio. Try holding a single note.',
     'Lead Synth':'Distinct solo tones for melodic playing.',Pad:'Slow, sustained textures. Let the note ring.',Keys:'Keyboard and bell-like attacks.',
     'Live + MIDI / CV':'Bass blends and examples for the different input modes.',
     'My presets':'Live Blend · Morph, your saved sounds and the most recent imported JSON preset.'};
   describe(el,name,(detail[name]||'Original Helm factory patches in this category.')+' Open the folder without changing the sound.');
 }
 const portHints=['The bass passes through JT to Helm. Thru, Thru FX and Gain shape this signal.',
   'JT sends notes and bends to Helm when Input is set to MIDI.',
   'Continuous pitch follows slides and string bends.',
   'String level controls synth volume, the filter and Morph.',
   'A pulse from each pluck triggers a new note.',
   'JT uses this signal to fade in the synth during a crossfade.'];
 document.querySelectorAll('.j9-outs span').forEach((el,i)=>describe(el,el.textContent,portHints[i]));
 for(const el of document.querySelectorAll('.hb-head>span:first-child')){
   const panel=el.closest('.hb-part'),p=panel.querySelector('[data-plot]'),first=panel.querySelector('[data-key]');
   const body=p?graphHints[p.dataset.plot]:info.get(first)?.body||tabHints[el.closest('.hb-page').classList[1].slice(3)];
   if(body)describe(el,el.textContent,body);
 }
 for(const el of document.querySelectorAll('.hb-lane>div:first-child,.hb-matrix-titles b'))describe(el,el.textContent,tabHints.matrix);
 for(const el of document.querySelectorAll('[title]'))el.removeAttribute('title');
 const list=one('.hb-items');
 function programs(){
   for(const b of list.querySelectorAll('button')){
     const id=b.dataset.uri,idx=programIndex(id);
     const patch=id==='live'?live:id==='imported'?imported?.params:id?.startsWith('user')?custom[+id.slice(4)]?.params:presets[idx]?.[2];
     if(!patch)continue;
     const mode=ports['helm.mode'][5][patch['helm.mode']][1];
     const wave=ports['helm.wave1'][5][patch['helm.wave1']]?.[1];
     const traits=[mode,'Osc 1 '+wave,patch['helm.arp_on']?'arpeggio':'',patch['helm.stutter_on']?'stutter':'',
       patch['helm.morph_mode']?ports['helm.morph_mode'][5][patch['helm.morph_mode']][1]+' Morph':''].filter(Boolean).join(' · ');
     const action=Number.isInteger(idx)?'Load the Helm sound and keep the JT settings.':'Load settings for both JT and Helm.';
     describe(b,b.textContent,traits+'. '+action);
     b.removeAttribute('title');
   }
 }
 programs();new MutationObserver(programs).observe(list,{childList:true});
 new MutationObserver(()=>{if($('helmFull').hasAttribute('title'))$('helmFull').removeAttribute('title')}).observe($('helmFull'),{attributes:true,attributeFilter:['title']});
 let pending,current,timer,pressed=false;
 const target=e=>e.target.closest?.('[data-hint]');
 function hide(){
   clearTimeout(timer);pending=null;current=null;
   if(native&&tip.matches(':popover-open'))tip.hidePopover();
   tip.hidden=true;
 }
 function show(el){
   hide();
   const h=info.get(el);
   if(!h||!el.isConnected||!el.getClientRects().length)return;
   current=el;
   text(title,h.label);text(description,h.body);
   const detail=h.key?contextHint(h.key):'';
   text(condition,detail);condition.hidden=!detail;
   const container=el.closest('dialog[open],.hb-expanded')||document.body;
   if(tip.parentNode!==container)container.append(tip);
   tip.classList.toggle('orange',!!el.closest('#helm'));
   tip.hidden=false;
   if(native)tip.showPopover();
   const anchor=el.getBoundingClientRect(),width=tip.offsetWidth,height=tip.offsetHeight;
   const x=clamp(anchor.left+(anchor.width-width)/2,8,Math.max(8,innerWidth-width-8));
   const y=anchor.top>=height+17?anchor.top-height-9:anchor.bottom+9;
   tip.style.left=x+'px';tip.style.top=clamp(y,7,Math.max(7,innerHeight-height-7))+'px';
 }
 function queueHint(el,delay){
   if(!el||current===el||pending===el)return;
   hide();pending=el;timer=setTimeout(()=>show(el),delay);
 }
 function inspect(on){
   hide();inspecting=on;badge.setAttribute('aria-pressed',on);
   document.body.classList.toggle('inspecting',on);
   if(on)notify('Tap a control for help. Press i or Esc to resume editing.');
   else $('toast').hidden=true;
 }
 badge.onclick=()=>inspect(!inspecting);
 document.addEventListener('pointerover',e=>{
   if(e.pointerType==='touch'||pressed||inspecting||e.buttons)return;
   const el=target(e);if(!el)hide();else queueHint(el,440);
 });
 document.addEventListener('pointerout',e=>{
   if(inspecting||e.pointerType==='touch')return;
   const leaving=target(e);
   if(leaving&&!leaving.contains(e.relatedTarget))hide();
 });
 document.addEventListener('focusin',e=>{
   if(!pressed&&e.target.matches(':focus-visible')&&!e.target.matches('.precise'))queueHint(target(e),150);
 });
 document.addEventListener('focusout',()=>{if(!inspecting)hide()});
 const intercept=e=>{
   if(!inspecting||badge.contains(e.target))return false;
   e.stopImmediatePropagation();e.preventDefault();return true;
 };
 document.addEventListener('pointerdown',e=>{
   if(intercept(e)){const el=target(e);if(el)show(el);else hide();return}
   pressed=true;hide();
 },true);
 for(const type of ['pointerup','pointercancel'])window.addEventListener(type,()=>{pressed=false},true);
 document.addEventListener('click',e=>{
   if(intercept(e)){const el=target(e);if(el&&current!==el)show(el)}
   else hide();
 },true);
 document.addEventListener('dblclick',intercept,true);
 document.addEventListener('keydown',e=>{
   if(e.key==='Escape'){
     if(current||pending||inspecting){e.preventDefault();e.stopImmediatePropagation();inspect(false)}
     return;
   }
   if(e.key==='F1'){e.preventDefault();show(target(e)||badge);return}
   if(inspecting&&e.key!=='Tab'&&e.key!=='Shift'&&intercept(e)){if(target(e))show(target(e));return}
   hide();
 },true);
 window.addEventListener('blur',()=>{pressed=false;hide()});
 window.addEventListener('scroll',hide,true);
 window.addEventListener('resize',hide);
 document.addEventListener('fullscreenchange',hide);
}

// Share the same explanations with the generated MOD panels.
if(typeof module!=='undefined' && module.exports)
 module.exports={jtHints,helmHints,tabHints,graphHints,interfaceHints};
