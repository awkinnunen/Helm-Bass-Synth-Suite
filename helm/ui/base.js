function (event, api) {
    "use strict";
    var state = event.data;
    if (event.type === "change") {
        if (state.update && event.symbol) state.update(event.symbol, event.value);
        return;
    }
    if (event.type !== "start") return;
    var root = event.icon.find(".hb-fast")[0];
    if (!root) return;
    var values = {};
    var bank = root.querySelector('[mod-role="presets"]');
    var pcPrefix = "urn:helm-bass:mod-dwarf:live-fast:preset-";
    var pcStatus = "";
    var hint = root.querySelector(".hb-guide span");
    /* @routing */
    var routing = setupRouting(root,event,api,state,values,hint);
    var rackPlots = root.querySelectorAll(".hb-sources canvas");
    // Keep the host's actual controls, bindings and selected tab in both views.
    function setupScreen(stage, full) {
        if (!stage || !full) return;
        if (!window.ResizeObserver || (!document.fullscreenEnabled && !stage.showPopover)) {
            full.hidden = true;
            return;
        }
        function fitPanel() {
            var scale = Math.min((stage.clientWidth - 16) / root.offsetWidth,
                                 (stage.clientHeight - 16) / root.offsetHeight);
            if (isFinite(scale) && scale > 0) stage.style.setProperty("--hb-scale", scale);
        }
        var sizing = new ResizeObserver(fitPanel);
        function expanded(active) {
            stage.classList.toggle("hb-expanded", active);
            full.setAttribute("aria-pressed", String(active));
            full.title = active ? "Exit full screen (Esc)" : "Full screen";
            full.setAttribute("aria-label", active ? "Exit full screen" : "Full screen");
            if (active) {
                fitPanel();
                sizing.observe(stage);
            } else {
                sizing.disconnect();
                stage.style.removeProperty("--hb-scale");
            }
        }
        // A popover also escapes the pedalboard's zoom transform when an
        // embedded MOD editor has no permission to enter native full screen.
        function expandInWindow() {
            if (!stage.isConnected || !stage.showPopover) return;
            stage.setAttribute("popover", "auto");
            stage.showPopover();
            expanded(true);
        }
        stage.addEventListener("toggle", function(e) {
            if (e.target === stage && e.newState === "closed") {
                stage.removeAttribute("popover");
                expanded(false);
            }
        });
        stage.addEventListener("fullscreenchange", function() {
            expanded(document.fullscreenElement === stage);
        });
        stage.addEventListener("mousedown", function(e) {
            if (stage.classList.contains("hb-expanded")) e.stopPropagation();
        });
        full.onclick = function(e) {
            e.stopPropagation();
            if (document.fullscreenElement === stage) document.exitFullscreen();
            else if (stage.hasAttribute("popover")) stage.hidePopover();
            else if (document.fullscreenEnabled && stage.requestFullscreen)
                stage.requestFullscreen().catch(expandInWindow);
            else expandInWindow();
        };
    }
    setupScreen(root.querySelector(".hb-stage"), root.querySelector(".hb-fullscreen"));

    var pending = false;
    var guidance = [
        "MIDI notes, velocity and pitch bend. Match Bend to your controller.",
        "Pitch sets the note. Hold Trigger high to sustain.",
        "A Trigger pulse starts a note. Pulse sets the duration in ms.",
        "Bass In + Pitch, Envelope and Trigger. JT Synth Fade CV overrides Fade ms and Keep bass."
    ];

    function clock() {
        var host = values.clock_source >= .5;
        var available = values.clock_monitor >= 20 && values.clock_monitor <= 300;
        return {follow:host && available, fallback:host && !available,
                bpm:host && available ? values.clock_monitor : values.beats_per_minute};
    }

    function wave(n, t) {
        var phase = (2 * t) % 1;
        var triangle = 1 - Math.abs(phase * 2 - 1);
        if (n === 0) return .5 + .43 * Math.sin(phase * 2 * Math.PI);
        if (n === 1) return triangle;
        if (n === 2) return phase < .5 ? 1 : 0;
        if (n === 3) return 1 - phase;
        if (n === 4) return phase;
        var steps = [3, 4, 8, 3, 5, 9][n - 5];
        return Math.min(steps - 1, Math.floor((n < 8 ? phase : triangle) * steps)) / (steps - 1);
    }

    // Schematic plots of control settings, independent from the audio thread.
    function shape(id, x) {
        var v = values;
        if (id === "wave1" || id === "wave2") return wave(Math.round(v[id]), x);
        if (id.indexOf("lfo") >= 0) {
            var n = Math.round(v[id+"_waveform"]);
            var y = n < 11 ? wave(n,x) : n === 11 ? [.23,.68,.44,.92][Math.floor(x*4)] :
                    .5 + .31*Math.sin(x*11) + .17*Math.sin(x*18);
            return .5 + (y-.5)*v[id+"_amplitude"];
        }
        if (id === "morphPath") {
            var t = v.morph_time > 0 ? Math.min(1,x*1.25) : 1;
            return .01*(v.morph_start + (v.morph_amount-v.morph_start)*(t+v.morph_curve*t*(1-t)));
        }
        if (id === "pattern") {
            var step = Math.floor(x * v.num_steps);
            return .5 + .48 * v["step_seq_"+(step < 10 ? "0" : "")+step];
        }
        if (id === "clock") return x * clock().bpm/30 % 1 < .12 ? .85 : .12;
        if (id === "repeat") {
            var u=x*4 % 1;
            return .06 + .86 * Math.min(1,2*Math.min(u,1-u)/Math.max(v.stutter_softness,.01));
        }
        if (id === "filter") {
            if (!v.filter_on) return .55;
            var z = x - (v.cut - 28) / 99;
            var lp = 1/(1+Math.exp(z*(v.filter_style===1 ? 46 : 26)));
            var band = Math.exp(-130*z*z);
            if (v.filter_style===2)
                return .5 + (v.res-.5)*[lp,band,1-lp][Math.round(v.filter_shelf)];
            var b=v.filter_blend;
            var pass = b<1 ? lp*(1-b)+band*b : band*(2-b)+(1-lp)*(b-1);
            return .09 + .55*pass + v.res*.51*Math.exp(-650*z*z);
        }
        if (id === "amp" || id === "fil" || id === "mod") {
            var amp = id === "amp";
            var a = .02 + .24 * Math.sqrt((amp ? v.attack : v.fil_attack) / 4000);
            var d = .04 + .28 * Math.sqrt((amp ? v.amp_decay : v.decay) / 4000);
            var s = amp ? v.amp_sustain : v.fil_sustain;
            var r = .04 + .31 * Math.sqrt((amp ? v.release : v.fil_release) / 4000);
            if (id === "mod") {
                a=.02+.24*Math.sqrt(v.mod_attack/16000);
                d=.04+.28*Math.sqrt(v.mod_decay/16000);
                s=v.mod_sustain;
                r=.04+.31*Math.sqrt(v.mod_release/16000);
            }
            if (x < a) return x / a;
            if (x < a+d) return s + (1-s) * Math.pow(1 - (x-a)/d, 3);
            return x < 1-r ? s : s * Math.pow((1-x)/r, 2);
        }
        if (id === "feedback") return .5 + v.osc_feedback_amount * .49 * Math.sin(x * 42);
        if (id === "fade") {
            var f = v.fade>0 ? Math.max(0, Math.min(1, (x-.12)*63/v.fade)) : x>=.12 ? 1 : 0;
            return 1 - (1-v.blend) * f*f*(3-2*f);
        }
        if (id === "cv") return x > .06 && x < .09 + .88 * v.length/3000 ? .9 : .08;
        if (id === "midi") return .5 + v.bend/48 * Math.sin(x * 6.28);
        if (id === "env") return 1 - v.env_amp * (1-x);
        return .5 + .5 * Math.exp(-x * (1 + 22 * (1-v.reverb_feedback))) *
               Math.cos((65 - 38*v.reverb_damping) * x);
    }

    function draw(canvas) {
        if (state.drawGraph && state.drawGraph(canvas, values)) return;
        var ctx = canvas.getContext("2d");
        var w = canvas.width, h = canvas.height;
        var accent = getComputedStyle(canvas).getPropertyValue("--accent").trim();
        ctx.clearRect(0, 0, w, h);
        if (canvas.dataset.plot === "partials") {
            var bins=values.morph_partials;
            for (var k=1;k<=32;k++) {
                var weight=1-Math.max(0, k%2 ? values.morph_balance : -values.morph_balance);
                var gain=weight*Math.pow(k,values.morph_tilt/6.0206);
                var bar=k>bins ? 4 : 4+102*gain/(gain+1);
                ctx.fillStyle=k>bins ? "#506071" : k<=values.morph_split ? "#48e3ce" : "#ffac63";
                ctx.fillRect(10+(k-1)*22,h-10-bar,15,bar);
            }
            return;
        }
        ctx.beginPath();
        for (var i = 0; i <= w; i++) {
            var y = h-12 - Math.min(1,Math.max(0,shape(canvas.dataset.plot, i/(w+1)))) * (h-24);
            ctx.lineTo(i, y);
        }
        ctx.lineWidth = canvas.clientWidth < 220 ? 5 : 3.3;
        ctx.strokeStyle = accent;
        ctx.stroke();
        ctx.lineTo(w,h);
        ctx.lineTo(0,h);
        ctx.fillStyle = accent;
        ctx.globalAlpha = .12;
        ctx.fill();
        ctx.globalAlpha = 1;
    }

    function updateCapture(mode, enabled) {
        var pos=values.morph_monitor, captured=enabled && pos>=0;
        var capture=root.querySelector(".hb-capture");
        capture.querySelector("b").textContent=mode!==3 ? "Select JT Live" : !enabled ? "Off" :
            !captured ? "Waiting for bass" : values.morph_freeze ? "Frozen" : "Captured";
        capture.querySelector("em").textContent=captured ? Math.round(pos)+"%" : "–";
        capture.querySelector("i").style.width=(captured ? Math.max(0,Math.min(100,pos)) : 0)+"%";
    }
    // Keep an ordinary widget for each host mask, including its MIDI lock.
    // Two 16-bit integers round-trip exactly through LV2 float ports.
    var steps = root.querySelectorAll("[data-follow]");
    var setup = root.querySelector(".hb-setup");
    var pitchSetup = {mode:3, shift:24, osc_1_transpose:11, mx_pitch_steps:24};
    var maskName = function(i) { return i<16 ? "sf_mask_lo" : "sf_mask_hi"; };
    function canWrite(key) {
        var el=event.icon.find('[mod-role="input-control-port"][mod-port-symbol="'+key+'"]');
        return api && api.set_port_value && el.length && !el[0].disabled &&
            el.data("enabled")!==false && !el[0].classList.contains("disabled");
    }
    function setValue(key,value) {
        if (values[key]===value) return;
        api.set_port_value(key,value);
        if (values[key]!==value) state.update(key,value);
    }
    function pitchReady() {
        return Object.keys(pitchSetup).every(function(key) { return values[key]===pitchSetup[key]; });
    }
    // Mirror StaticFollow::snap for the readout only. The underlying MOD
    // control always displays and stores its original, unquantized value.
    var scaleMasks=[0xfff,0xab5,0x5ad,0x6ad,0x5ab,0xad5,0x6b5,
                    0x56b,0x9ad,0xaad,0x295,0x4a9,0x4e9];
    var pitches=["C","C♯","D","D♯","E","F","F♯","G","G♯","A","A♯","B"];
    function staticPitch(i) {
        var value=values["step_seq_"+(i<10 ? "0" : "")+i];
        var note=Math.fround(66+Math.fround(24*value));
        var best=Math.round(note), distance=50, scale=Math.round(values.sf_scale);
        if (scale) {
            for (var n=42;n<=90;n++) {
                if (!(scaleMasks[scale] & (1<<((n-Math.round(values.sf_root))%12)))) continue;
                var d=Math.abs(note-n);
                if (d>=distance) break;
                best=n;
                distance=d;
            }
        }
        return (!scale && Math.abs(best-note)>.005 ? "≈" : "")+pitches[best%12]+(Math.floor(best/12)-1);
    }
    if (setup) setup.onclick=function() {
        var keys=Object.keys(pitchSetup).filter(function(k){ return values[k]!==pitchSetup[k]; });
        if (keys.every(canWrite)) keys.forEach(function(k){ setValue(k,pitchSetup[k]); });
        else hint.textContent="A pitch setting is assigned to a controller. Check MOD assignments.";
    };
    steps.forEach(function(button,i) {
        button.onclick=function() {
            var key=maskName(i);
            if (values.sf_policy) return;
            if (canWrite(key)) setValue(key, Math.round(values[key]) ^ (1<<(i%16)));
            else hint.textContent="This group of steps is assigned to a controller. Check MOD assignments.";
        };
    });
    function updateSteps() {
        if (!setup) return;
        var ready=pitchReady(), policy=Math.round(values.sf_policy);
        setup.disabled=ready;
        setup.textContent=ready ? "JT pitch set" : "Set JT pitch";
        steps.forEach(function(button,i) {
            var follow=policy ? policy===2 : !!(Math.round(values[maskName(i)]) & (1<<(i%16)));
            var name="Step "+(i+1)+(follow?" · Follow":" · Static");
            if (ready && values.sf_on) {
                button.dataset.pitch=follow ? "JT" : staticPitch(i);
                name+=" · "+button.dataset.pitch;
            } else delete button.dataset.pitch;
            button.disabled=!!policy;
            button.setAttribute("aria-label",name);
            button.setAttribute("aria-pressed",String(follow));
            button.querySelector("b").textContent=follow ? "F" : "S";
            button.title=name+" · "+(policy ? "Choose Steps mode to edit individual steps." :
                follow ? "Play the JT note at this step. Click to use the dial." :
                "Play the stored value. Click to follow JT.");
        });
        if (values.sf_on) hint.textContent=!ready ?
            "Set JT pitch to enable the scale. This sets JT Live, pitch +24, OSC 1 +11 and Steps pitch +24." :
            "S plays the dial value in the selected scale. F takes the JT note at the start of the step.";
        else hint.textContent="Static / Follow uses JT Live. Set each step to S for its stored value or F for the bass note.";
    }
    function refresh() {
        pending = false;
        var mode = Math.round(values.mode);
        var tips = {
            presets: ["MIDI input · Select JT Live for the five-cable bass setup.", "CV Gate · Sustain requires a held gate. Select JT Live for bass.", "CV Trigger · Use JT Sync for short notes.", "JT Live · Audio, pitch, envelope and trigger. Connect FAD for crossfade."][mode],
            mix:"Pan the five sources here. Drive, delay and reverb affect the mix. Mono Hz centres the low end.",
            motion:"Drag a graph onto a knob. Hold over a tab to switch pages. Beat divisions follow Rhythm.",
            routes:"Drag a source to X or Y. Open a colored ring to edit or remove a route.",
            matrix:"Columns are sources. Turn right for positive depth or left for negative. Zero disconnects a route.",
            steps:"Drag the Steps graph onto a control. Length sets the active steps. Tempo follows Rhythm.",
            rhythm: mode===0 ? "Hold a MIDI chord. Repeat sets the loop length. Resample captures fresh audio." :
                "One bass note runs across Octaves. Repeat loops the audio until the next Resample.",
            live:mode===3 && values.filter_lock===2 ? "Hit waits for JT pitch lock before starting the note. Use it for very short drum sounds." :
                mode===3 && values.filter_lock ? "Filter Lock restarts the filter envelope on pitch lock. Enable Filter and raise Sweep." : guidance[mode],
            synth:values.filter_style===2 ? "Shelf uses Res for gain. For 12 or 24 dB use LP·BP·HP to blend filter types." : guidance[mode]
        };
        var method=Math.round(values.morph_mode), enabled=mode===3 && method>0;
        updateCapture(mode, enabled);
        root.querySelector(".hb-path-time").textContent=values.morph_time>0 ? Math.round(values.morph_time)+" ms" : "Instant";
        var waveSelect=root.querySelector('select[mod-port-symbol="wave1"]');
        var chosen=waveSelect && waveSelect.options[Math.round(values.wave1)];
        root.querySelector(".hb-form").textContent=chosen ? "OSC 1 · "+chosen.text : "OSC 1";
        tips.morph=mode!==3 ? "Select JT Live and connect Bass In, Pitch, Envelope and Trigger." :
            !method ? "Choose Waveform or Harmonic. Turn off JT Crossfade and Sync. Set Fade ms to 0 for an instant switch." :
            values.osc_1_volume===0 ? "Raise Level 1 on Synth to hear Morph." :
            method===1 ? "Match JT Oct to JT’s OCT setting. Freeze keeps the captured wave for the next notes." :
            "Split keeps the lowest partials from the bass. Turn Odd / Even left for odd harmonics.";
        var tempo=clock(), readout=root.querySelector(".hb-clock-readout");
        readout.querySelector("b").textContent=String(Math.round(100*tempo.bpm)/100);
        readout.querySelector("em").textContent=tempo.follow ? "HOST" : tempo.fallback ? "FALLBACK" : "LOCAL";
        readout.classList.toggle("hb-fallback",tempo.fallback);
        if (tempo.follow) tips.rhythm="Host tempo drives Beat, Dotted and Triplet. Hz stays independent. Manual BPM is saved as a fallback.";
        if (tempo.fallback) tips.rhythm="No host tempo available. Manual BPM is active until the host sends a valid tempo.";
        hint.textContent = root.dataset.view==="presets" && pcStatus ? pcStatus :
            tips[root.dataset.view] || guidance[mode];
        if (root.dataset.view==="synth" && (values.wave1>=11 || values.wave2>=11))
            hint.textContent="Use WT Pos to sweep the selected wavetable. Drag LFO 3 onto WT Pos for movement.";
        if (root.dataset.view==="steps") updateSteps();
        var page = root.querySelector(".hb-" + root.dataset.view);
        page.querySelectorAll("canvas").forEach(draw);
        if (root.dataset.view!=="presets") rackPlots.forEach(draw);
        routing.refresh();
        function dim(selector, inactive) {
            var node = root.querySelector(selector);
            if (node) node.classList.toggle("hb-dim", inactive);
        }
        var v=values;
        if (root.dataset.view==="routes") {
            var dot=root.querySelector(".hb-vowels i");
            dot.style.left=(100*v.formant_x)+"%";
            dot.style.top=(100*v.formant_y)+"%";
            dim(".hb-vowels",!v.formant_on);
            root.querySelectorAll(".hb-cable[data-slot]").forEach(function(line) {
                var key="route_"+line.dataset.slot+"_";
                line.classList.toggle("hb-linked",!!(v[key+"source"] && v[key+"target"] && v[key+"depth"]));
            });
        }
        function dial(key,inactive) {
            var pot=root.querySelector('.hb-pot[mod-port-symbol="'+key+'"]');
            if (pot) pot.closest(".hb-dial").classList.toggle("hb-dim", !!inactive);
        }
        dial('beats_per_minute',tempo.follow);
        dim('select[mod-port-symbol="filter_shelf"]',v.filter_style!==2);
        dial('filter_blend',v.filter_style===2);
        dial('wt_1_position',v.wave1<11);
        dial('wt_2_position',v.wave2<11);
        dim('select[mod-port-symbol="mono_lfo_3_retrigger"]',v.mono_lfo_3_sync===4);
        ['mono_lfo_1','mono_lfo_2','mono_lfo_3','poly_lfo','step_sequencer','arp','stutter','stutter_resample'].forEach(function(k) {
            dial((k==="step_sequencer"?"step":k)+"_frequency",v[k+"_sync"]);
            dim('select[mod-port-symbol="'+k+'_tempo"]',!v[k+"_sync"] || v[k+"_sync"]===4);
        });
        root.querySelectorAll('.hb-step-grid > .hb-row .hb-dial').forEach(function(n,i) {
            n.classList.toggle("hb-dim", i>=v.num_steps);
        });
        dim('[data-group="path"]',!enabled);
        dim('[data-group="harmonics"]',!enabled || method!==2);
        dim('[data-group="waveform"]',!enabled || method!==1);
        dim('[data-group="arp"]',!v.arp_on);
        dim('[data-group="stutter"]',!v.stutter_on);
        dim('[data-group="midi"]',mode !== 0);
        dim('[data-group="live"]',mode !== 3);
        dim('[data-group="cv"]',mode === 0);
        dim('[data-plot="filter"]', !values.filter_on);
        dial("delay_frequency",v.delay_sync);
        dim('select[mod-port-symbol="delay_tempo"]',!v.delay_sync);
        root.querySelector('[mod-port-symbol="length"]').closest(".hb-dial").classList.toggle("hb-dim",mode !== 2);
    }
    state.update = function(symbol, value) {
        if (symbol==="pc_monitor" && values[symbol]!==value) {
            var pc=Math.round(value);
            var opt=pc>=0 && bank.querySelector('option[value="'+pcPrefix+pc+'"]');
            pcStatus=opt ? "Last PC "+pc+" · "+opt.text+" · Program changes keep the current input." : "";
            if (opt) {
                // Mirror MIDI selection without loading the LV2 preset a
                // second time. That would switch the player's input mode.
                bank.value=opt.value;
                followSelection();
            }
        }
        if ((symbol === "clock_monitor" || symbol === "morph_monitor") && values[symbol] === value) return;
        if (values[symbol] !== value) routing.changed(symbol);
        values[symbol] = value;
        if (symbol[0] === ":" || (symbol==="morph_monitor" && root.dataset.view!=="morph")) return;
        if (symbol === "morph_monitor") {
            updateCapture(values.mode,values.mode===3 && values.morph_mode>0);
            return;
        }
        var pot = root.querySelector('.hb-pot[mod-port-symbol="'+symbol+'"]');
        if (pot) {
            var ring = pot.parentNode;
            ring.parentNode.classList.toggle("hb-neg",value < 0);
            ring.parentNode.classList.toggle("hb-pos",value > 0);
            var t = (value-ring.dataset.min)/(ring.dataset.max-ring.dataset.min);
            ring.style.setProperty("--turn", Math.round(t*280) + "deg");
            if (symbol.endsWith("_pan") && symbol!=="arp_pan") {
                var stagePan=root.querySelector('[data-pan="'+symbol+'"]');
                if(stagePan)stagePan.style.setProperty("--position",t*100+"%");
            } else if (symbol==="stereo_width") {
                root.querySelector(".hb-image").style.setProperty("--width",t*100+"%");
            }
        }
        if (!pending) {
            pending = true;
            requestAnimationFrame(refresh);
        }
    };
    // Scale from the actual panel rectangle, including full screen and zoom.
    // MOD skips the change callback on writes originating in this panel.
    var pad = root.querySelector(".hb-vowels");
    if (pad && api && api.set_port_value && window.PointerEvent) {
        var finger = null, queued = 0, x, y;
        var axis = function(symbol, fraction) {
            var knob = event.icon.find('.hb-pot[mod-port-symbol="'+symbol+'"]');
            if (knob.data("enabled") === false || knob[0].classList.contains("disabled")) return;
            var value = Math.max(0, Math.min(1, fraction));
            if (value === values[symbol]) return;
            api.set_port_value(symbol,value);
            if (values[symbol] !== value) state.update(symbol,value);
        };
        var commit = function() {
            queued = 0;
            axis("formant_x",x);
            axis("formant_y",y);
        };
        var track = function(e) {
            if (e.pointerId !== finger) return;
            var r = pad.getBoundingClientRect();
            if (!(r.width && r.height)) return;
            x = (e.clientX-r.left)/r.width;
            y = (e.clientY-r.top)/r.height;
            if (!queued) queued = requestAnimationFrame(commit);
        };
        pad.classList.add("hb-draggable");
        pad.onpointerdown = function(e) {
            if (finger !== null || e.button !== 0) return;
            e.preventDefault();
            e.stopPropagation();
            finger = e.pointerId;
            pad.setPointerCapture(finger);
            track(e);
        };
        pad.onpointermove = track;
        pad.onpointerup = function(e) {
            if (e.pointerId !== finger) return;
            track(e);
            if (queued) { cancelAnimationFrame(queued); commit(); }
            finger = null;
        };
        pad.onlostpointercapture = pad.onpointercancel = function(e) {
            if (e.pointerId !== finger) return;
            cancelAnimationFrame(queued);
            queued = 0;
            finger = null;
        };
    }
    // A symbol has just one real MOD widget, even when two pages use it.
    var sharedLevels=Array.from(root.querySelectorAll("[data-level]"),function(slot) {
        var node=root.querySelector('.hb-pot[mod-port-symbol="'+slot.dataset.level+'"]').closest(".hb-dial");
        var home=document.createComment(slot.dataset.level);
        var label=node.querySelector("span");
        var text=label.textContent;
        node.before(home);
        return function(mixing) {
            var anchor=mixing ? slot : home;
            anchor.parentNode.insertBefore(node,anchor.nextSibling);
            label.textContent=mixing ? "Level" : text;
        };
    });
    root.querySelectorAll("[data-tab]").forEach(function(button) {
        button.onclick = function() {
            var mixing=button.dataset.tab==="mix";
            if(mixing!==(root.dataset.view==="mix"))sharedLevels.forEach(function(place){place(mixing);});
            root.dataset.view = button.dataset.tab;
            if (button.dataset.tab==="presets") showSounds();
            refresh();
        };
    });
    // The host's own select is the single loading path for all three controls.
    var tree = root.querySelector(".hb-presets");
    var groups = JSON.parse(tree.querySelector(".hb-results").dataset.groups);
    groups["urn:helm-bass:mod-dwarf:live-fast#default"] = "Live + MIDI / CV";
    var categories = tree.querySelector(".hb-categories");
    var branch = tree.querySelector(".hb-branch");
    var items = tree.querySelector(".hb-items");
    var ratings = JSON.parse(items.dataset.ratings || "{}");
    var cpu = tree.querySelector(".hb-cpu");
    var mine = "My presets";
    var originals = tree.querySelector(".hb-original");
    var originalList = tree.querySelector(".hb-original-list");
    var search = tree.querySelector(".hb-search");
    var isOriginal = function(name) { return name.indexOf("Original / ")===0; };
    function scope(name) { return name===mine ? mine : isOriginal(name) ? "Original" : "Factory"; }
    var folder = "Synth Bass";
    function groupOf(uri) {
        return Object.prototype.hasOwnProperty.call(groups,uri) ? groups[uri] : mine;
    }
    function locked() {
        return bank.disabled || event.icon.find('[mod-role=presets]').data('enabled') === false;
    }
    function choose(uri) {
        if (locked()) return;
        bank.value = uri;
        if (bank.value) bank.dispatchEvent(new Event("change",{bubbles:true}));
    }
    function expand(which,open) {
        branch.setAttribute("aria-expanded",String(!which && open));
        originals.setAttribute("aria-expanded",String(which && open));
        categories.hidden=which || !open;
        originalList.hidden=!which || !open;
    }
    function browse(label) {
        folder=label;
        search.value="";
        items.scrollTop=0;
        expand(isOriginal(folder),folder!==mine);
        showSounds();
    }
    branch.onclick=function() {
        if (categories.hidden) browse("Synth Bass");
        else expand(false,false);
    };
    originals.onclick=function() {
        if (originalList.hidden) browse("Original / Bass");
        else expand(true,false);
    };
    function folders(menu,names) {
        names.forEach(function(label) {
            var b=document.createElement("button");
            b.type="button";
            b.dataset.folder=label;
            b.textContent=label.replace(/^Original \/ /,"");
            b.title="Browse "+label+" without loading a sound.";
            b.appendChild(document.createElement("small"));
            menu.appendChild(b);
        });
    }
    folders(categories, JSON.parse(tree.querySelector(".hb-results").dataset.order));
    folders(originalList, JSON.parse(originalList.dataset.order));
    tree.querySelectorAll("[data-folder]").forEach(function(b) {
        b.onclick=function() { browse(b.dataset.folder); };
    });
    search.oninput=function() { items.scrollTop=0;showSounds(); };
    if (cpu) cpu.onchange=search.oninput;
    ["keydown","keyup","mousedown","pointerdown"].forEach(function(name) {
        search.addEventListener(name,function(e) { e.stopPropagation(); });
    });
    var collator = new Intl.Collator("en",{numeric:true,sensitivity:"base"});
    function showSounds() {
        var counts=Object.create(null), total=0, originalTotal=0, selected=null;
        var query=search.value.toLowerCase().trim();
        if (cpu) cpu.disabled=folder===mine;
        var filter=cpu && !cpu.disabled && cpu.value;
        items.textContent="";
        Array.prototype.slice.call(bank.options).sort(function(a,b) {
            return collator.compare(a.text,b.text);
        }).forEach(function(opt) {
            if (!opt.value) return;
            var group=groupOf(opt.value);
            var rating=ratings[opt.value];
            if (filter && group!==mine && rating!==filter) return;
            counts[group]=(counts[group] || 0)+1;
            if (isOriginal(group)) originalTotal++;
            else if (group!==mine) total++;
            var label=isOriginal(group) ? opt.text.replace(/^Original · /,"") : opt.text;
            if (query ? scope(group)!==scope(folder) || !label.toLowerCase().includes(query) : group!==folder) return;
            var b=document.createElement("button");
            b.type="button";
            b.title=opt.text;
            if (rating) {
                b.dataset.cpu=rating;
                b.title+=" · Relative CPU load: "+rating+" (ARM emulator)";
            }
            var id=opt.value.indexOf(pcPrefix)===0 ? opt.value.slice(pcPrefix.length) : "";
            if (id!=="" && Number(id)<48) {
                b.dataset.pc="PC "+id;
                b.title+=" · MIDI PC "+id+" · 1-based display "+(Number(id)+1);
            }
            var input = {6:"CV Gate",7:"CV Trigger"}[id];
            if (input) b.title += " (" + input + ")";
            b.dataset.uri=opt.value;
            b.appendChild(document.createElement("span")).textContent=label + (input ? " · " + input : "");
            b.disabled=locked() || opt.disabled;
            b.setAttribute("aria-pressed",String(opt.selected));
            if (opt.selected) selected=b;
            b.onclick=function(){ choose(opt.value); };
            items.appendChild(b);
        });
        branch.querySelector("small").textContent=total;
        originals.querySelector("small").textContent=originalTotal;
        tree.querySelectorAll("[data-folder]").forEach(function(b) {
            b.setAttribute("aria-pressed",String(b.dataset.folder===folder));
            b.querySelector("small").textContent=counts[b.dataset.folder] || 0;
        });
        tree.querySelector(".hb-results .hb-head span").textContent=query ? scope(folder) : folder;
        tree.querySelector(".hb-results small").textContent=items.children.length+(items.children.length===1?" sound":" sounds");
        if (!items.children.length)
            items.appendChild(document.createElement("p")).textContent=query || filter ?
                "No matching sounds.":"Save a sound in MOD settings to see it here.";
        if (selected && items.clientHeight) {
            var top=selected.offsetTop-items.offsetTop;
            if (top<items.scrollTop || top+selected.offsetHeight>items.scrollTop+items.clientHeight)
                items.scrollTop=top;
        }
    }
    function followSelection() {
        if (bank.value) {
            var scopeBefore=scope(folder);
            folder=groupOf(bank.value);
            if (cpu && folder!==mine && cpu.value!==ratings[bank.value]) cpu.value="";
            if (scope(folder)!==scopeBefore || !bank.selectedOptions.length ||
                bank.selectedOptions[0].text.toLowerCase().indexOf(search.value.toLowerCase().trim())<0)
                search.value="";
            if (folder!==mine) expand(isOriginal(folder),true);
        }
        showSounds();
    }
    bank.addEventListener("change",followSelection);
    root.querySelectorAll("[data-step]").forEach(function(button) {
        button.onclick = function() {
            var n = bank.options.length - 1;
            if (!n) return;
            var step = Number(button.dataset.step);
            var i = bank.selectedIndex;
            if (i < 1) i = step === 1 ? 0 : 1;
            choose(bank.options[1 + (i - 1 + step + n) % n].value);
        };
    });
    // MOD marks externally selected presets with a class, not a change event.
    new MutationObserver(function(records) {
        if (records.some(function(r){return r.target.tagName==="OPTION" && r.attributeName==="class";})) {
            var active = bank.querySelector("option.selected");
            bank.value = active ? active.value : "";
            followSelection();
        } else showSounds();
    }).observe(bank,{childList:true,attributes:true,attributeFilter:["class","disabled"],subtree:true});

    // Keep the quick selector and tree in step with saves, imports, renames
    // and deletions made in this instance's MOD settings window.
    var userList=event.settings && event.settings.find(".mod-preset-user")[0];
    if (userList) {
        new MutationObserver(function() {
            var active=userList.querySelector("[mod-uri].selected");
            var previous=bank.value;
            for (var i=bank.options.length-1;i>0;i--)
                if (groupOf(bank.options[i].value)===mine) bank.remove(i);
            userList.querySelectorAll('[mod-role=enumeration-option][mod-uri]').forEach(function(item) {
                var uri=item.getAttribute("mod-uri");
                if (!uri || groupOf(uri)!==mine) return;
                var opt=new Option(item.textContent.trim(),uri);
                opt.setAttribute("mod-role","enumeration-option");
                opt.setAttribute("mod-uri",uri);
                if (item===active) opt.className="selected";
                bank.add(opt);
            });
            bank.value=active ? active.getAttribute("mod-uri") : previous;
            if (bank.selectedIndex<0) bank.selectedIndex=0;
            followSelection();
        }).observe(userList,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:["mod-uri"]});
    }
    followSelection();
    event.ports.forEach(function(port) { state.update(port.symbol,port.value); });
}
