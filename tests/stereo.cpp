// SPDX-License-Identifier: GPL-3.0-or-later
#include "host.h"
using Audio = std::vector<float>;
static Audio play(int port=-1,float value=0,int variant=0,int note=45,int blocks=160) {
    Host h;
    auto& p=h.p;
    p[sub][0]=p[osc2][0]=p[noise_volume][0]=p[cross][0]=p[space][0]=p[filter_on][0]=0;
    p[osc_1_volume][0]=.6f;
    p[osc_1_unison_voices][0]=1;
    p[amp_sustain][0]=1;
    p[attack][0]=1;
    p[level][0]=.26f;
    p[wave1][0]=0;
    if(port>=0)p[port][0]=value;
    if(variant==1){
        p[osc_1_unison_voices][0]=5;
        p[osc_1_unison_detune][0]=30;
    }
    if(variant==2){p[arp_on][0]=1;p[arp_sync][0]=0;p[arp_frequency][0]=6;p[arp_gate][0]=.65;}
    if(variant==3){
        p[delay_on][0]=1;p[delay_sync][0]=0;p[delay_frequency][0]=100;
        p[delay_dry_wet][0]=1;p[delay_feedback][0]=.62;p[release][0]=5;
        h.process(256);
    }
    if(variant==4){p[osc_1_pan][0]=-100;}
    if(variant==5){
        p[route_1_source][0]=11;p[route_1_target][0]=50;p[route_1_depth][0]=100;
        std::fill_n(p[env],256,10.f);
    }
    if(variant==6){p[filter_on][0]=1;p[formant_on][0]=1;p[distortion_on][0]=1;p[distortion_mix][0]=.18;}
    if(variant==7) {
        p[stutter_on][0]=1; p[stutter_sync][0]=0; p[stutter_frequency][0]=13;
        p[stutter_resample_sync][0]=0; p[stutter_resample_frequency][0]=3;
    }
    if(variant==8){p[space][0]=.32; p[osc_1_pan][0]=75;}
    if(variant==9){p[osc_2_pan][0]=100;p[osc2][0]=.6;p[wave2][0]=2;}
    if(variant>=10) {
        p[osc_1_volume][0]=0;
        if(variant==10)p[osc2][0]=.6f;
        if(variant==11)p[sub][0]=.6f;
        if(variant==12)p[noise_volume][0]=.3f;
        if(variant==13) {
            p[mode][0]=3; p[blend][0]=1;
            std::fill_n(p[env],256,8.f);
            std::fill_n(p[pitch],256,float(note)/12);
        }
    }
    if(variant==3)for(int i=0;i<580;++i)h.process(256);
    h.send(0x90,note,110);
    Audio result;
    for(int i=0;i<blocks;++i) {
        if(variant==13) {
            for(int j=0;j<256;++j) {
                p[trig][j]=!i && j<96 ? 10 : 0;
                p[audio_in][j]=.17f*std::sin((i*256+j)*.0144);
            }
        }
        if(i==6&&variant==3)h.send(0x80,note,0);
        h.process(256);
        for(int j=0;j<256;++j){ result.push_back(p[left][j]);result.push_back(p[right][j]); }
    }
    return result;
}
static double energy(const Audio& a,int ch,int start=30,int end=740) {
    double sum=0;
    for(int i=start*48;i<std::min(end*48,int(a.size()/2));++i) {
        double x=ch==2?a[2*i+1]-a[2*i]:a[2*i+ch];
        sum+=x*x;
    }
    return sum;
}
static void checkpan(int port,int variant) {
    auto a=play(port,-100,variant),b=play(port,100,variant);
    std::cout<<"pan "<<port<<" L/R "<<energy(a,0)<<" "<<energy(a,1)<<" swapped "<<energy(b,0)<<" "<<energy(b,1)<<std::endl;
    check(energy(a,0)>.001 && energy(b,1)>.001 && energy(a,1)<.00001 && energy(b,0)<.00001,"hard pans");
}
int main(int argc,char** argv){
    if(argc!=2)return 2;
    void* so=dlopen(argv[1],RTLD_NOW|RTLD_LOCAL);
    check(so,"dlopen");
    auto get=reinterpret_cast<LV2_Descriptor_Function>(dlsym(so,"lv2_descriptor"));
    check(get && get(0) && std::strcmp(get(0)->URI,uri)==0,"descriptor");
    desc=get(0);
    check(energy(play(),2)==0,"legacy centre");
    checkpan(osc_1_pan,0);checkpan(osc_2_pan,10);checkpan(sub_pan,11);checkpan(noise_pan,12);
    checkpan(bass_pan,13);
    check(energy(play(bass_level,0,13),0)==0 && energy(play(bass_level,1,13),0)>.01,"JT input trim");
    check(energy(play(unison_width,100,1),2)>.01 && energy(play(unison_width,100),2)==0,"unison");
    check(energy(play(stereo_width,0,4),2)==0,"mono sum");
    check(energy(play(-1,0,5),1)>.01 && energy(play(-1,0,5),0)<.001,"env CV to pan");
    auto arp=play(arp_pan,100,2);
    for(int t:{40,210,380,550}){
        unsigned ch=t/170%2;
        std::cout<<"arp "<<t<<" "<<energy(arp,0,t,t+40)<<" "<<energy(arp,1,t,t+40)<<std::endl;
        check(energy(arp,ch,t,t+40)>.00001 && energy(arp,ch,t,t+40)>100*energy(arp,1-ch,t,t+40),"arp");
    }
    auto echo=play(ping_pong,100,3);
    for(int i=1;i<=3;++i) {
        double l=energy(echo,0,i*100,i*100+60),r=energy(echo,1,i*100,i*100+60);
        std::cout<<"echo "<<i<<" "<<l<<" "<<r<<std::endl;
        check(std::max(l,r)>.000001 && (i%2 ? l>10*r : r>10*l),"alternating feedback");
    }
    auto lo=play(mono_bass,120,4,28),hi=play(mono_bass,120,4,81);
    double bass=energy(lo,2,200)/energy(play(mono_bass,0,4,28),2,200);
    double treble=energy(hi,2,200)/energy(play(mono_bass,0,4,81),2,200);
    std::cout<<"120 Hz mono bass, side ratio "<<bass<<" "<<treble<<std::endl;
    check(bass<.045 && treble>.85,"mono bass");
    check(energy(play(osc_1_pan,80,6),2)>.00001,"filtered side");
    checkpan(osc_1_pan,7);
    auto a=play(osc_1_pan,-100,9),b=play(osc_1_pan,-100);
    auto c=play(osc_2_pan,100,10);
    for(unsigned i=512;i<a.size();i+=2)
        check(std::abs(a[i]-b[i])<1e-6 && std::abs(a[i+1]-c[i+1])<1e-6,"simultaneous independent sources");
    auto wet=play(stereo_width,100,8),mono=play(stereo_width,0,8),wide=play(stereo_width,200,8);
    for(unsigned i=0;i<wet.size();i+=2){
        check(mono[i]==mono[i+1],"mono return");
        check(std::abs(wet[i]+wet[i+1]-2*mono[i])<1e-6,"mono compatibility");
        check(std::abs(wide[i]-wide[i+1]-2*(wet[i]-wet[i+1]))<1e-6,"double width");
    }
    {
        Host h;
        h.p[osc2][0]=h.p[sub][0]=h.p[filter_on][0]=0;
        h.send(0x90,40,112);
        double moved=0,centre=0;
        for(int i=0;i<460;++i){
            if(i==32)h.p[osc_1_pan][0]=-100;
            if(i==110)h.p[osc_1_pan][0]=0;
            if(i==310)h.p[osc_1_pan][0]=100;
            unsigned n=i%3==0 ? 31 : (i%3==1 ? 128 : 251);
            h.process(n);
            for(unsigned k=0;k<n;++k) {
                double d=std::abs(h.p[left][k]-h.p[right][k]);
                if(i>=290 && i<310)centre+=d;
                if(i>=340)moved+=d;
            }
        }
        check(moved>.1 && centre<.01,"pan automation and centred fast path");
    }
    std::cout<<"PASS stereo sources, modulation, width, mono bass, arp, ping pong and shared effects"<<std::endl;
}
