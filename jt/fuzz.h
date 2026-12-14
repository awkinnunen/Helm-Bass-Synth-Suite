/* SPDX-License-Identifier: GPL-3.0-or-later
 * Output-only coloration. It never writes to the tracker or CV envelopes. */
typedef struct {
    float wet, filter, low, previous, dc, bp, lp;
    float pre, dc_k, step, gscale;
} ThruFx;
static inline void thru_init(ThruFx* f,double fs) {
    *f = (ThruFx){0};
    f->pre = 1.f-(float)exp(-2.*JTBM_PI*3100./fs);
    f->dc_k = 1.f-(float)exp(-2.*JTBM_PI*14./fs);
    f->gscale = (float)(JTBM_PI/fs);
    f->step = (float)(1./(.004*fs));
}
static inline float thru_ramp(float a,float b,float step) {
    return a < b-step ? a+step : a > b+step ? a-step : b;
}
static inline float thru_clip(float x,float ref) {
    float limit = x>=0.f ? 1.24f : .76f;
    return (limit*x) / (fabsf(x)+limit*(.093f*ref+.005f));
}
static inline float thru_color(ThruFx* f,float x,float fast,float env,float mix,int mode) {
    f->wet = thru_ramp(f->wet,mix,f->step);
    f->filter = thru_ramp(f->filter,mode==2?1.f:0.f,f->step);
    if(f->wet==0.f) {
        f->low=f->previous=f->dc=f->bp=f->lp=f->filter=0.f;
        return x;
    }
    const float ref = .64f*fast+.36f*env;
    const float prev = f->low;
    f->low += f->pre*(x-f->low);
    // Interpolate at 2x, shape, then decimate with a three-tap FIR.
    const float mid = thru_clip(.5f*(f->low+prev),ref);
    const float end = thru_clip(f->low,ref);
    const float y = .25f*(f->previous+2.f*mid+end)*ref*.86f;
    f->previous = end;
    f->dc += f->dc_k*(y-f->dc);
    float wet = y-f->dc;
    if(f->filter>0.f) {
        // Resonant TPT lowpass. Clean 2/70 ms envelope, independent of CV gain.
        const float u = fminf(1.f,4.2f*env);
        const float a = fminf(.50f, f->gscale*(225.f+2750.f*u*u));
        const float g = a*(1.f+.35f*a*a);
        const float v = wet-f->lp;
        const float bp = (f->bp+g*v)/(1.f+g*(.90f+g));
        const float lp = f->lp+g*bp;
        f->bp = 2.f*bp-f->bp;
        f->lp = 2.f*lp-f->lp;
        wet += f->filter*(lp-wet);
    } else {
        f->bp=f->lp=0.f;
    }
    return x+f->wet*(wet-x);
}
