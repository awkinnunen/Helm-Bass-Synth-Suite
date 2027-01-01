/*
 * JT Bass MIDI CV - LV2 plugin for MOD Dwarf, revision 0.14
 * Adapted from JTBassMIDI c0b47b3. Added CV, ADF and delayed MIDI classification.
 *
 * Monophonic bass-to-MIDI converter. It uses the same tracker as
 * JTBassSynth and sends MIDI notes instead of driving oscillators:
 *
 *   input -> HPF -> LPF -> decimate to ~6 kHz -> YIN period detector
 *                                                      |
 *   onset / gate detector --> note-on / note-off <-----+--> pitch bend
 *
 * The audio input passes through to the audio output (Thru level), so the
 * plugin can sit inline on a pedalboard.
 *
 * Copyright (c) 2026 Jonas Temple
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
 */

#include <math.h>
#if defined(__aarch64__)
#include <arm_neon.h>
#endif
#include <stdbool.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

#if defined(__SSE__) || defined(_M_X64) || defined(__x86_64__)
#include <xmmintrin.h>
#define JTBM_HAVE_SSE 1
#endif

#include <lv2/atom/atom.h>
#include <lv2/atom/forge.h>
#include <lv2/core/lv2.h>
#include <lv2/midi/midi.h>
#include <lv2/urid/urid.h>

#define JTBM_URI "urn:jt-bassmidi-cv:mod-dwarf-fast"

#define JTBM_PI 3.14159265358979323846

typedef enum {
	P_IN = 0,
	P_OUT,
	P_MIDI_OUT,
	P_ENABLED,
	P_THRU,
	P_CHANNEL,
	P_OCTAVE,
	P_SENS,
	P_DYNAMICS,
	P_BEND,
	P_HOLD,
	P_NOTE,
	P_RELEASE,
	P_HOLD_MODE,
	P_PITCH_CV, P_ENV_CV, P_TRIG_CV, P_ENV_GAIN, P_PULSE, P_SYNC, P_PREDICT, P_SLEW, P_REPLUCK, P_STRIKES,
    P_THRU_FX, P_FUZZ_MIX,
    P_ENV_METER, P_PITCH_LOCK,
    P_OUT_GAIN, P_CROSSFADE, P_SYNTH_IN, P_BASS_OUT, P_SYNTH_FADE, P_TIE,
    P_LEGATO, P_GAP_MS, P_GAP_SYNC, P_LEGATO_FADE, P_HOST_BPM, P_LEGATO_CLOCK,
	P_COUNT
} PortIndex;

#include "fuzz.h"

typedef struct {
	float b0, b1, b2, a1, a2;
	float z1, z2;
} Biquad;

#define YIN_BUF    1024    /* ring size in decimated samples (power of 2) */
#define YIN_RATE   6000.0  /* target analysis rate, Hz */
#define YIN_HOP    16      /* decimated samples between estimates (~2.7 ms) */
#define YIN_THRESH 0.12f   /* CMND dip threshold */

#define BEND_CENTER 8192
#define BEND_DELAY  4       /* readings a bend is held back (~11 ms) */
#define BEND_SETTLE 4       /* readings after a note start before bends follow */
#define CAND_N      6       /* agreeing readings needed for a change without a pluck */
#define STACK_MAX   3       /* notes held at once in Stack mode */

typedef enum {
	HM_NORMAL = 0, /* a held note ends when a different note is played */
	HM_LATCH,      /* a held note ends only on Release; other notes are ignored */
	HM_STACK       /* new notes are added on top, up to STACK_MAX; Release ends all */
} HoldMode;

typedef struct {
    // All times inside this state are sample counts at the host rate.
    int age, pulse, next_adf, waiting, stale;
    bool rounded, hard, classified, locked, have_adf, have_yin, premature;
    float sample1,sample2,peak,energy,rough;
    float hp[YIN_BUF],mean;
    float adf[3], strict[3], y[3], pair[8], late;
    int a_n,s_n,y_n,pairs;
    float first,goal,current,adf_first,yin_first,history[3],jump;
    int hist_n;
    float previous; // last initial lock on the open gate
    float upper;    // upper string confirmed above the common period
    float checked;  // candidate whose power was compared, zero when unset
    bool confirmed;
    struct { int age; float key; } evidence[96];
    int written;
} LiveCV;

/* 1 ms buckets. The two-pole high-pass retains the short attack even when
 * the older fundamental keeps the gate open. Compare recent peaks against
 * a separate, older time window, not a single phase of a bass waveform. */
typedef struct {
    float input,raw[48];
    float lp3, lp4, transient, edge[48];
    int remaining;
    float lp1,lp2,high,body,band[48],level[48],diff[48],rise[48];
    float lag;
    int tick,wr,filled;
} Repluck;
static inline bool struck(Repluck* r, float raw, float x, float hpK, int step,
                          float threshold, float response, bool armed, float pitch,
                          const float* samples, unsigned end, float rate) {
    r->lp1+=hpK*(x-r->lp1);
    float h=x-r->lp1;
    r->lp2+=hpK*(h-r->lp2);
    r->high+=fabsf(h-r->lp2);
    const float hp2=h-r->lp2;
    const float edgeK=hpK*(2.f-hpK);
    r->lp3+=edgeK*(hp2-r->lp3);
    const float hp3=hp2-r->lp3;
    r->lp4+=edgeK*(hp3-r->lp4);
    r->transient+=fabsf(hp3-r->lp4);
    r->body+=fabsf(x);
    r->input+=fabsf(raw);
    if(++r->tick<step)return false;
    r->tick=0;
    int w=r->wr;
    r->band[w]=r->high/step;
    r->edge[w]=r->transient/step;
    r->transient=0;
    if(r->remaining>0)--r->remaining;
    r->level[w]=r->body/step;
    r->raw[w]=r->input/step;
    r->input=r->high=r->body=0;
    r->wr=(w+1)%48;
    // Compare the new waveform to the previous cycle. The lag is from
    // the established note and is refreshed only once per millisecond.
    float lag=r->lag;
    if(pitch>0)r->lag=(rate/440)*exp2f((69-pitch)/12);
    float err=0,growth=0;
    if(lag>1 && lag<YIN_BUF-10){
        int n=(int)lag;
        float frac=lag-n;
        for(int k=1;k<=6;k++){
            unsigned i=end-k;
            float a=samples[(i-n)&(YIN_BUF-1)];
            float b=samples[(i-n-1)&(YIN_BUF-1)];
            float x0=samples[i&(YIN_BUF-1)],x1=a+frac*(b-a);
            err+=fabsf(x0-x1);
            float gain=fabsf(x0)-fabsf(x1);
            if(gain>0)growth+=gain;
        }
    }
    r->diff[w]=err/6;
    r->rise[w]=growth/6;
    if(r->filled<48){++r->filled;return false;}
    if(!armed||response<=0)return false;

    // Low strings have much larger normal within-cycle changes.
    // Use a continuous frequency-dependent sensitivity there.
    const float knob=response;
    float slow=fminf(1.f,fmaxf(0.f,(lag*1000/rate-20.f)/11.f));
    response*=1.f-.56f*slow;
    if(response>.55f)response=.55f+(response-.55f)/3.f;
    float edgePeak=0,rawPeak=0,band=0,body=0,peakErr=0,peakRise=0;
#if defined(__aarch64__)
    // Reduce four contiguous 1 ms buckets at a time. At the ring wrap
    // and end of the window, use the same scalar comparisons as before.
    float32x4_t pr={0},pe={0},pb={0},pt={0},pw={0},pl={0};
#endif
    for(int k=7;k<48;){
        int pos=w-k; if(pos<0)pos+=48;
#if defined(__aarch64__)
        if(k<=44 && pos>=3) {
            int j=pos-3;
            pr=vmaxnmq_f32(pr,vld1q_f32(r->rise+j));
            pe=vmaxnmq_f32(pe,vld1q_f32(r->diff+j));
            pb=vmaxnmq_f32(pb,vld1q_f32(r->band+j));
            pt=vmaxnmq_f32(pt,vld1q_f32(r->edge+j));
            pw=vmaxnmq_f32(pw,vld1q_f32(r->raw+j));
            pl=vmaxnmq_f32(pl,vld1q_f32(r->level+j));
            k+=4;
            continue;
        }
#endif
        ++k;
        if(r->rise[pos]>peakRise)peakRise=r->rise[pos];
        if(r->diff[pos]>peakErr)peakErr=r->diff[pos];
        if(r->band[pos]>band)band=r->band[pos];
        if(r->edge[pos]>edgePeak)edgePeak=r->edge[pos];
        if(r->raw[pos]>rawPeak)rawPeak=r->raw[pos];
        if(r->level[pos]>body)body=r->level[pos];
    }
#if defined(__aarch64__)
    peakRise=fmaxf(peakRise,vmaxvq_f32(pr));
    peakErr=fmaxf(peakErr,vmaxvq_f32(pe));
    band=fmaxf(band,vmaxvq_f32(pb));
    edgePeak=fmaxf(edgePeak,vmaxvq_f32(pt));
    rawPeak=fmaxf(rawPeak,vmaxvq_f32(pw));
    body=fmaxf(body,vmaxvq_f32(pl));
#endif
    const int z=(w+47)%48,y=(w+46)%48;
    float recent=(r->band[w]+r->band[z]+r->band[y])*(1.f/3);
    float level=fmaxf(r->level[w],fmaxf(r->level[z],r->level[y]));
    // Require energy in more than one bucket. Ignore a lone mute click.
    float spread=r->band[w]+r->band[z]+r->band[y]-
      fmaxf(r->band[w],fmaxf(r->band[z],r->band[y]));
    float floor=threshold*.035f+.0020f*body;
    bool bright=recent>band*(3.25f-1.95f*response)+floor &&
                spread>band*.92f+floor && level>body*.095f;
    bool strong=level>body*(1.85f-.64f*response) &&
                recent>band*.86f && level>threshold*2;
    float delta=(r->diff[w]+r->diff[z]+r->diff[y])*(1.f/3);
    float before=0;
    int look=(int)(lag*1000/rate)+2;
    if(look<5)look=5;
    if(look>42)look=42;
    for(int k=4;k<4+look;k++){
        int pos=w-k; if(pos<0)pos+=48;
        if(r->level[pos]>before)before=r->level[pos];
    }
    bool recover=before<body*.48f && delta>body*.095f && delta>peakErr*.88f && level>before*(2.15f-.8f*response) && level>body*.16f;
    float rise=(r->rise[w]+r->rise[z]+r->rise[y])*(1.f/3);
    bool broken=lag>1 && rise>delta*.16f && delta>peakErr*(2.1f-1.02f*response)+body*(.17f-.14f*response)
                && level>body*.38f && recent>band*(.91f-.52f*response);
    // A brief mute can make the absolute residual large before a new
    // pluck. Positive changes ignore energy lost during that mute.
    bool returning=lag>1 && lag<.017f*rate && level>body*.17f &&
           rise>peakRise*(2.25f-response)+body*(.17f-.16f*response) &&
           rise>delta*.42f && recent>band*.22f;
    // A collapsing signal can differ sharply from its previous period.
    // In particular a hard mute should not excite the synth.
    // On a low-string mute the 28 Hz high-pass can still be building up
    // while the actual input is disappearing. Compare the raw envelope
    // over 2 ms and spare an attack that already exceeded the old peak.
    const float e0=r->edge[w], e1=r->edge[z], e2=r->edge[y];
    const float edge=e0+e1+e2, second=edge-fmaxf(e0,fmaxf(e1,e2));
    const float noise=.0006f*body+.035f*threshold;
    const bool burst=knob>.80f && lag>.020f*rate && lag<.035f*rate &&
       edge>3.f*(3.250f*edgePeak+noise) && second>edgePeak*1.5f+noise &&
       level>body*.095f && level>threshold*1.5f && recent>band*.20f;
    if(burst && r->remaining<=0)r->remaining=68;

    if (r->raw[w] < .45f*rawPeak && r->raw[w] < r->raw[y] &&
        r->raw[z] < rawPeak) return false;
    return level>threshold*.80f && r->level[w]>body*.085f &&
           r->band[w]>band*.08f && (bright||strong||recover||broken||returning);
}

typedef struct {
	LiveCV live;
    Repluck pluck;
    // Fixed by the host sample rate. Reuse 12 ms for both followers.
    float fast_attack, fast_release, slow_attack, slow_release;
    float amp_attack, amp_release, thru_step, ref_attack, ref_release, pluck_hp;
    int classify_at, pluck_step;
    unsigned strikes;
    bool last_trigger;
	bool sync, predict;
	int pulse_len;
	void* port[P_COUNT];
	double fs;

	/* MIDI output */
	LV2_URID_Map*            map;
	LV2_URID                 midi_Event;
	LV2_Atom_Forge           forge;
	LV2_Atom_Forge_Frame     seq_frame;

	/* input conditioning */
	Biquad hp_in;
	Biquad aa1, aa2;    /* anti-alias low-pass ahead of decimation */

	/* pitch tracker: YIN on a ~6 kHz decimated copy of the input */
	int      dec_factor, dec_count, hop_count;
	double   fs_d;
	int      yin_w, yin_tmin, yin_tmax;
	float    ybuf[YIN_BUF];
	uint32_t ywr;       /* decimated samples written */
	uint32_t yavail;    /* decimated samples since the last onset */
	float    yx[YIN_BUF], yd[YIN_BUF];
    float short_sum[YIN_BUF];
    int short_end;

	/* dynamics */
	float  env_fast, env_slow, env_amp;
	float  peak;        /* loudest env_amp since the onset, for velocity */
	bool   gate;
	double since_trig;

	/* damping detection: a ripple-free envelope (peak hold, then a fast
	 * release) compared with a slower reference that follows it */
	float  env_damp, env_ref;
	float  trough;      /* lowest env_damp since the damp, to spot the next pluck */
	int    damp_hold;   /* samples left before env_damp may fall */
	float  slow_max;    /* loudest env_slow since the onset */
	bool   attack_done; /* the note has started to decay */
	bool   decaying;    /* falling much faster than a ringing string */
	bool   damped;      /* string stopped: note ended until the next pluck */
	bool   off_pending; /* damped: note-off waits out a short grace period */
	int    damp_age;    /* samples since the damp */

	/* note logic (all pitches in fractional MIDI semitones) */
	bool   awaiting;    /* onset seen, waiting for three agreeing estimates */
	double start_est[3];
	float  start_dip[3];
	int    nstart;      /* consecutive clear estimates since the onset */
	float  dip_ref;     /* typical YIN dip for the sounding note */
	bool   have_prev;
	double prev;        /* previous raw estimate */
	bool   cand_active; /* a pitch change waiting for confirmation */
	double cand_est[CAND_N];
	float  cand_dip[CAND_N];
	int    ncand;
	double hist[3];     /* recent estimates, for a median bend value */
	int    hidx, hcount;
	double bq[BEND_DELAY]; /* bends held back, dropped if the string is damped */
	int    bq_n, bq_head;
	int    settle;      /* readings left before bends follow a new note */
	bool   has_base;
	int    base;        /* tracked note, before transpose */

	/* Raw keys. Octave is applied only at the MIDI and Pitch CV outputs. */
	int  cur_note;      /* newest sounding MIDI note, or -1 */
	int  older[STACK_MAX - 1]; /* Stack mode: earlier notes still sounding, oldest first */
	int  nolder;
	int  cur_ch;
	uint8_t cur_velocity, older_velocity[STACK_MAX - 1];
	int  last_bend;     /* -1 forces the next bend to be sent */
	int  last_bend_ch;
	bool was_enabled;
	bool panic;         /* send All Notes Off on the next run */
	bool release_prev;  /* Release button state, for edge detection */

	/* per-run control values */
	int   ch, octave, bend_range;
	bool  hold;
	int   hold_mode;    /* HoldMode */
	float thr_db, dyn;

	float thru_s;
    float out_db, out_scale, out_target, out_delta;
    int out_remaining;
    bool out_ready;
    // Retain the last sounding pitch independently of the detector. A
    // physical attack resets LiveCV, but it need not restart the voice.
    float tie_key;
    int tie_left, tie_quiet;
    bool comparing, legato, fade_live;
    int tail_fade;
    double tail_step;
    bool new_attack, xf_live, bass_releasing;
    double bass_pos, synth_pos;
    ThruFx fx;
} JTBassMIDI;

/* ---------------------------------------------------------------- helpers */

static inline float clampf(float x, float lo, float hi)
{
	return x < lo ? lo : (x > hi ? hi : x);
}

static inline int clampi(int x, int lo, int hi)
{
	return x < lo ? lo : (x > hi ? hi : x);
}

static inline float coef_ms(double ms, double fs)
{
	if (ms <= 0.0) return 0.0f;
	return (float)exp(-1.0 / (ms * 0.001 * fs));
}

static void biquad_set(Biquad* b, double fs, double fc, double q, bool hp)
{
	const double w  = 2.0 * JTBM_PI * fc / fs;
	const double c  = cos(w);
	const double al = sin(w) / (2.0 * q);
	const double a0 = 1.0 + al;
	if (hp) {
		b->b0 = (float)((1.0 + c) * 0.5 / a0);
		b->b1 = (float)(-(1.0 + c) / a0);
	} else {
		b->b0 = (float)((1.0 - c) * 0.5 / a0);
		b->b1 = (float)((1.0 - c) / a0);
	}
	b->b2 = b->b0;
	b->a1 = (float)(-2.0 * c / a0);
	b->a2 = (float)((1.0 - al) / a0);
}

static inline float biquad_run(Biquad* b, float x)
{
	const float y = b->b0 * x + b->z1;
	b->z1 = b->b1 * x - b->a1 * y + b->z2;
	b->z2 = b->b2 * x - b->a2 * y;
	return y;
}

static inline double median3(double a, double b, double c)
{
	if (a > b) { double t = a; a = b; b = t; }
	if (b > c) { b = c; }
	return a > b ? a : b;
}

/* ------------------------------------------------------------- lifecycle */

static LV2_Handle instantiate(const LV2_Descriptor* d, double rate,
                              const char* path, const LV2_Feature* const* f)
{
	(void)d; (void)path;
	LV2_URID_Map* map = NULL;
	for (int i = 0; f && f[i]; ++i)
		if (!strcmp(f[i]->URI, LV2_URID__map)) map = (LV2_URID_Map*)f[i]->data;
	if (!map) return NULL;

	JTBassMIDI* self = (JTBassMIDI*)calloc(1, sizeof(JTBassMIDI));
	if (!self) return NULL;
	self->fs  = rate;
    self->fast_attack=coef_ms(.3,rate);
    self->fast_release=coef_ms(12.,rate);
    self->slow_attack=coef_ms(25.,rate);
    self->slow_release=coef_ms(250.,rate);
    self->amp_attack=coef_ms(2.,rate);
    self->amp_release=coef_ms(70.,rate);
    self->thru_step=1.f-coef_ms(20.,rate);
    self->ref_attack=coef_ms(10.,rate);
    self->ref_release=coef_ms(80.,rate);
    self->pluck_hp=1.f-(float)exp(-2.*JTBM_PI*850./rate);
    self->classify_at=(int)lrint(.030*rate);
    self->pluck_step=clampi((int)lrint(rate*.001),1,512);
	self->map = map;
	self->midi_Event = map->map(map->handle, LV2_MIDI__MidiEvent);
	lv2_atom_forge_init(&self->forge, map);

	biquad_set(&self->hp_in, rate, 28.0, 0.707, true);

	/* 4th-order Butterworth anti-alias filter, then decimate to ~6 kHz */
	biquad_set(&self->aa1, rate, 900.0, 0.5412, false);
	biquad_set(&self->aa2, rate, 900.0, 1.3066, false);
	self->dec_factor = (int)lrint(rate / YIN_RATE);
	if (self->dec_factor < 1) self->dec_factor = 1;
	self->fs_d     = rate / self->dec_factor;
	self->yin_w    = (int)lrint(0.015 * self->fs_d);     /* 15 ms window */
	self->yin_tmin = (int)floor(self->fs_d / 520.0);     /* highest note */
	self->yin_tmax = (int)ceil(self->fs_d / 28.0);       /* lowest note  */
	if (self->yin_tmin < 2) self->yin_tmin = 2;

	self->thru_s = 1.0f;
    thru_init(&self->fx,rate);
	return (LV2_Handle)self;
}

static void connect_port(LV2_Handle h, uint32_t port, void* data)
{
	JTBassMIDI* self = (JTBassMIDI*)h;
	if (port < P_COUNT) self->port[port] = data;
}

static void reset_tracking(JTBassMIDI* self)
{
    self->last_trigger=false;
    self->tie_key=0;
    self->tie_left=self->tie_quiet=0;
    self->comparing=self->fade_live=false;
    self->tail_fade=0;
    self->tail_step=0.;
    self->xf_live=self->new_attack=self->bass_releasing=false;
    self->bass_pos=self->synth_pos=0.;
    memset(&self->pluck,0,sizeof(self->pluck));
	memset(&self->live,0,sizeof(self->live));
	self->gate = false;
	self->awaiting = false;
	self->have_prev = false;
	self->cand_active = false;
	self->hcount = 0;
	self->yavail = 0;
	self->hop_count = 0;
	self->attack_done = false;
	self->decaying = false;
	self->damped = false;
	self->off_pending = false; /* a pluck within the grace period keeps the note */
}

static void activate(LV2_Handle h)
{
	JTBassMIDI* self = (JTBassMIDI*)h;
	thru_init(&self->fx,self->fs);
    self->out_ready = false;
    self->hp_in.z1 = self->hp_in.z2 = 0.0f;
	self->aa1.z1 = self->aa1.z2 = 0.0f;
	self->aa2.z1 = self->aa2.z2 = 0.0f;
	for (int i = 0; i < YIN_BUF; ++i) self->ybuf[i] = 0.0f;
	self->ywr = 0;
	self->dec_count = 0;
	self->env_fast = self->env_slow = self->env_amp = self->peak = 0.0f;
	self->env_damp = self->env_ref = self->slow_max = 0.0f;
	self->damp_hold = 0;
	reset_tracking(self);
	self->has_base = false;
	self->cur_note = -1;
	self->nolder = 0;
	self->last_bend = -1;
	self->was_enabled = true;
	self->panic = true;
}

static void cleanup(LV2_Handle h)
{
	free(h);
}

/* ----------------------------------------------------------------- MIDI */

static void midi3(JTBassMIDI* self, uint32_t t, uint8_t a, uint8_t b, uint8_t c)
{
	const uint8_t msg[3] = { a, b, c };
	if (!lv2_atom_forge_frame_time(&self->forge, t)) return;
	if (!lv2_atom_forge_atom(&self->forge, 3, self->midi_Event)) return;
	lv2_atom_forge_write(&self->forge, msg, 3);
}

/* The range guard also protects unexpected estimates outside the bass range. */
static inline int midi_key(const JTBassMIDI* self, int raw)
{
    const int key = raw + 12 * self->octave;
    return raw < 0 || key < 0 || key > 127 ? -1 : key;
}

static void send_key(JTBassMIDI* self, uint32_t t, int ch, int raw, uint8_t velocity)
{
    const int key = midi_key(self, raw);
    if (key < 0) return;
    const int status = velocity ? LV2_MIDI_MSG_NOTE_ON : LV2_MIDI_MSG_NOTE_OFF;
    midi3(self, t, (uint8_t)(status | ch), (uint8_t)key, velocity);
}

static void send_held(JTBassMIDI* self, uint32_t t, bool on)
{
    for (int k = 0; k < self->nolder; ++k)
        send_key(self, t, self->cur_ch, self->older[k], on ? self->older_velocity[k] : 0);
    if (self->cur_note >= 0)
        send_key(self, t, self->cur_ch, self->cur_note, on ? self->cur_velocity : 0);
}

static void note_off(JTBassMIDI* self, uint32_t t)
{
    send_held(self, t, false);
    self->nolder = 0;
    self->cur_note = -1;
}

static void set_octave(JTBassMIDI* self, int oct)
{
    if (self->octave == oct) return;
    /* End ALL old keys before any new key. Adjacent octaves in a held
       chord may overlap. Keep the attack detector, CV lock and bend intact. */
    send_held(self, 0, false);
    self->octave = oct;
    send_held(self, 0, true);
}

/* Hold is on with Hold Mode set to Stack. */
static inline bool stacking(const JTBassMIDI* self)
{
	return self->hold && self->hold_mode == HM_STACK;
}

static bool is_sounding(const JTBassMIDI* self, int note)
{
	if (note == self->cur_note) return true;
	for (int k = 0; k < self->nolder; ++k)
		if (self->older[k] == note) return true;
	return false;
}

/* Pitch bend, skipped when it moved less than ~2 cents (keeps DIN MIDI
 * from flooding). */
static void bend(JTBassMIDI* self, uint32_t t, double dev, bool force)
{
	int v = BEND_CENTER;
	int step = 1;
	if (self->bend_range > 0) {
		v = BEND_CENTER + (int)lrint(dev / self->bend_range * BEND_CENTER);
		step = (int)(2.0 * BEND_CENTER / (self->bend_range * 100.0));
		if (step < 1) step = 1;
	}
	v = clampi(v, 0, 16383);
	if (self->last_bend_ch != self->ch) self->last_bend = -1;
	if (self->last_bend >= 0 && !force && abs(v - self->last_bend) < step) return;
	if (v == self->last_bend) return;
	midi3(self, t, (uint8_t)(LV2_MIDI_MSG_BENDER | self->ch),
	      (uint8_t)(v & 0x7F), (uint8_t)((v >> 7) & 0x7F));
	self->last_bend    = v;
	self->last_bend_ch = self->ch;
}

/* Velocity from the attack level: Gate Threshold -> 1, -6 dBFS -> 127,
 * blended toward a fixed 100 by the Dynamics control. */
static uint8_t velocity(const JTBassMIDI* self, float amp)
{
	const float db = 20.0f * log10f(amp + 1e-9f);
	const float t  = clampf((db - self->thr_db) / (-6.0f - self->thr_db), 0.0f, 1.0f);
	const float v  = 100.0f + self->dyn * (1.0f + 126.0f * t - 100.0f);
	return (uint8_t)clampi((int)lrintf(v), 1, 127);
}

/* Replace whatever is sounding with the note nearest to `semi` (or, in
 * Stack mode, add it on top). */
static void start_note(JTBassMIDI* self, uint32_t t, double semi, uint8_t vel)
{
	const int base = (int)lrint(semi);
	const int note = base;

	/* Hold: playing a note that is already sounding keeps sustaining it. */
	if (self->hold && self->ch == self->cur_ch && is_sounding(self, note)) {
		self->base = base;
		self->has_base = true;
		self->hcount = 0;
		self->bq_n = 0;
		self->settle = BEND_SETTLE;
		return;
	}

	/* Stack: add the new note without ending the others. Past STACK_MAX
	 * notes the oldest is dropped. No pitch bend: it would bend the chord. */
	if (stacking(self) && self->cur_note >= 0 && self->ch == self->cur_ch) {
		self->base = base;
		self->has_base = true;
		self->hcount = 0;
		self->bq_n = 0;
		if (note < 0 || note > 127) return;
		if (self->nolder == STACK_MAX - 1) {
            send_key(self, t, self->cur_ch, self->older[0], 0);
            for (int k = 1; k < self->nolder; ++k) {
                self->older[k - 1] = self->older[k];
                self->older_velocity[k - 1] = self->older_velocity[k];
            }
			self->nolder--;
		}
		self->older_velocity[self->nolder] = self->cur_velocity;
		self->older[self->nolder++] = self->cur_note;
		send_key(self, t, self->ch, note, vel);
		self->cur_note = note;
		self->cur_velocity = vel;
		return;
	}

	note_off(self, t);
	self->base = base;
	self->has_base = true;
	self->hcount = 0;
	self->bq_n = 0;
	self->settle = BEND_SETTLE;
	if (note < 0 || note > 127) return;

	/* Start in tune: the first readings of a note run a little flat, so the
	 * bend starts centred and only follows once they have settled. */
	bend(self, t, 0.0, true);
	send_key(self, t, self->ch, note, vel);
	self->cur_note      = note;
	self->cur_ch        = self->ch;
	self->cur_velocity  = vel;
}

/*
 * Handle one pitch estimate (fractional MIDI note) at frame t.
 *
 * A new note needs three consecutive clear estimates that agree, so a
 * stray reading never reaches the synth. Without a new pluck, a pitch change
 * becomes a new note when it is abrupt (hammer-on, pull-off), or when it
 * drifts past the bend range (or past half a semitone with bends off), and
 * likewise needs three agreeing readings. Smaller, gradual changes become
 * pitch bend.
 *
 * `dip` is the YIN confidence (lower is cleaner). Once a note is sounding,
 * shaky readings (dip > 0.2) and readings from a string that is being
 * damped are ignored: that is where fret noise and the open string sneak in
 * when a finger lifts off.
 */
static void on_estimate(JTBassMIDI* self, double semi, float dip, uint32_t t)
{
	/* Latch mode: while Hold keeps a note, nothing the strings do changes
	 * it (no new notes, no bends) until Release. */
	if (self->hold && self->hold_mode == HM_LATCH && self->cur_note >= 0) {
		self->awaiting = false;
		self->cand_active = false;
		return;
	}
	if (!self->awaiting && self->decaying) {
		self->bq_n = 0; /* the string is being damped: drop held-back bends */
		return;
	}
	if (self->awaiting) {
		/* Low notes still read a little flat for the first few ms, so only
		 * clear dips count, and three in a row must agree: within 0.12
		 * semitone (rock steady, even if the bass is out of tune), or within
		 * 0.3 and close to a semitone (not halfway between two notes). */
		self->prev = semi;
		self->have_prev = true;
		if (dip > YIN_THRESH) {
			self->nstart = 0;
			return;
		}
		self->start_est[self->nstart % 3] = semi;
		self->start_dip[self->nstart % 3] = dip;
		self->nstart++;
		if (self->nstart >= 3) {
			const double a = self->start_est[0], b = self->start_est[1], c = self->start_est[2];
			const double lo = fmin(a, fmin(b, c)), hi = fmax(a, fmax(b, c));
			const double avg = (a + b + c) / 3.0;
			const double off = fabs(avg - (double)lrint(avg));
			if (hi - lo < 0.12 || (hi - lo < 0.3 && off < 0.25)) {
				self->awaiting = false;
				self->cand_active = false;
				self->dip_ref = fmaxf(0.002f, fmaxf(self->start_dip[0],
				                      fmaxf(self->start_dip[1], self->start_dip[2])));
				start_note(self, t, avg, velocity(self, self->peak));
			}
		}
		return;
	}
	if (!self->has_base) {
		self->prev = semi;
		return;
	}

	/* Changes are measured against the sounding note, not the previous
	 * reading: after a one-off outlier, coming back to the sounding note is
	 * not a jump (that used to restart the same note). */
	/* No bends while stacking, so pitch changes are quantised as if Bend
	 * Range were Off. */
	const int    R      = stacking(self) ? 0 : self->bend_range;
	const double dev    = semi - self->base;
	const bool   moved  = lrint(semi) != self->base;
	const bool   jump   = moved && fabs(semi - self->prev) > 0.75;
	const bool   far    = moved && (R == 0 ? fabs(dev) > 0.6 : fabs(dev) > R + 0.5);
	/* Only clear readings update prev, so a jump is measured from the last
	 * clean reading of the old note to the first clean one of the new note,
	 * however many unclear readings came in between. */
	if (dip < YIN_THRESH) self->prev = semi;

	/* A change (hammer-on, pull-off, slide, or a pluck too soft to be
	 * detected as one) needs CAND_N clear readings in a row (~16 ms) that
	 * agree within 0.3 semitone and sit near a semitone. Readings taken
	 * while the pitch moves between two notes, or while the next finger
	 * touches the string before a damp, keep drifting and never pass.
	 * Coming back to the sounding note cancels it. */
	if (self->cand_active || jump || far) {
		if (dip >= YIN_THRESH) {
			self->cand_active = false;
			return;
		}
		if (moved) {
			if (!self->cand_active) self->ncand = 0;
			self->cand_active = true;
			self->cand_est[self->ncand % CAND_N] = semi;
			self->cand_dip[self->ncand % CAND_N] = dip;
			self->ncand++;
			if (self->ncand >= CAND_N) {
				double lo = 1e9, hi = -1e9, sum = 0.0;
				float  dmax = 0.002f;
				for (int k = 0; k < CAND_N; ++k) {
					lo = fmin(lo, self->cand_est[k]);
					hi = fmax(hi, self->cand_est[k]);
					sum += self->cand_est[k];
					dmax = fmaxf(dmax, self->cand_dip[k]);
				}
				const double avg = sum / CAND_N;
				if (hi - lo < 0.3 && fabs(avg - (double)lrint(avg)) < 0.3 &&
				    lrint(avg) != self->base) {
					self->cand_active = false;
					self->dip_ref = dmax;
					start_note(self, t, avg, velocity(self, self->env_amp));
				}
			}
			return;
		}
		self->cand_active = false;
	}

	/* Bends: each note learns its typical dip (cleanness), and readings
	 * much less clean than that are ignored. When the next finger touches
	 * the string, ~30 ms before the pluck and before the level drops, the
	 * dip jumps 10x and the pitch slides 0.3-0.8 semitone. A noisy pickup
	 * just has a higher typical dip. */
	if (dip > 0.2f || dip > 3.0f * self->dip_ref + 0.004f) return;
	self->dip_ref += 0.2f * (dip - self->dip_ref);
	self->hist[self->hidx] = semi;
	self->hidx = (self->hidx + 1) % 3;
	if (self->hcount < 3) self->hcount++;
	if (R > 0 && self->cur_note >= 0) {
		const double m = self->hcount >= 3
			? median3(self->hist[0], self->hist[1], self->hist[2]) : semi;
		if (self->settle > 0) {
			self->settle--;
			return;
		}
		/* Hold each bend back by BEND_DELAY readings. In the last ~10 ms
		 * before a damp the readings drift sharp; when the damp is spotted
		 * the queue is dropped, so that drift never reaches the synth. */
		if (self->bq_n == BEND_DELAY) {
			bend(self, t, self->bq[self->bq_head], false);
			self->bq_head = (self->bq_head + 1) % BEND_DELAY;
			self->bq_n--;
		}
		self->bq[(self->bq_head + self->bq_n) % BEND_DELAY] = m - self->base;
		self->bq_n++;
	}
}

/* ------------------------------------------------------------------ DSP */

/*
 * YIN period estimate over the most recent decimated samples (JTBassSynth's
 * tracker, with the reference window moved to the newest audio). Only
 * samples since the last onset are used, so the lag range grows as the note
 * rings: G-string notes resolve in ~28 ms, low E in ~44 ms.
 * Taking the first CMND dip under the threshold (not the deepest) avoids the
 * octave-low errors that the 2nd/3rd harmonics of a low string provoke.
 * Returns the period in decimated samples, or 0 if not confident yet.
 */
/* Independent lags in SIMD lanes keep the original j-order and each
 * per-lag accumulator. No fast-math, reciprocal estimates or decimation
 * changes. x is the 1024-element scratch space. At 48 kHz we use <= 314
 * entries incl. 7 padding floats. Padded result lanes are never selected. */
#if defined(__aarch64__)
typedef float32x4_t Quad;
#define muladd(sum,v) vaddq_f32(sum,vmulq_f32(v,v))
#define absolute(v) vabsq_f32(v)
#elif defined(__SSE2__)
#include <emmintrin.h>
typedef __m128 Quad;
#define muladd(sum,v) _mm_add_ps(sum,_mm_mul_ps(v,v))
#define absolute(v) _mm_andnot_ps(_mm_set1_ps(-0.0f),v)
#endif
#if defined(__aarch64__) || defined(__SSE2__)
static inline Quad read4(const float* x){
#if defined(__aarch64__)
    return vld1q_f32(x);
#else
    Quad v; memcpy(&v,x,sizeof v); return v;
#endif
}
static inline void yin8(float* result,const float* x,int t,int w) {
    Quad a={0},b={0};
    for(int j=0;j<w;j++) {
        Quad v={x[j],x[j],x[j],x[j]};
        Quad u=v-read4(x+j+t), z=v-read4(x+j+t+4);
        a=muladd(a,u); b=muladd(b,z);
    }
    memcpy(result,&a,sizeof a); memcpy(result+4,&b,sizeof b);
}
static inline void adf8(float* result,const float* x,int t,int w) {
    Quad a={0},b={0},sa={0},sb={0};
    for(int j=0;j<w;j++) {
        Quad v={x[j],x[j],x[j],x[j]};
        Quad u=read4(x+j+t),z=read4(x+j+t+4);
        a+=absolute(v-u); b+=absolute(v-z);
        sa+=absolute(v)+absolute(u); sb+=absolute(v)+absolute(z);
    }
    a=a/(sa+1e-12f); b=b/(sb+1e-12f);
    memcpy(result,&a,sizeof a); memcpy(result+4,&b,sizeof b);
}
#else
static inline void yin8(float* r,const float* x,int t,int w){
    for(int k=0;k<8;k++){float a=0;
        for(int j=0;j<w;j++){float e=x[j]-x[j+t+k];a+=e*e;} r[k]=a;}
}
static inline void adf8(float* r,const float* x,int t,int w){
    for(int k=0;k<8;k++){float a=0,b=0;
        for(int j=0;j<w;j++){a+=fabsf(x[j]-x[j+t+k]);b+=fabsf(x[j])+fabsf(x[j+t+k]);}
        r[k]=a/(b+1e-12f);}
}
#endif

/* Keep the same per-lag addition order. The 6 ms YIN window is a
 * prefix of the 15 ms window at this hop. Cache only lanes for which
 * the complete input was loaded. The scratch area belongs to one instance.
 * The last group's unused lanes fit in the 1024-element padded arrays. */
#if defined(__aarch64__) || defined(__SSE2__)
static inline void yin16(float* r,const float* x,int t,int w,int cut,float* prefix){
    Quad a={0},b={0},c={0},d={0};
    for(int part=0;part<2;part++){
        const int stop=part?w:cut;
        for(int j=part?cut:0;j<stop;j++){
#if defined(__aarch64__)
            Quad v=vld1q_dup_f32(x+j);
#else
            Quad v={x[j],x[j],x[j],x[j]};
#endif
            const float* p=x+j+t;
            Quad u=v-read4(p),y=v-read4(p+4),z=v-read4(p+8),q=v-read4(p+12);
            a=muladd(a,u); b=muladd(b,y); c=muladd(c,z); d=muladd(d,q);
        }
        if(!part && !cut)continue;
        float* dest=part?r:prefix;
#if defined(__aarch64__)
        vst1q_f32(dest,a); vst1q_f32(dest+4,b);
        vst1q_f32(dest+8,c); vst1q_f32(dest+12,d);
#else
        memcpy(dest,&a,sizeof a); memcpy(dest+4,&b,sizeof b);
        memcpy(dest+8,&c,sizeof c); memcpy(dest+12,&d,sizeof d);
#endif
    }
}
#else
static inline void yin16(float* r,const float* x,int t,int w,int cut,float* prefix){
    if(cut){yin8(prefix,x,t,cut);yin8(prefix+8,x,t+8,cut);}
    yin8(r,x,t,w);yin8(r+8,x,t+8,w);
}
#endif
static double yin_estimate(JTBassMIDI* self, float* dip, bool short_window)
{
	const int W = self->yin_w;
    if(!short_window)self->short_end=0;
    const int cut=(!short_window && self->awaiting && (self->live.hard || self->live.waiting))
            ? (int)lrint(.006*self->fs_d) : 0;
	int tmax = self->yin_tmax;
	const int avail = (int)self->yavail - W - 2;
	if (avail < tmax) tmax = avail;
	if (tmax < self->yin_tmin + 2) return 0.0;

	/* Newest sample first: x[0..W) is the most recent audio and x[j + t] is
	 * t samples earlier. With oldest-first order the reference window stayed
	 * pinned to the attack transient until the lag range filled (~50 ms),
	 * which made the first readings of a note shaky and flat. */
	const int span = W + tmax + 2;
	float* x = self->yx;
	for (int j = 0; j < span; ++j)
		x[j] = self->ybuf[(self->ywr - 1u - (uint32_t)j) & (YIN_BUF - 1)];

	/* cumulative-mean-normalised difference function, lags 1..tmax+1 */
	float* d = self->yd;
	float run = 0.0f;
	d[0] = 1.0f;
    int best = 0;
    for (int first=1; first<=tmax+1 && !best; first+=16) {
        float fresh[16];
        const float* sums=self->short_sum+first;
        if(!short_window || first+15>self->short_end) {
            yin16(fresh,x,first,W,cut,self->short_sum+first);
            if(cut && first+15<=tmax+1)self->short_end=first+15;
            sums=fresh;
        }
        for (int k=0; k<16 && first+k<=tmax+1; ++k) {
            const int t=first+k;
            const float acc=sums[k];
            run += acc;
            d[t]=run>1e-20f ? acc*(float)t/run : 1.0f;
            /* The first threshold dip is final once it stops descending.
               Keep both neighbors for the original parabolic refinement. */
            if (t>self->yin_tmin && d[t-1]<YIN_THRESH && d[t]>=d[t-1]) {
                best=t-1;
                break;
            }
        }
    }
	if (!best) {
		/* no clear dip: accept the global minimum only if it is decent */
		float m = 0.3f;
		for (int t = self->yin_tmin; t <= tmax; ++t)
			if (d[t] < m && d[t] <= d[t - 1] && d[t] <= d[t + 1]) { m = d[t]; best = t; }
	}
	if (!best || best > tmax) return 0.0; /* still descending: wait for data */

	const float a = d[best - 1], b = d[best], c = d[best + 1];
	const float den = a - 2.0f * b + c;
	*dip = b;
	double off = den > 1e-9f ? 0.5 * (a - c) / den : 0.0;
	if (off > 0.5) off = 0.5;
	if (off < -0.5) off = -0.5;
	return best + off;
}

// JT Live. The audio and envelopes remain sample synchronous. The initial
// MIDI key and the continuous pitch have separate acceptance paths.
static float option(const JTBassMIDI* s,int port,float def,float lo,float hi) {
    const float* p=(const float*)s->port[port];
    return p && isfinite(*p) ? clampf(*p,lo,hi) : def;
}
static void remember(LiveCV* c,float key) {
    if(c->written<96){
        c->evidence[c->written].key=key;
        c->evidence[c->written++].age=c->age;
    }
}
static float middle(float* a,int n){
    for(int i=1;i<n;i++){
        float k=a[i];int j=i;
        while(j && a[j-1]>k){a[j]=a[j-1];--j;}
        a[j]=k;
    }
    return .5f*(a[(n-1)/2]+a[n/2]);
}
// Largest possible correction for a premature ADF lock.
#define PREDICT_LIMIT 1.70f
static float forecast(const JTBassMIDI* s) {
    const LiveCV* c=&s->live;
    float past[96],now[96];int np=0,nn=0;
    for(int i=0;i<c->written;i++){
        double dt=(c->age-c->evidence[i].age)/s->fs;
        float p=c->evidence[i].key;
        if(fabsf(p-c->first)>.90f)continue;
        if(dt<=.007)now[nn++]=p;
        if(dt>=.012 && dt<=.026)past[np++]=p;
    }
    // When less than one period plus a YIN window was available, the
    // initial ADF can be a whole semitone sharp. Prefer fresh YIN evidence.
    if(c->premature && c->hist_n>=3){
        float fallback=(float)median3(c->history[0],c->history[1],c->history[2]);
        if(fabsf(fallback-c->first)>.38f && fabsf(fallback-c->first)<PREDICT_LIMIT)return fallback;
    }
    if(nn<2)return c->first;
    float head=middle(now,nn),old=np>=2?middle(past,np):c->first;
    return head+clampf(.7f*(head-old),-.20f,.10f);
}
static void send_first(JTBassMIDI* s,uint32_t frame,float p) {
    LiveCV* c=&s->live;
    c->waiting=0;
    s->awaiting=false;s->cand_active=false;
    s->have_prev=true;s->prev=p;
    s->dip_ref=.06f;
    if(s->comparing){
        // Decide once for both CV and MIDI, including Predict if enabled.
        // Keep the sounding key and its bend on a matching re-pluck.
        s->comparing=false;
        const int key=(int)lrintf(p);
        if(key!=lrintf(s->tie_key)){
            // Legato changes the CV pitch without resetting the arp. MIDI
            // still needs the replacement key in start_note below.
            if(!s->legato){
                c->pulse=s->pulse_len;
                s->new_attack=true;
            }
        }else if(s->cur_ch==s->ch && s->cur_note==key){
            s->hcount=s->bq_n=0;
            s->settle=BEND_SETTLE;
            return;
        }
    }
    if(s->hold && s->hold_mode==HM_LATCH && s->cur_note>=0)return;
    start_note(s,frame,p,velocity(s,s->peak));
}
// Goertzel power for one partial, evaluated only on a possible octave
// change. Both windows use the same coefficient and number of samples.
typedef struct { float last,older; } Partial;
static inline void add_partial(Partial* bin,float coeff,float x){
    float next=x+coeff*bin->last-bin->older;
    bin->older=bin->last;
    bin->last=next;
}
static inline float partial_power(Partial bin,float coeff){
    return bin.last*bin.last+bin.older*bin.older-coeff*bin.last*bin.older;
}

typedef enum { UNCHANGED, LOWER_STRING, UPPER_STRING } OctaveChange;

// An unmuted lower string can keep YIN at the common period even after
// the upper string takes over. Split one lower cycle into its two halves.
// Their difference contains odd partials, their sum the upper octave.
// 'age' is in decimated samples. The older cycle ends before the attack.
static OctaveChange octave_change(const JTBassMIDI* s,float lower,int age){
    int half=(int)lrintf((s->fs_d/880)*exp2f((69-lower)/12));
    if(half<8 || 2*half>age)return UNCHANGED;
    int offset=age+(int)(.005*s->fs_d);
    offset=(offset+2*half-1)/(2*half)*(2*half);
    if(offset+2*half>YIN_BUF)return UNCHANGED;

    // Require growth of the upper string's third partial too. Its
    // fundamental alone can be loud on a repeated lower note.
    float coeff=2.f*cosf((float)(6*JTBM_PI)/half);
    Partial now={0},past={0};
    float odd=0,even=0,old_odd=0,old_even=0;
    for(int k=1;k<=half;k++){
        unsigned j=s->ywr-k;
        float a=s->ybuf[j&(YIN_BUF-1)], b=s->ybuf[(j-half)&(YIN_BUF-1)];
        float x=s->ybuf[(j-offset)&(YIN_BUF-1)], y=s->ybuf[(j-offset-half)&(YIN_BUF-1)];
        add_partial(&now,coeff,a+b);
        add_partial(&past,coeff,x+y);
        odd+=(a-b)*(a-b); even+=(a+b)*(a+b);
        old_odd+=(x-y)*(x-y); old_even+=(x+y)*(x+y);
    }
    if(odd>2.5f*old_odd && odd>.20f*even)return LOWER_STRING;
    float high=partial_power(now,coeff)*(2.f/half);
    float old_high=partial_power(past,coeff)*(2.f/half);
    // A re-articulated low string can bring back the even harmonics
    // without reducing the still prominent odd partials.
    bool distinct=even>3.f*odd || high>.60f*odd ||
                  (odd<.5f*old_odd && even>2.f*odd);
    if(distinct && odd<2.1f*old_odd && even>1.9f*odd && even>.25f*old_even &&
       high>.12f*odd && high>.025f*even && high>2.f*old_high)return UPPER_STRING;
    return UNCHANGED;
}

// A genuine legato change can lack a trigger. Compare energy at the
// proposed frequency with the same band 65 ms earlier. Use whole cycles
// covering the old period so the lower fundamental cancels at its octave.
static bool new_partial(const JTBassMIDI* s,float period,float jump){
    int cycles=2;
    if(jump>21.f)cycles=4;
    else if(jump>16.f || (jump>0 && jump<9.f))cycles=3;
    int n=(int)lrintf(period*cycles), offset=(int)(.065*s->fs_d);
    if(n<8 || n+offset>(int)s->yavail)return false;
    float coeff=2.f*cosf((float)(2*JTBM_PI)/period);
    Partial now={0},past={0};
    float energy=0;
    for(int k=1;k<=n;k++){
        unsigned j=s->ywr-k;
        float a=s->ybuf[j&(YIN_BUF-1)];
        add_partial(&now,coeff,a);
        add_partial(&past,coeff,s->ybuf[(j-offset)&(YIN_BUF-1)]);
        energy+=a*a;
    }
    // At least 30% of total power, growing by 3 dB or more.
    float power=partial_power(now,coeff);
    return power>.15f*energy*n && power>2.f*partial_power(past,coeff);
}

// A fading fundamental can leave a near-perfect match at a shorter
// period. Keep that estimate out of CV, MIDI and the repluck lag alike.
// Cache the comparison for this run of similar estimates.
static bool hold_pitch(JTBassMIDI* s,float p,float period,float dip){
    LiveCV* c=&s->live;
    float jump=p-c->goal;
    if(fabsf(jump)<1.5f || c->stale>.012*s->fs)c->checked=0;
    if(fabsf(jump)<=2.f || fabsf(p-c->upper)<=.8f ||
       c->age<=(jump<0 ? .145 : .080)*s->fs || s->env_amp>=.65f*s->peak ||
       s->env_fast>=1.25f*s->env_ref)return false;

    bool late=c->age>.35*s->fs;
    float tolerance=late?1.8f:.85f;
    bool harmonic=fabsf(fabsf(jump)-7.02f)<.70f || fabsf(fabsf(jump)-12.f)<tolerance ||
                  fabsf(jump-19.02f)<tolerance || fabsf(jump-24.f)<tolerance;
    // A clear remaining partial is still evidence that the note is
    // ringing. A weak, ambiguous tail must still time out normally.
    if(s->decaying)return jump>10.f && harmonic && dip<.08f;
    if(!harmonic && !(late && dip>.04f))return false;
    if(fabsf(p-c->checked)<=.55f)return !c->confirmed;
    c->checked=0;
    bool lower=jump<-10 && dip<YIN_THRESH &&
               octave_change(s,p,(int)(.045*s->fs_d))==LOWER_STRING;
    if(!lower && dip>=.035f)return true;
    c->checked=p;
    c->confirmed=lower || new_partial(s,period,jump);
    return !c->confirmed;
}

static void lock_cv(JTBassMIDI* s,uint32_t frame,float p){
    LiveCV* c=&s->live;
    if(c->locked || !s->gate || s->damped || !s->awaiting || !isfinite(p) || p<20 || p>96)return;
    if(c->previous && c->age<.110*s->fs){
        // The last lock can also be the lower string's third partial.
        float delta=c->previous-p;
        if((fabsf(delta)<.80f || fabsf(delta-19.02f)<.80f) &&
           octave_change(s,p,s->yavail)==UPPER_STRING){
            p+=12.f;
            c->upper=p;
        }else if(fabsf(delta+12.f)<.80f &&
                 octave_change(s,p-12.f,s->yavail)==UPPER_STRING){
            c->upper=p;
        }
    }
    c->locked=true;c->goal=c->current=c->first=p;c->stale=0;
    // Predict can correct an early pitch by up to 1.70 semitones.
    // Outside that range plus half a semitone, a tie is impossible.
    // Give Helm the new pitch and attack now, without delaying it for
    // MIDI confirmation. Keep comparing close notes until send_first.
    if(s->comparing && fabsf(p-roundf(s->tie_key))>PREDICT_LIMIT+.5f){
        s->comparing=false;
        if(!s->legato){
            s->new_attack=true;
            c->pulse=s->pulse_len;
        }
    }else if(s->sync&&!s->comparing)c->pulse=s->pulse_len;
    c->premature=c->have_adf && (c->age/s->fs < .016 + exp2((69.-p)/12.)/440.);
    if(s->predict && (c->premature || fabsf(p-roundf(p))>=.30f))c->waiting=(int)lrint(.026*s->fs);
    else send_first(s,frame,p);
}
static float three(float* data,int* count,float p,float limit,bool yin){
    data[(*count)++%3]=p;
    if(*count<3)return 0;
    float spread=fmaxf(data[0],fmaxf(data[1],data[2]))-fminf(data[0],fminf(data[1],data[2]));
    float avg=(data[0]+data[1]+data[2])/3;
    return (spread<limit || (yin && spread<.3f && fabsf(avg-roundf(avg))<.25f))?avg:0;
}
// Normalized absolute difference over 7 ms, approximately 1 ms steps.
// Three successive low-note matches or three stricter full-range matches.
static void adf_step(JTBassMIDI* s,uint32_t frame){
    LiveCV* c=&s->live;
    int w=(int)lrint(.007*s->fs_d),lo=(int)ceil(s->fs_d/360),hi=s->yin_tmax;
    if((int)s->yavail<w+lo+3)return;
    if(hi>(int)s->yavail-w-1)hi=(int)s->yavail-w-1;
    float* x=s->yx;float* d=s->yd;
    for(int j=0;j<w+hi+1;j++)x[j]=c->hp[(s->ywr-1u-j)&(YIN_BUF-1)];
    for(int t=lo-1;t<=hi+1;t+=8)adf8(d+t,x,t,w);
    int b=0;
    for(int t=lo;t<=hi;t++)
        if(d[t]<d[t-1] && d[t]<=d[t+1] && (!b||d[t]<d[b]*.86f))b=t;
    if(!b||d[b]>.26f){c->a_n=c->s_n=0;return;}
    float den=d[b-1]-2*d[b]+d[b+1];
    float lag=b+(den>1e-9f?clampf(.5f*(d[b-1]-d[b+1])/den,-.5f,.5f):0);
    float p=69+12*log2f((float)s->fs_d/(440*lag));
    remember(c,p);
    float low=0,strict=0;
    if(d[b]<=.22f&&p<34)low=three(c->adf,&c->a_n,p,.25f,false);else c->a_n=0;
    if(d[b]<=.13f)strict=three(c->strict,&c->s_n,p,.16f,false);else c->s_n=0;
    if(!c->have_adf && (low||strict)){c->have_adf=true;c->adf_first=low?low:strict;}
    if(c->classified&&!c->hard&&c->have_adf)lock_cv(s,frame,c->adf_first);
}
static void pitch_frame(JTBassMIDI* s,uint32_t frame,double period,float dip){
    LiveCV* c=&s->live;
    float p=period>0?(float)(69+12*log2(s->fs_d/period/440)):0;
    // A break in periodicity can separate two notes without a trigger.
    // Recheck the common period then, including the return to the low string.
    if(c->locked && p>0){
        bool resumed=c->stale>.012*s->fs && dip<=.16f && !s->decaying;
        if(c->upper && fabsf(p+12.f-c->upper)<.80f){
            if(resumed && c->age>.120*s->fs &&
               octave_change(s,p,(int)(.045*s->fs_d))==LOWER_STRING)c->upper=0;
            else p+=12.f;
        }else if(!c->upper && !c->waiting && resumed && c->age>.10*s->fs &&
                 fabsf(p-c->goal)<.7f && octave_change(s,p,(int)(.045*s->fs_d))==UPPER_STRING){
            p+=12.f;
            c->upper=p;
        }
    }
    if(!c->locked || c->waiting){
        if(!s->awaiting)return;
        if(p>0&&dip<=.15f)remember(c,p);
        if(c->hard || c->waiting){
            int window=s->yin_w;
            s->yin_w=(int)lrint(.006*s->fs_d);
            float sd=1;
            double shortp=yin_estimate(s,&sd,true);
            s->yin_w=window;
            float q=shortp>0?(float)(69+12*log2(s->fs_d/shortp/440)):0;
            if(q>0&&sd<=.15f)remember(c,q);
            if(c->waiting){
                if(p>0&&dip<=.12f){
                    c->history[c->hist_n++%3]=p;
                    if(c->hist_n>=3){
                        float key=(float)median3(c->history[0],c->history[1],c->history[2]);
                        if(fabsf(key-c->goal)<1.7f)c->goal=key;
                    }
                }
                return;
            }
            if(p>0&&q>0&&dip<=.10f&&sd<=.10f){
                int j=2*(c->pairs++%4);c->pair[j]=p;c->pair[j+1]=q;
                if(c->pairs>=2 && p>=41.5f && dip<.055f && sd<.055f) {
                    int prev=(j+6)%8;
                    if(fabsf(q-p)<.10f&&fabsf(c->pair[prev]-p)<.09f&&
                       fabsf(c->pair[prev+1]-p)<.11f)
                        lock_cv(s,frame,.5f*(p+c->pair[prev]));
                }
                if(c->pairs>=4){
                    float hi=0,lo=200,sum=0;
                    for(int i=0;i<8;i++){lo=fminf(lo,c->pair[i]);hi=fmaxf(hi,c->pair[i]);if(!(i&1))sum+=c->pair[i];}
                    if(hi-lo<=.15f)lock_cv(s,frame,.25f*sum);
                }
            }else c->pairs=0;
            if(c->age>=.078*s->fs){
                if(p>0&&dip<=.10f){
                    if(c->late>0&&fabsf(p-c->late)<.18f)lock_cv(s,frame,.5f*(p+c->late));
                    c->late=p;
                }else c->late=0;
            }
        }else{
            if(p>0&&dip<=YIN_THRESH){
                const float v=three(c->y,&c->y_n,p,.12f,true);
                if(v&&!c->have_yin){c->have_yin=true;c->yin_first=v;}
            }else c->y_n=0;
            if(c->classified && c->have_yin)lock_cv(s,frame,c->yin_first);
        }
        // Unusual, weak or noisy notes can still settle after a long attack.
        if(!c->locked&&c->age>.120*s->fs&&p>0&&dip<=.15f){
            float v=three(c->y,&c->y_n,p,.17f,false);
            if(v)lock_cv(s,frame,v);
        }
        return;
    }
    if(p<=0)return;
    if(hold_pitch(s,p,(float)period,dip)){
        if(dip<=.16f)c->stale=0;
        if(s->decaying)s->bq_n=0;
        s->cand_active=false;
        return;
    }
    if(!s->decaying&&dip<=.16f){
        // Do not chase an isolated octave error. Slew only between confirmed estimates.
        c->history[c->hist_n%3]=p;
        if(++c->hist_n==30000)c->hist_n=3;
        float target=c->hist_n>=3?(float)median3(c->history[0],c->history[1],c->history[2]):p;
        if(fabsf(target-c->goal)<1.5f || fabsf(target-c->jump)<.35f)c->goal=target;
        if(c->upper && fabsf(c->goal-c->upper)>1.5f && fabsf(c->goal+12.f-c->upper)>.80f)
            c->upper=0;
        c->jump=target;c->stale=0;
    }
    on_estimate(s,p,dip,frame);
}

/* A new pluck: analyse only the new note. The previous note keeps sounding
 * until the new pitch is confirmed, so legato patches don't gap. */
static void trigger(JTBassMIDI* self)
{
    // A retry after losing the period still has the ringing string in
    // the analysis buffer. Only a closed gate breaks that continuity.
    float previous=self->live.first;
    memset(&self->live,0,sizeof(self->live));
    self->live.previous=previous;
    self->pluck.remaining=0;
    self->live.pulse=self->sync?0:self->pulse_len;
    self->live.next_adf=(int)(lrint(.007*self->fs_d)+ceil(self->fs_d/360)+3);
    self->since_trig = 0.0;
	self->yavail = 0;
	self->hop_count = 0;
	self->awaiting = true;
	self->nstart = 0;
	self->have_prev = false;
	self->cand_active = false;
	self->peak = self->env_amp;
	self->slow_max = self->env_slow;
	self->attack_done = false;
	self->decaying = false;
	self->damped = false;
	self->off_pending = false; /* a pluck within the grace period keeps the note */
}

// Only plucks are candidates for Tie. Channel changes and loss-of-lock
// retries have their own semantics. Trigger timing for a first note is
// unchanged, including Sync. A new pitch on a repeat must wait for lock.
static inline void pluck_attack(JTBassMIDI* self)
{
    trigger(self);
    self->tie_quiet=0;
    self->comparing=self->tie_key>0;
    self->new_attack=!self->comparing;
    if(self->comparing){
        self->live.pulse=0;
        // Bound the wait for weak or unpitched attacks. A pending
        // Predict confirmation may finish after this search window.
        self->tie_left=(int)(.130*self->fs);
    }
}

#ifdef HELM_BASS_WEB
/* One tracker per web worker. The bridge limits each block to 256 samples. */
float web_jt_thru[256];
#endif

// MOD sends time:beatsPerMinute. The browser supplies Helm's effective
// Rhythm clock here. Division values are whole-note fractions, not beats.
static int gap_samples(const JTBassMIDI* self, float host_bpm) {
    const int division=(int)lrintf(option(self,P_GAP_SYNC,0,0,4));
    double ms=option(self,P_GAP_MS,200,20,1000);
    if(division){
        const double bpm=host_bpm>0 ? host_bpm : 120.;
        ms=15000.*(1 << (division-1))/bpm;
    }
    return (int)lrint(.001*self->fs*ms);
}

static void run(LV2_Handle h, uint32_t n)
{
	JTBassMIDI* self = (JTBassMIDI*)h;
	const double fs = self->fs;

#ifdef JTBM_HAVE_SSE
	const unsigned int csr = _mm_getcsr();
	_mm_setcsr(csr | 0x8040); /* FTZ | DAZ */
#elif defined(__aarch64__)
	uint64_t fpcr;
	__asm__ volatile("mrs %0, fpcr" : "=r"(fpcr));
	__asm__ volatile("msr fpcr, %0" : : "r"(fpcr | (1u << 24))); /* FZ */
#endif

	const float*       in  = (const float*)self->port[P_IN];
	float*             out = (float*)self->port[P_OUT];
	LV2_Atom_Sequence* seq = (LV2_Atom_Sequence*)self->port[P_MIDI_OUT];

	lv2_atom_forge_set_buffer(&self->forge, (uint8_t*)seq, seq->atom.size);
	lv2_atom_forge_sequence_head(&self->forge, &self->seq_frame, 0);

    float* pitch_cv=self->port[P_PITCH_CV];
    float* env_cv=self->port[P_ENV_CV];
    float* trig_cv=self->port[P_TRIG_CV];
    float* synth_cv=self->port[P_SYNTH_FADE];
    const float gain=option(self,P_ENV_GAIN,2.5f,.1f,10.f);
    const float slew=1-coef_ms(option(self,P_SLEW,2,0,20),fs);
    self->pulse_len=(int)lrint(.001*fs*option(self,P_PULSE,5,1,25));
    self->sync=option(self,P_SYNC,0,0,1)>.5f;
    self->predict=option(self,P_PREDICT,1,0,1)>.5f;
    const float* host=self->port[P_HOST_BPM];
    const float host_bpm=host && *host>=20 && *host<=300 ? *host : 0.f;
    if(self->port[P_LEGATO_CLOCK])*(float*)self->port[P_LEGATO_CLOCK]=host_bpm;
    const bool legato=option(self,P_LEGATO,0,0,1)>.5f;
    const bool tie=legato || option(self,P_TIE,0,0,1)>.5f;
    if(self->legato && !legato){
        // A switch back to Tie cannot leave a long hold running.
        self->tail_fade=0;
        if(!self->comparing && self->tie_left>(int)(.040*fs))
            self->tie_left=(int)(.040*fs);
    }
    self->legato=legato;
    // Finish an in-flight comparison even if automation changes the mode.
    if(!tie&&!self->comparing)self->tie_key=0;
    const bool  enabled = *(float*)self->port[P_ENABLED] > 0.5f;
	const float thru    = clampf(*(float*)self->port[P_THRU], 0.0f, 1.0f);
	const bool  hold    = *(float*)self->port[P_HOLD] > 0.5f;
	self->hold       = hold;
	self->hold_mode  = clampi((int)lrintf(*(float*)self->port[P_HOLD_MODE]), HM_NORMAL, HM_STACK);
	self->ch         = clampi((int)lrintf(*(float*)self->port[P_CHANNEL]), 1, 16) - 1;
	const int octave = (int)lrintf(option(self, P_OCTAVE, 0, -1, 2));
	self->bend_range = clampi((int)lrintf(*(float*)self->port[P_BEND]), 0, 24);
	self->thr_db     = clampf(*(float*)self->port[P_SENS], -80.0f, -10.0f);
	self->dyn        = clampf(*(float*)self->port[P_DYNAMICS], 0.0f, 1.0f);

	if (self->panic) {
		self->panic = false;
		midi3(self, 0, (uint8_t)(LV2_MIDI_MSG_CONTROLLER | self->ch), LV2_MIDI_CTL_ALL_NOTES_OFF, 0);
		bend(self, 0, 0.0, true);
	}

	/* Bypassed (MOD footswitch): release the note, pass audio through. */
	if (!enabled) {
		if (self->was_enabled) {
			note_off(self, 0);
			bend(self, 0, 0.0, true);
			reset_tracking(self);
			self->has_base = false;
			self->was_enabled = false;
            self->out_ready = false;
            thru_init(&self->fx,fs);
		}
		if (out != in) memcpy(out, in, n * sizeof(float));
#ifdef HELM_BASS_WEB
        memcpy(web_jt_thru, in, n * sizeof(float));
#endif
        if(pitch_cv)memset(pitch_cv,0,n*sizeof(float));
        if(env_cv)memset(env_cv,0,n*sizeof(float));
        if(trig_cv)memset(trig_cv,0,n*sizeof(float));
        if(synth_cv)memset(synth_cv,0,n*sizeof(float));
		lv2_atom_forge_pop(&self->forge, &self->seq_frame);
		*(float*)self->port[P_NOTE] = -1.0f;
		goto done;
	}
	self->was_enabled = true;

	/* Channel changed under a held note: release it, and
	 * replay at the new mapping once the pitch is re-confirmed. */
	if (self->cur_note >= 0 && self->ch != self->cur_ch) {
        self->comparing=false;
        self->tie_key=0;
		note_off(self, 0);
		if (self->gate) {
			trigger(self); self->live.pulse=0;
		}
	}
	/* Release button (momentary): end the held note on the press. The string
	 * may still be ringing, so ignore it until the next pluck. */
	const bool release = *(float*)self->port[P_RELEASE] > 0.5f;
	if (release && !self->release_prev) {
		note_off(self, 0);
		self->live.waiting=0;
        self->has_base    = false;
		self->awaiting    = false;
		self->cand_active = false;
	}
	self->release_prev = release;

	/* Hold switched off while a note was being held after the gate closed. */
	if (!hold && !self->gate && !self->tie_key) note_off(self, 0);
    set_octave(self, octave);
	if ((self->bend_range == 0 || stacking(self)) &&
	    self->last_bend >= 0 && self->last_bend != BEND_CENTER)
		bend(self, 0, 0.0, true);

	/* envelope coefficients (same as JTBassSynth) */
	const float fast_a = self->fast_attack,  fast_r = self->fast_release;
	const float slow_a = self->slow_attack, slow_r = self->slow_release;
	const float amp_a  = self->amp_attack,  amp_r  = self->amp_release;
	const float smooth = self->thru_step;
	const float thr_on  = powf(10.0f, self->thr_db / 20.0f);
	const float thr_off = thr_on * 0.5f;
	const double holdoff = 0.07 * fs;
    /* Keep Thru and its automation intact. Trim only the audio bus.
       Set the initial gain before the first sample, then ramp changes over 5 ms. */
    const float db=option(self,P_OUT_GAIN,0,-24,18);
    if (!self->out_ready || db!=self->out_db) {
        self->out_db=db;
        self->out_target=db==0.f?1.f:powf(10.f,db*.05f);
        if (!self->out_ready) {
            self->out_ready=true;
            self->out_scale=self->out_target;
            self->out_remaining=0;
        } else {
            self->out_remaining=(int)fmax(1.,round(fs*.005));
            self->out_delta=(self->out_target-self->out_scale)/self->out_remaining;
        }
    }
    const bool xf=option(self,P_CROSSFADE,0,0,1)>.5f;
    // Older snapshots can request 0 ms. Avoid a one-sample gain step at pitch lock.
    const double up=1./fmax(1.,round(.001*fs*option(self,P_SYNTH_IN,10,2,120)));
    const double down=1./fmax(1.,round(.001*fs*option(self,P_BASS_OUT,120,0,300)));
    const double reset=1./fmax(1.,round(.001*fs));
    const int fx_mode=(int)lrintf(option(self,P_THRU_FX,0,0,2));
    const float fx_mix=fx_mode ? .01f*option(self,P_FUZZ_MIX,60,0,100) : 0.f;
    const bool fx_run=fx_mix>0.f || self->fx.wet>0.f;
    const float response=.01f*option(self,P_REPLUCK,55,0,100);
    const int bucket=self->pluck_step;
    const float hpK=self->pluck_hp;
	const int   damp_hold_n = (int)(0.012 * fs);
	const float damp_r = self->fast_release;
	const float ref_a  = self->ref_attack, ref_r = self->ref_release;
	const double damp_min_age = 0.1 * fs;
	const int   damp_grace_n = (int)(0.04 * fs);
    const int gap_n=legato ? gap_samples(self,host_bpm) : damp_grace_n;
    const int fade_n=legato && synth_cv ?
        (int)lrint(.001*fs*option(self,P_LEGATO_FADE,150,0,2000)) : 0;
    const double tail_step=fade_n ? 1./fade_n : 0.;
    const int mute_n=(int)(.005*fs);

	for (uint32_t i = 0; i < n; ++i) {
		const float x = isfinite(in[i]) ? in[i] : 0;
		const float xh = biquad_run(&self->hp_in, x);
		const float ax = fabsf(xh);

		/* --- envelope followers ------------------------------------- */
		self->env_fast = ax + (self->env_fast - ax) * (ax > self->env_fast ? fast_a : fast_r);
		self->env_slow = ax + (self->env_slow - ax) * (ax > self->env_slow ? slow_a : slow_r);
		self->env_amp  = ax + (self->env_amp  - ax) * (ax > self->env_amp  ? amp_a  : amp_r);
		if (self->awaiting && self->env_amp > self->peak) self->peak = self->env_amp;

		/* Damping envelope: hold each peak for 12 ms (longer than half a
		 * cycle of low B, so it doesn't ripple), then fall with 12 ms. */
		if (ax >= self->env_damp) {
			self->env_damp  = ax;
			self->damp_hold = damp_hold_n;
		} else if (self->damp_hold > 0) {
			self->damp_hold--;
		} else {
			self->env_damp *= damp_r;
		}
		self->env_ref = self->env_damp + (self->env_ref - self->env_damp) *
		                (self->env_damp > self->env_ref ? ref_a : ref_r);

		/* Attack phase ends once the slow envelope has dropped 1 dB below
		 * its peak. A light, slowly building pluck stays in its attack. */
		if (self->env_slow > self->slow_max) self->slow_max = self->env_slow;
		else if (self->env_slow < 0.89f * self->slow_max) self->attack_done = true;

		/* A ringing string decays at a few tens of dB per second, which
		 * keeps env_damp within ~3-7 dB of env_ref. Lifting a finger off a
		 * fret drops it far faster. Below -6 dB, pitch readings are ignored.
		 * (They only steer the pitch, so a fast natural decay that trips this
		 * just holds the pitch it already has.) */
		if (self->damped && self->env_damp < self->trough) self->trough = self->env_damp;
		self->decaying = self->gate && self->attack_done &&
		                 self->env_damp < 0.5f * self->env_ref;

		/* --- gate & note-onset detection ----------------------------- */
		self->since_trig += 1.0;
        bool fresh=struck(&self->pluck,x,xh,hpK,bucket,thr_on,response,
             self->gate && self->since_trig>holdoff && !self->awaiting &&
             (self->live.locked||self->damped),self->live.locked?self->live.current:0,
             self->ybuf,self->ywr,self->fs_d);
        // The slow peak hold can miss a short finger mute or let a low
        // string drift sharp as it stops. Require five quiet ms to reject
        // ordinary zero crossings, then re-analyse on the next rise.
        const bool quiet=tie && self->tie_quiet>=mute_n;
        if(!tie || !self->gate)self->tie_quiet=0;
        else if(quiet){
            // Inside the grace period even a soft return can preserve
            // the voice. Once it ends, require a distinct new attack.
            const float rise=self->tie_key>0 ? .025f : .2f;
            if(fabsf(x)>fmaxf(1.5f*thr_on,rise*self->env_amp))fresh=true;
        }else if(self->tie_key>0 && self->since_trig>holdoff &&
                 !self->awaiting && !self->damped &&
                 fabsf(x)<fmaxf(thr_on*.5f,.018f*self->env_amp)){
            ++self->tie_quiet;
        }else self->tie_quiet=0;
		if (!self->gate && self->env_amp > thr_on) {
			self->gate = true;
			self->live.first=0;
			pluck_attack(self);
		} else if (self->gate && self->env_amp < thr_off) {
			self->gate = false;
			self->awaiting = false;
			if (!hold && !self->tie_key) note_off(self, i);
		} else if (fresh || (self->pluck.remaining>0 && self->pluck.remaining<=62 &&
                   self->gate && self->since_trig>0.0700*fs && !self->awaiting && self->live.locked &&
                   self->env_fast > 1.400f*self->env_slow && self->env_fast > 2.f*thr_on &&
                   self->env_damp>0.860f*self->env_ref && ax>self->env_fast*.9f)) {
            pluck_attack(self);
        } else if (self->gate && self->damped && self->since_trig>holdoff &&
		           self->env_damp > 4.0f * self->trough && self->env_fast > 2.0f * thr_on) {
			/* Next pluck after a damp: a 12 dB rise from the bottom of the
			 * dip. Fingerstyle players damp each note with the next finger
			 * for 15-25 ms just before plucking, too briefly for env_slow
			 * to fall, so the rule below would miss it. */
			pluck_attack(self);
		} else if (self->gate && self->attack_done && self->since_trig > holdoff &&
                   // A low note can cross 2x slow on another cycle of the
                   // same pluck. For the amplitude-only fallback, require an edge,
                   // a mute, or a longer interval. Other detectors stay armed.
                   (response<=.8f || self->pluck.lag<=.020f*self->fs_d ||
                    self->pluck.remaining || self->damped || self->since_trig>.135*fs) &&
		           self->env_fast > 2.0f * self->env_slow &&
		           self->env_fast > 2.0f * thr_on) {
			/* New pluck while still ringing. Requiring the note to have
			 * started decaying stops a soft attack that is still building
			 * from counting as a second pluck. */
			pluck_attack(self);
		} else if (self->gate && !self->damped &&
                   (self->tie_quiet>=mute_n || (self->attack_done &&
		           self->since_trig > damp_min_age &&
		           self->env_damp < 0.2f * self->env_ref))) {
			/* String damped (finger lifted, or the next finger landing):
			 * stop tracking its noisy tail, and end the note after a 40 ms
			 * grace period unless another pluck comes first. Then the old
			 * note runs straight into the new one, as on a re-pluck. */
			self->damped = true;
			self->trough = self->env_damp;
			self->awaiting = false;
			self->cand_active = false;
			self->off_pending = true;
			self->damp_age = 0;
			self->bq_n = 0;
		}
		if (self->off_pending && ++self->damp_age > damp_grace_n) {
			self->off_pending = false;
            // The held CV pitch owns the note end in Legato, even if the
            // physical gate closes in the middle of a long tempo division.
            if(!legato || !self->tie_key){
                self->tie_key=0;
                if(!hold)note_off(self,i);
            }
		}

        LiveCV* cv=&self->live;
        if(!self->gate||self->damped){
            cv->locked=false;cv->waiting=0;
            if(!self->gate)cv->pulse=0;
        }else{
            if(!cv->classified){
                cv->energy+=x*x;
                cv->peak=fmaxf(cv->peak,fabsf(x));
                if(cv->age>=2){
                    float v=x-2*cv->sample1+cv->sample2;
                    cv->rough+=v*v;
                }
                cv->sample2=cv->sample1;cv->sample1=x;
                if(cv->age+1>=self->classify_at){
                    float hf=sqrtf(cv->rough/(cv->energy+1e-14f))*(fs/44100.)*(fs/44100.);
                    float rms=sqrtf(cv->energy/(cv->age+1));
                    cv->hard=hf>.008f||(cv->peak>3.4f*rms && hf>.0018f);
                    // Short matches in the first cycle of a smooth low note can
                    // be several semitones sharp. Below 6 dB crest factor,
                    // use the longer YIN match. Keep the pluck time unchanged.
                    cv->rounded=cv->peak<2.f*rms;
                    if(cv->rounded)cv->have_adf=false;
                    cv->classified=true;
                    if(!cv->hard && (cv->have_adf||cv->have_yin))
                        lock_cv(self,i,cv->have_yin && cv->yin_first>=41.5f ?
                            cv->yin_first : cv->have_adf ? cv->adf_first : cv->yin_first);
                }
            }
        }
        /* --- pitch tracker ------------------------------------------ */
		const float xa = biquad_run(&self->aa2, biquad_run(&self->aa1, xh));
		if (++self->dec_count >= self->dec_factor) {
			self->dec_count = 0;
			cv->mean+=.12f*(xa-cv->mean);
            cv->hp[self->ywr & (YIN_BUF-1)]=xa-cv->mean;
            self->ybuf[self->ywr & (YIN_BUF - 1)] = xa;
			self->ywr++;
			if (self->gate) {
				if (self->yavail < YIN_BUF - 1) self->yavail++;
				if(self->awaiting&&!self->damped&&cv->age<.100*fs&&
                   (!cv->hard&&!cv->rounded&&!cv->waiting)&&(int)self->yavail>=cv->next_adf){
                    cv->next_adf=(int)self->yavail+(int)lrint(.001*self->fs_d);
                    // Pitch has priority. Once locked, YIN alone confirms MIDI.
                    adf_step(self,i);
                }
                if (!self->damped && ++self->hop_count >= YIN_HOP) {
					self->hop_count = 0;
					float dip = 1.0f;
					const double p = yin_estimate(self, &dip, false);
					pitch_frame(self,i,p,dip);
				}
			}
		}

        if(cv->waiting && !--cv->waiting)send_first(self,i,forecast(self));
        if(cv->locked){
            cv->current+=slew*(cv->goal-cv->current);
            if(++cv->stale>.085*fs){
                if(!legato)self->tie_key=0;
                self->comparing=self->tie_key>0;
                cv->locked=false;cv->waiting=0;
                if(!hold && !self->comparing)note_off(self,i);
                if(self->gate&&!self->damped){
                    trigger(self);
                    cv->pulse=0;
                }
            }
        }
        // Retain pitch, not the input envelope. Capture the durations on
        // the last locked sample so tempo changes cannot jump a running fade.
        float sounding=cv->locked?cv->current:0;
        bool fading=false;
        if(tie||self->tie_key>0){
            if(self->comparing&&(!self->gate||self->damped)){
                self->comparing=false;
                self->tie_left=gap_n+self->tail_fade;
            }
            if(cv->locked&&!self->comparing){
                // Keep the pitch just before the dip. Ignore ordinary
                // zero crossings on the output. After one quiet ms, hold
                // that estimate so a low string cannot drift sharp before
                // the full five ms needed to confirm a mute.
                if(!self->tie_quiet || self->tie_key<=0)self->tie_key=tie?cv->current:0;
                else if(self->tie_quiet>=bucket)sounding=self->tie_key;
                self->tail_fade=self->fade_live ? fade_n : 0;
                self->tail_step=tail_step;
                self->tie_left=gap_n+self->tail_fade;
            }else if(self->tie_key>0){
                if(self->tie_left>0 || (self->comparing && cv->waiting)){
                    if(self->tie_left>0)--self->tie_left;
                    fading=!self->comparing && self->tie_left<self->tail_fade;
                    sounding=self->tie_key;
                }else{
                    self->tie_key=0;
                    self->comparing=false;
                    if(!hold)note_off(self,i);
                }
            }
        }
        if(pitch_cv)pitch_cv[i]=sounding>0?clampf(sounding/12.f+(float)octave,0,10):0;
        if(env_cv)env_cv[i]=clampf(10*gain*self->env_amp,0,10);
        // Event count survives UI polling even for pulses shorter than one block.
        const bool high=cv->pulse>0;
        if(high&&!self->last_trigger)self->strikes=(self->strikes+1u)&65535u;
        self->last_trigger=high;
        if(trig_cv)trig_cv[i]=high?10:0;
        if(cv->pulse>0)--cv->pulse;
        if(cv->age<1000000)++cv->age;

        /* --- audio thru --------------------------------------------- */
		self->thru_s += (thru - self->thru_s) * smooth;
		const float audio = fx_run ? thru_color(&self->fx,x,self->env_fast,self->env_amp,fx_mix,fx_mode) : x;
        if (self->out_remaining>0) {
            if (--self->out_remaining==0) self->out_scale=self->out_target;
            else self->out_scale+=self->out_delta;
        }
        /* Arm on a physical pluck, not on Sync, MIDI changes or
           a detector retry. Reopen over 1 ms. Losing pitch while the
           string dies must not reopen an already faded bass. */
        if (self->new_attack) {
            self->new_attack=false;
            self->xf_live=xf;
            // Legato can drive FAD without also fading out the dry bass.
            // Latch the mix path at attack, just like ordinary Crossfade.
            self->fade_live=xf || fade_n>0;
            self->bass_releasing=false;
        }
        float dry=1.f, wet=0.f;
        if (self->fade_live) {
            const bool locked=sounding>0 && sounding/12.f+(float)octave>.1f;
            if (locked && self->xf_live) self->bass_releasing=true;
            if (self->bass_releasing) {
                if (self->bass_pos<1.) self->bass_pos+=down;
                if (self->bass_pos>1.-1.e-10) self->bass_pos=1.;
            } else if (self->bass_pos>0.) {
                self->bass_pos-=reset;
                if(self->bass_pos<1.e-10) self->bass_pos=0.;
            }
            if(fading){
                // Stop at the last positive FAD value, then release pitch
                // and FAD together. Helm treats exactly zero as internal mix.
                const double limit=(self->tie_left+1)*self->tail_step;
                if(self->synth_pos>limit)self->synth_pos=limit;
            }else if(locked){
                if(self->synth_pos<1.) self->synth_pos+=up;
                if(self->synth_pos>1.-1.e-10) self->synth_pos=1.;
            } else if(self->synth_pos>0.) {
                self->synth_pos-=reset;
                if(self->synth_pos<1.e-10) self->synth_pos=0.;
            }
            const float a=(float)(1.-self->bass_pos), z=(float)self->synth_pos;
            dry=a*a*(3.f-2.f*a);
            wet=fading ? (float)(self->synth_pos*self->synth_pos*(3.-2.*self->synth_pos))
                       : z*z*(3.f-2.f*z);
        } else {
            self->bass_pos=self->synth_pos=0.;
        }
        if(synth_cv)synth_cv[i]=10.f*wet;
#ifdef HELM_BASS_WEB
        web_jt_thru[i] = self->thru_s * audio * self->out_scale;
        out[i] = web_jt_thru[i] * dry;
#else
        out[i] = self->thru_s * audio * self->out_scale * dry;
#endif
	}

	lv2_atom_forge_pop(&self->forge, &self->seq_frame);
	*(float*)self->port[P_NOTE] = (float)midi_key(self,self->cur_note);

done:
    /* Last value of the two CV streams, even when the host does not connect
       their optional audio-rate buffers. No extra work per audio sample. */
    if(self->port[P_ENV_METER])
        *(float*)self->port[P_ENV_METER] = enabled ? clampf(10*gain*self->env_amp,0,10) : 0.f;
    if(self->port[P_PITCH_LOCK])
        *(float*)self->port[P_PITCH_LOCK] =
            enabled && self->live.locked && self->live.current/12.f+(float)octave>.1f ? 1.f : 0.f;
    if(self->port[P_STRIKES])*(float*)self->port[P_STRIKES]=(float)self->strikes;
#ifdef JTBM_HAVE_SSE
	_mm_setcsr(csr);
#elif defined(__aarch64__)
	__asm__ volatile("msr fpcr, %0" : : "r"(fpcr));
#endif
	return;
}

static const void* extension_data(const char* uri)
{
	(void)uri;
	return NULL;
}

static const LV2_Descriptor descriptor = {
	JTBM_URI,
	instantiate,
	connect_port,
	activate,
	run,
	NULL, /* deactivate */
	cleanup,
	extension_data
};

LV2_SYMBOL_EXPORT const LV2_Descriptor* lv2_descriptor(uint32_t index)
{
	return index == 0 ? &descriptor : NULL;
}
