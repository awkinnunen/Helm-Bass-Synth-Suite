function (event) {
    "use strict";
    var state = event.data;
    if (event.type === "change") {
        if (state && state.paint && event.symbol) state.paint(event.symbol,event.value,false);
        return;
    }
    if (!state || event.type !== "start" || !event.icon || !event.icon[0]) return;
    var host = event.icon[0];
    var root = host.classList.contains("jtf9") ? host : host.querySelector(".jtf9");
    if (!root) return;
    function one(selector) { return root.querySelector(selector); }
    var tabs = root.querySelectorAll("[data-tab]");
    function show(page) {
        root.dataset.page = page;
        for (var i=0;i<tabs.length;i++)
            tabs[i].setAttribute("aria-pressed",String(tabs[i].dataset.tab===page));
    }
    for (var i=0;i<tabs.length;i++) {
        tabs[i].onclick = function(e) {
            e.preventDefault();
            e.stopPropagation();
            show(this.dataset.tab);
        };
    }
    show("live");
    var names = ["C","C♯","D","D♯","E","F","F♯","G","G♯","A","A♯","B"];
    var meter = one(".j9-meter"), bar = one(".j9-track i"), readout = one(".j9-meter span");
    var lock = one(".j9-lock"), note = one(".j9-note span"), number = one(".j9-num span");
    var lamp = one(".j9-hits i"), counter = one(".j9-hits span");
    var dials = Object.create(null), nodes = root.querySelectorAll("[data-dial]");
    for (var j=0;j<nodes.length;j++) {
        var el = nodes[j];
        dials[el.dataset.dial] = {node:el,ring:el.querySelector(".j9-ring"),
            label:el.querySelector(".j9-value"),min:Number(el.dataset.low),max:Number(el.dataset.high)};
    }
    var initializing=true;
    var timing={legato:0,legato_gap:200,legato_sync:0,legato_fade:150,legato_clock:0,crossfade:0};
    function drawTiming() {
        var active=timing.legato>.5, synced=Math.round(timing.legato_sync);
        var bpm=timing.legato_clock || 120;
        var gap=synced ? 15000*Math.pow(2,synced-1)/bpm : timing.legato_gap;
        var fade=timing.legato_fade;
        var x=1+290*gap/(gap+fade), third=(291-x)/3;
        var g=Math.round(gap)+" ms", f=Math.round(fade)+" ms";
        var clock=synced ? (timing.legato_clock ? Number(bpm.toFixed(2))+" BPM" : "120 fallback") : "Manual";
        one(".j9-time-head span:first-child b").textContent=g;
        one(".j9-time-head span:last-child b").textContent=f;
        one(".j9-time-head small").textContent=clock;
        one(".j9-time").setAttribute("aria-label","Gap "+g+", "+clock+", fade "+f);
        one(".j9-plateau-fill").setAttribute("d","M1 50V6H"+x+"V50Z");
        one(".j9-plateau").setAttribute("d","M1 50V6H"+x);
        one(".j9-break").setAttribute("d","M"+x+" 6V50");
        var curve="M"+x+" 6C"+(x+third)+" 6 "+(291-third)+" 50 291 50";
        one(".j9-slope-fill").setAttribute("d",curve+"H"+x+"Z");
        one(".j9-slope").setAttribute("d",curve);
        root.classList.toggle("j9-joined",active);
        root.classList.toggle("j9-tempo-gap",!!synced);
        one(".j9-beat-length b").textContent=["","1/16","1/8","1/4","1/2"][synced];
        one(".j9-beat-length small").textContent=g;
        one('[mod-port-symbol="tie"]').classList.toggle("j9-muted",active);
        dials.bass_out.node.classList.toggle("j9-muted",!timing.crossfade);
        dials.synth_in.node.classList.toggle("j9-muted",!timing.crossfade && !(active && fade));
        one(".j9-join-help").textContent=!active
          ? "Keep the arpeggiator running across short gaps and pitch changes. Legato takes priority over Tie."
          : !fade ? "A new pluck within the gap keeps the rhythm. Fade is off."
          : !root.closest("#jt") ? "Use JT Live and connect FAD to Synth Fade CV. Crossfade also fades out the bass."
          : timing.crossfade ? "Crossfade is on. A new pluck during the fade brings the synth back in time with the arpeggiator."
          : "JT controls the synth fade. Turn on Crossfade in Live to fade out the bass too.";
    }
    function format(sym,v) {
        if (sym==="out_gain") return (v>=.05?"+":"")+String(Number(v.toFixed(1))).replace("-","−")+" dB";
        if (sym==="sensitivity") return String(Math.round(v)).replace("-","−")+" dB";
        if (sym==="repluck") return v===0?"OFF":String(Math.round(v*10)/10);
        if (sym==="env_gain") return Number(v.toFixed(2))+"×";
        if (sym==="thru" || sym==="dynamics") return Math.round(v*100)+"%";
        if (sym==="fuzz_mix") return Math.round(v)+"%";
        if (sym==="bend_range") return v===0?"Off":Math.round(v)+" st";
        return Number(v.toFixed(1))+" ms";
    }
    clearTimeout(state.timer);
    state.paint = function(sym,value,start) {
        var v = Number(value);
        if (!isFinite(v)) return;
        if (Object.prototype.hasOwnProperty.call(timing,sym)) {
            timing[sym]=v;
            if(!initializing)drawTiming();
        }
        var d = dials[sym];
        if (d) {
            v = Math.max(d.min,Math.min(d.max,v));
            d.label.textContent = format(sym,v);
            var f = (v-d.min)/(d.max-d.min);
            d.ring.style.setProperty("--angle",(270*f)+"deg");
        } else if (sym==="env_meter") {
            v = Math.max(0,Math.min(10,v));
            var text = v.toFixed(1);
            if (readout.textContent!==text+" V") readout.textContent=text+" V";
            bar.style.clipPath="inset(0 "+(100-10*v)+"% 0 0)";
            meter.setAttribute("aria-valuenow",text);
            meter.classList.toggle("j9-full",v>=9.995);
        } else if (sym==="pitch_lock") {
            lock.classList.toggle("j9-valid", v>=.5);
            lock.setAttribute("aria-label",v>=.5?"Pitch locked":"Pitch unlocked");
        } else if (sym==="note") {
            var n = Math.round(v);
            var nm = n<0?"–":names[n%12]+(Math.floor(n/12)-1);
            note.textContent=nm;
            note.classList.toggle("j9-long",nm.length>3);
            number.textContent=n<0?"–":n;
        } else if (sym==="strikes") {
            var count=Math.max(0,Math.round(v));
            counter.textContent=("0"+count%100).slice(-2);
            if (!start && state.count!==count) {
                clearTimeout(state.timer);
                lamp.classList.add("j9-hit");
                state.timer=setTimeout(function(){lamp.classList.remove("j9-hit");},105);
            }
            state.count=count;
        } else if (sym==="hold_mode") {
            one(".j9-help").textContent=[
                "Hold sustains until a different note is played.",
                "Latch keeps one note until Release.",
                "Stack holds up to three notes. Bend is off in Stack."
            ][Math.round(v)] || "";
        } else if (sym==="thru_fx") {
            dials.fuzz_mix.node.classList.toggle("j9-muted",v<.5);
        }
    };
    for (var k=0;k<event.ports.length;k++) {
        var port=event.ports[k];
        state.paint(port.symbol,port.value,true);
    }
    initializing=false;
    drawTiming();
}
