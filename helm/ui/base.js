function (event) {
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
    var hint = root.querySelector(".hb-guide span");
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
    function refresh() {
        pending = false;
        var mode = Math.round(values.mode);
        var tips = {
            presets: ["MIDI input · Select JT Live for the five-cable bass setup.", "CV Gate · Sustain requires a held gate. Select JT Live for bass.", "CV Trigger · Use JT Sync for short notes.", "JT Live · Audio, pitch, envelope and trigger. Connect FAD for crossfade."][mode],
            motion:"Set a depth in Matrix to hear an LFO or the mod envelope. Beat divisions follow Rhythm.",
            matrix:"Columns are sources. Turn right for positive depth or left for negative. Zero disconnects a route.",
            steps:"Set a Steps depth in Matrix. Length sets the active steps. Tempo follows Rhythm.",
            rhythm: mode===0 ? "Hold a MIDI chord. Repeat sets the loop length. Resample captures fresh audio." :
                "One bass note runs across Octaves. Repeat loops the audio until the next Resample.",
            live:mode===3 && values.filter_lock ? "Filter Lock restarts the filter envelope on pitch lock. Enable Filter and raise Sweep." : guidance[mode],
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
        hint.textContent = tips[root.dataset.view] || guidance[mode];
        var page = root.querySelector(".hb-" + root.dataset.view);
        page.querySelectorAll("canvas").forEach(draw);
        function dim(selector, inactive) {
            var node = root.querySelector(selector);
            if (node) node.classList.toggle("hb-dim", inactive);
        }
        var v=values;
        function dial(key,inactive) {
            root.querySelector('.hb-pot[mod-port-symbol="'+key+'"]').closest(".hb-dial").classList.toggle("hb-dim", !!inactive);
        }
        dial('beats_per_minute',tempo.follow);
        dim('select[mod-port-symbol="filter_shelf"]',v.filter_style!==2);
        dial('filter_blend',v.filter_style===2);
        ['mono_lfo_1','mono_lfo_2','poly_lfo','step_sequencer','arp','stutter','stutter_resample'].forEach(function(k) {
            dial((k==="step_sequencer"?"step":k)+"_frequency",v[k+"_sync"]);
            dim('select[mod-port-symbol="'+k+'_tempo"]',!v[k+"_sync"]);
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
        if ((symbol === "clock_monitor" || symbol === "morph_monitor") && values[symbol] === value) return;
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
        }
        if (!pending) {
            pending = true;
            requestAnimationFrame(refresh);
        }
    };
    root.querySelectorAll("[data-tab]").forEach(function(button) {
        button.onclick = function() {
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
    var mine = "My presets";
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
    function expand(open) {
        branch.setAttribute("aria-expanded",String(open));
        categories.hidden = !open;
    }
    branch.onclick = function() { expand(categories.hidden); };
    // Follow the bank order in the metadata without reordering MOD's selector.
    JSON.parse(tree.querySelector(".hb-results").dataset.order).forEach(function(label) {
        var b=document.createElement("button");
        b.type="button";
        b.dataset.folder=label;
        b.textContent=label;
        b.appendChild(document.createElement("small"));
        categories.appendChild(b);
    });
    tree.querySelectorAll("[data-folder]").forEach(function(b) {
        b.onclick=function() {
            folder=b.dataset.folder;
            items.scrollTop=0;
            showSounds();
        };
    });
    var collator = new Intl.Collator("en",{numeric:true,sensitivity:"base"});
    function showSounds() {
        var counts=Object.create(null), total=0, selected=null;
        items.textContent="";
        Array.prototype.slice.call(bank.options).sort(function(a,b) {
            return collator.compare(a.text,b.text);
        }).forEach(function(opt) {
            if (!opt.value) return;
            var group=groupOf(opt.value);
            counts[group]=(counts[group] || 0)+1;
            if (group!==mine) total++;
            if (group!==folder) return;
            var b=document.createElement("button");
            b.type="button";
            b.title=opt.text;
            var input = {3:"MIDI",4:"MIDI",6:"CV Gate",7:"CV Trigger"}[opt.value.split(":preset-")[1]];
            if (input) b.title += " (" + input + ")";
            b.dataset.uri=opt.value;
            b.appendChild(document.createElement("span")).textContent=opt.text + (input ? " · " + input : "");
            b.disabled=locked() || opt.disabled;
            b.setAttribute("aria-pressed",String(opt.selected));
            if (opt.selected) selected=b;
            b.onclick=function(){ choose(opt.value); };
            items.appendChild(b);
        });
        branch.querySelector("small").textContent=total;
        tree.querySelectorAll("[data-folder]").forEach(function(b) {
            b.setAttribute("aria-pressed",String(b.dataset.folder===folder));
            b.querySelector("small").textContent=counts[b.dataset.folder] || 0;
        });
        tree.querySelector(".hb-results .hb-head span").textContent=folder;
        tree.querySelector(".hb-results small").textContent=(counts[folder] || 0)+(counts[folder]===1?" sound":" sounds");
        if (!items.children.length)
            items.appendChild(document.createElement("p")).textContent="Save a sound in MOD settings to see it here.";
        if (selected && items.clientHeight) {
            var top=selected.offsetTop-items.offsetTop;
            if (top<items.scrollTop || top+selected.offsetHeight>items.scrollTop+items.clientHeight)
                items.scrollTop=top;
        }
    }
    function followSelection() {
        if (bank.value) {
            folder=groupOf(bank.value);
            if (folder!==mine) expand(true);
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
