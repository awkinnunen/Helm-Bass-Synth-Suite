# SPDX-License-Identifier: GPL-3.0-or-later
"""Exercise the pedal in a real browser with MOD's widget code."""
import base64
import json
from pathlib import Path
import shutil
import sys
from PIL import Image
from playwright.sync_api import sync_playwright

gui = Path(sys.argv[1]) / "modgui"
mod = Path("mod-ui/html")
data = json.loads(Path("panel-data.json").read_text())
output = Path("out")
output.mkdir(exist_ok=True)
stage = """
function loadPanel(input) {
    window.desktop = {ParameterSet(){}, pedalboard:{pedalboard(){}}};
    window.SAMPLERATE = 48000;
    window.events = [];
    var effect = {uri:"urn:helm-bass:mod-dwarf:live-fast",gui:{iconTemplate:input.html,
        settingsTemplate:'<div class="mod-presets"><div class="mod-preset-user"></div></div>'},
        ports:{control:{input:input.ports,output:input.outputs}}, parameters:[],presets:input.presets};
    window.catalog = input.presets;
    window.gui = new GUI(effect, {
        loadDependencies:false, bypassed:false,
        change: (key,v)=>events.push([key,v]),
        presetLoad:function(uri) {
            var picked = input.presets.find(pr=>pr.uri===uri);
            for (var key in picked.values) gui.setPortWidgetsValue(key,picked.values[key],null,true);
            gui.selectPreset(uri);
            window.loaded = picked.label;
        }
    });
    gui.jsCallback = eval('(' + input.script + ')');
    gui.render(input.instance || '/graph/helm', function(icon, settings) {
        $('body').append(icon);
        window.ready = true;
    });
}
"""
with sync_playwright() as pw:
    chrome = shutil.which("google-chrome") or shutil.which("chromium") or shutil.which("brave-browser")
    browser = pw.chromium.launch(executable_path=chrome)
    page = browser.new_page(viewport={"width":850, "height":640})
    page.set_default_timeout(4000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: print("Chrome:", m.text[:350]))
    page.set_content('<!doctype html><body style="margin:22px;background:#14181e"></body>')
    for style in (mod/"css/main.css",mod/"css/pedals.css",gui/"panel.css"):
        page.add_style_tag(path=str(style))
    for src in ("lib/jquery-1.9.1.min.js","lib/jquery-ui-1.10.1.custom.min.js",
                "lib/jquery.ba-resize.min.js","lib/mustache.js","lib/sprintf-0.6.js","modgui.js"):
        page.add_script_tag(path=str(mod/"js"/src))
    page.add_script_tag(content=stage)
    fixture = dict(data,html=(gui/"icon.html").read_text(),script=(gui/"panel.js").read_text())
    page.evaluate("d => loadPanel(d)",fixture)
    page.wait_for_function("window.ready && !!gui.jsCallback")
    pedal = page.locator(".hb-fast")
    assert pedal.locator(".hb-brand").get_attribute("aria-label") == "Helm Bass"
    assert pedal.evaluate("""root => {
        let a = root.querySelector(".hb-brand").getBoundingClientRect();
        let b = root.querySelector(".hb-bank").getBoundingClientRect();
        return a.right < b.left && a.height < 50;
    }""")
    assert pedal.locator('[mod-role="input-control-port"]').count() == len(data["ports"]) - 1 == 233
    assert pedal.locator('[mod-role="presets"] option').count() == 324
    assert pedal.locator('[mod-role$="-port"]:not([mod-role="input-control-port"])').count()==8
    for patch in data["presets"]:
        page.select_option('[mod-role="presets"]',value=patch["uri"])
        assert page.evaluate("window.loaded")==patch["label"]
    page.click('[data-step="-1"]')
    assert page.evaluate("window.loaded")==data["presets"][-2]["label"]
    page.click('[data-step="1"]')
    assert page.evaluate("window.loaded")==data["presets"][-1]["label"]
    page.select_option('[mod-role="presets"]',label="MT Filtered Bass 1")
    page.wait_for_function('document.querySelector(".hb-guide span").textContent.includes("Bass In")')
    for tab in ("synth","voices","live","mix","morph","motion","matrix","routes","steps","rhythm","presets"):
        page.click(f'[data-tab="{tab}"]')
        assert pedal.get_attribute("data-view")==tab
        if tab=="morph":
            page.select_option('select[mod-port-symbol="morph_mode"]',value="1")
            assert page.evaluate('gui.controls.morph_mode.value')==1
            page.select_option('select[mod-port-symbol="morph_mode"]',value="2")
            page.evaluate('gui.setOutputPortValue("morph_monitor", 37)')
            page.wait_for_function('document.querySelector(".hb-capture em").textContent==="37%"')
            assert page.evaluate('gui.controls.morph_mode.value')==2
        if tab=="rhythm":
            page.select_option('select[mod-port-symbol="clock_source"]',value="1")
            page.wait_for_function('document.querySelector(".hb-clock-readout em").textContent==="FALLBACK"')
            page.evaluate('gui.setOutputPortValue("clock_monitor",97.5)')
            page.wait_for_function('document.querySelector(".hb-clock-readout b").textContent==="97.5"')
            assert pedal.locator(".hb-clock-readout em").inner_text()=="HOST"
            assert page.evaluate('gui.controls.beats_per_minute.value')==120
        clipped = pedal.evaluate("""root => Array.from(root.querySelectorAll(
            '.hb-folders,.hb-results,.hb-clock-readout,.hb-nav,.hb-step-clock,.hb-matrix-grid,.hb-step-grid,.hb-part,.hb-grid,.hb-dial,.hb-head,.hb-top,.hb-choices,.hb-shell,.hb-strip,.hb-waves,.hb-sources,.hb-triggers,.hb-sources button'))
            .filter(n=>n.clientWidth && (n.scrollWidth>n.clientWidth+2 || n.scrollHeight>n.clientHeight+2))
            .map(n=>[n.className,n.innerText.slice(0,20),n.clientWidth,n.scrollWidth,n.clientHeight,n.scrollHeight])""")
        if clipped: print("Overflow",tab,clipped)
        assert not clipped
        file = output / (tab+".png")
        pedal.screenshot(path=str(file))
        pedal.screenshot(path=str(output / (tab+".jpg")), type="jpeg", quality=92)
        print("Rendered",tab,Image.open(file).size)
    if len(sys.argv)>2:
        # Run tests/pair with HELM_METER=1 and HELM_FRAMES set to this file.
        # Pass actual patch:Set packets through MOD's decoder and JS callback.
        frames=Path(sys.argv[2]).read_text().splitlines()
        assert len(frames)>10
        page.click('[data-tab="synth"]')
        page.evaluate("""frames => {
            window.trace=frames.filter(f=>Number(f.split(':')[18])>0);
            window.feed=f=>gui.setReadableParameterValue('urn:helm-bass:mod-dwarf:live-fast#graphs','v','137-i-'+f);
            window.snap=id=>document.querySelector('.hb-'+document.querySelector('.hb-fast').dataset.view+' [data-plot="'+id+'"]').toDataURL();
            window.before=events.length;
        }""",frames)
        def changes(charts):
            return page.evaluate("""ids=>{
                const still=ids.map(snap), seen=new Set();
                for(const packet of trace){
                    feed(packet);
                    ids.forEach((key,i)=>{if(snap(key)!==still[i])seen.add(key)});
                    if(seen.size===ids.length)break;
                }
                return [...seen].sort();
            }""",charts)
        plots=['wave1','wave2','amp','fil','filter']
        assert changes(plots)==sorted(plots)
        assert page.evaluate("""() => {
            const rack=[...document.querySelectorAll('.hb-sources canvas:not([data-plot="mono_lfo_3"])')];
            const before=rack.map(c=>c.toDataURL());
            return rack.length===3 && trace.some(packet=>{
                feed(packet);
                return rack.every((c,i)=>c.toDataURL()!==before[i]);
            });
        }""")
        assert page.evaluate("""() => {
            const c=document.querySelector('.hbm-scope');
            const ctx=c.getContext('2d');
            return ctx.getImageData(0,0,c.width,c.height).data.some(x=>x) &&
                [...document.querySelectorAll('.hbm-meter i')].every(b=>b.offsetWidth>0) &&
                !document.querySelector('.hbm-peak').textContent.includes('∞');
        }""")
        page.evaluate("feed(trace.find(f=>Number(f.split(':')[3])>2000) || trace[4])")
        pedal.screenshot(path=str(output/'playing.jpg'),type='jpeg',quality=95)
        page.click('.hbm-toggle')
        assert not changes(plots)
        page.click('.hbm-toggle')
        page.click('[data-tab="motion"]')
        plots=['mono_lfo_1','mono_lfo_2','poly_lfo','mod']
        assert changes(plots)==sorted(plots)
        page.click('[data-tab="steps"]')
        assert changes(['pattern'])==['pattern']
        assert pedal.locator('.hb-playing').count()==1
        page.click('[data-tab="matrix"]')
        assert page.evaluate("""() => {
            for(const f of trace){
                feed(f);
                if([...document.querySelectorAll('.hb-matrix-titles b')].some(b=>parseFloat(b.style.getPropertyValue('--amount'))>0))return true;
            }
        }""")
        page.evaluate("feed(Array(137).fill(0).join(':'))")
        assert '∞' in pedal.locator('.hbm-peak').inner_text()
        assert page.evaluate('events.length===before')
        assert not errors,errors
        print("PASS MOD live meter frames, toggling, both channels, graph tabs and no parameter writes")
        page.click('[data-tab="presets"]')
    def browse(group):
        page.click(f'[data-folder="{group}"]')
        return pedal.locator(".hb-items button")
    def current():
        return pedal.locator('.hb-items button[aria-pressed=true]').inner_text()
    assert current()=="MT Filtered Bass 1"
    # Filtering must not change the loaded sound or remove user presets.
    ratings = json.loads(pedal.locator('.hb-items').get_attribute('data-ratings'))
    assert set(ratings) == {p["uri"] for p in data["presets"]}
    original_rows = pedal.locator('.hb-items button').evaluate_all("bs=>bs.map(b=>b.dataset.uri)")
    for level in ("Light","Medium","Heavy"):
        page.select_option('.hb-cpu',value=level)
        rows = pedal.locator('.hb-items button').evaluate_all("bs=>bs.map(b=>b.dataset.uri)")
        assert rows == [uri for uri in original_rows if ratings[uri]==level]
        assert page.evaluate("window.loaded")=="MT Filtered Bass 1"
    page.fill(".hb-search","no such patch")
    assert pedal.locator('.hb-items p').is_visible()
    page.fill(".hb-search","")
    page.select_option('.hb-cpu',value="")
    print("PASS CPU ratings and three load filters with search")
    page.click(".hb-original")
    assert pedal.locator(".hb-original small").text_content()=="274"
    assert browse("Original / Bass").count()==51
    page.fill(".hb-search","sf bass formant")
    pedal.locator(".hb-items button").click()
    assert page.evaluate("window.loaded")=="Original · SF Bass Formant"
    assert page.evaluate("gui.controls.formant_on.value")==1
    assert page.evaluate("gui.controls.route_3_target.value")==2
    # Exercise actual MOD widgets and host messages, including addressings.
    def point(selector, fraction=.5):
        b = pedal.locator(selector).bounding_box()
        return b["x"]+b["width"]*fraction,b["y"]+b["height"]*fraction
    def press_at(selector, fraction=.5):
        page.mouse.move(*point(selector,fraction))
        page.mouse.down()
    def release_at(selector):
        page.mouse.move(*point(selector),steps=6)
        page.mouse.up()
    rack = ".hb-sources "
    cutoff = '.hb-pot[mod-port-symbol="cut"]'
    depth = '[data-drop="3"] .hb-amount'
    original = page.evaluate("gui.controls.cut.value")
    page.click('[data-tab="motion"]')
    page.evaluate("events.length=0")
    press_at('.hb-motion canvas[data-plot="mono_lfo_1"]')
    page.mouse.move(*point('[data-tab="synth"]'),steps=5)
    page.wait_for_function('document.querySelector(".hb-fast").dataset.view==="synth"')
    page.mouse.move(*point(cutoff),steps=6)
    assert page.evaluate("events.length")==0
    assert pedal.locator('[data-drop="3"].hb-over').is_visible()
    assert pedal.locator('[data-drop="3"] .hb-ring').evaluate("n=>getComputedStyle(n).outlineStyle==='solid'")
    assert pedal.locator('[data-drop="4"] .hb-ring').evaluate("n=>getComputedStyle(n).outlineStyle==='dashed'")
    pedal.screenshot(path=str(output/"drag.png"))
    page.mouse.up()
    assert page.evaluate('events')==[['/graph/helm/route_5_'+key,val] for key,val in
                                     [('source',1),('target',3),('depth',20)]],page.evaluate('events')
    handle = pedal.locator(depth)
    assert handle.get_attribute("data-slot")=="5"
    assert handle.get_attribute("data-count")=="2"
    pedal.locator(rack+'[data-source="7"]').hover()
    assert pedal.locator('[data-tab="routes"].hb-connected').is_visible()
    assert pedal.locator('[data-drop="3"].hb-connected').is_visible()
    pedal.locator(cutoff).hover()
    assert pedal.locator('.hb-sources [data-source].hb-connected').count()==2
    pedal.screenshot(path=str(output/"linked.png"))
    assert handle.evaluate("el=>getComputedStyle(el).getPropertyValue('--route').trim().length>0")
    press_at(depth,.815)
    x,y = point(depth,.815)
    page.mouse.move(x,y+45,steps=6)
    page.mouse.up()
    assert page.evaluate("gui.controls.route_5_depth.value")<0
    assert page.evaluate("gui.controls.cut.value")==original
    press_at(depth,.815)
    page.mouse.up()
    assert pedal.locator('.hb-route-list button').count()==2
    pedal.screenshot(path=str(output/"modulation.png"))
    page.click('.hb-unlink')
    assert page.evaluate("events.slice(-3)")==[['/graph/helm/route_5_'+k,0] for k in ('depth','source','target')]
    assert handle.get_attribute("data-slot")=="4"
    page.evaluate("gui.disable('route_5_depth');events.length=0")
    press_at(rack+'[data-source="2"] canvas')
    release_at(cutoff)
    assert page.evaluate('events')==[['/graph/helm/route_6_'+key,val] for key,val in
                                     [('source',2),('target',3),('depth',20)]],page.evaluate('events')
    page.evaluate("gui.enable('route_5_depth')")
    assert page.evaluate("gui.controls.cut.value")==original
    print("PASS MOD modulation drag across tabs, bipolar depth, unlink, host assignment and existing preset routes")
    page.click('[data-tab="routes"]')
    pad = pedal.locator(".hb-vowels")
    box = pad.bounding_box()
    page.mouse.move(box['x']+8,box['y']+7)
    page.mouse.down()
    page.mouse.move(box['x']+box['width']*.75,box['y']+box['height']*.25,steps=6)
    page.mouse.up()
    page.wait_for_function("Math.abs(gui.controls.formant_x.value-.75)<.02 && Math.abs(gui.controls.formant_y.value-.25)<.02")
    page.wait_for_function("Math.abs(parseFloat(document.querySelector('.hb-vowels i').style.left)-75)<2")
    page.click('[data-tab="presets"]')
    page.select_option('[mod-role="presets"]',label="MT Filtered Bass 1")
    assert page.evaluate("gui.controls.formant_on.value")==0
    assert page.evaluate("gui.controls.route_3_target.value")==0
    assert pedal.locator(".hb-items").evaluate("n => n.scrollHeight <= n.clientHeight")
    assert pedal.locator(".hb-items button").all_inner_texts().index("COA Hard Bass 2") < pedal.locator(".hb-items button").all_inner_texts().index("COA Hard Bass 11")
    page.click(".hb-branch")
    assert not pedal.locator(".hb-categories").first.is_visible()
    page.click(".hb-branch")
    for group,n in (("Synth Bass",18),("Lead Synth",7),("Pad",3),("Keys",6),
                    ("Live + MIDI / CV",9),("Rhythmic",6)):
        assert browse(group).count()==n,group
    assert page.evaluate("window.loaded")=="MT Filtered Bass 1"
    pedal.locator('.hb-items button[data-pc="PC 26"]').click()
    assert current()=="CM Kleer Arp"
    assert page.evaluate("window.loaded")=="CM Kleer Arp"
    assert page.evaluate("gui.controls.arp_on.value")==1
    assert page.evaluate("gui.controls.clock_source.value")==1
    assert page.evaluate("gui.controls.delay_sync.value")==2
    page.evaluate('gui.selectPreset(catalog.find(p => p.label==="SF OSC 2").uri)')
    assert current()=="SF OSC 2"
    assert pedal.locator('[data-folder="Pad"]').get_attribute("aria-pressed")=="true"
    page.evaluate('gui.disable(":presets")')
    assert page.evaluate("""() => {
        document.querySelector('.hb-items button').click();
        document.querySelector('[data-step="1"]').click();
        return window.loaded;
    }""")=="CM Kleer Arp"
    page.evaluate('gui.enable(":presets")')
    assert browse("My presets").count()==0
    page.evaluate("""() => {
        catalog.push({uri:"urn:test:user",label:"Own & <Bass>",values:{cut:73}});
        window.userItem=$('<div mod-role="enumeration-option" mod-uri="urn:test:user" mod-path="/test"></div>')
            .text("Own & <Bass>").appendTo(gui.settings.find(".mod-preset-user"));
        gui.selectPreset("urn:test:user");
    }""")
    assert current()=="Own & <Bass>"
    pedal.locator('.hb-items button').click()
    assert page.evaluate("gui.controls.cut.value")==73
    page.evaluate('userItem.text("My second name")')
    assert current()=="My second name"
    page.evaluate('gui.selectPreset("");userItem.remove()')
    assert pedal.locator('[mod-role="presets"] option').count()==324
    assert browse("My presets").count()==0
    page.select_option('[mod-role="presets"]',label="MT Filtered Bass 1")
    assert current()=="MT Filtered Bass 1"
    page.click('[data-tab="rhythm"]')
    page.evaluate('gui.setOutputPortValue("clock_monitor",0)')
    page.wait_for_function('document.querySelector(".hb-clock-readout em").textContent==="FALLBACK"')
    page.select_option('select[mod-port-symbol="clock_source"]',value="0")
    page.wait_for_function('document.querySelector(".hb-clock-readout em").textContent==="LOCAL"')
    for tab,sym,val in [('mix','delay_sync',1),('mix','delay_tempo',8),('rhythm','arp_on',1),('rhythm','arp_pattern',2),
                        ('rhythm','stutter_on',1),('rhythm','stutter_tempo',4),
                        ('motion','poly_lfo_waveform',11), ('live','filter_lock',1),
                        ('synth','filter_style',2), ('synth','distortion_type',3)]:
        page.click(f'[data-tab="{tab}"]')
        page.select_option(f'select[mod-port-symbol="{sym}"]',value=str(val))
        assert page.evaluate(f'gui.controls.{sym}.value')==val, sym
    page.click('[data-tab="mix"]')
    assert pedal.locator(".hb-channel .hb-dial").count()==10
    assert pedal.locator('.hb-mix [data-level]').count()==4
    page.evaluate("gui.setPortWidgetsValue('osc_1_volume',.25,null,true); events.length=0")
    press_at('.hb-mix .hb-pot[mod-port-symbol="osc_1_volume"]')
    page.mouse.move(*point('[data-pan="osc_1_pan"]'),steps=5)
    page.mouse.up()
    gain=page.evaluate("gui.controls.osc_1_volume.value")
    assert gain>.25 and page.evaluate("events.some(e=>e[0].endsWith('/osc_1_volume'))")
    page.click('[data-tab="synth"]')
    assert page.evaluate("gui.controls.osc_1_volume.value")==gain
    assert pedal.locator('.hb-synth .hb-pot[mod-port-symbol="osc_1_volume"]').is_visible()
    page.select_option('[mod-role="presets"]',label="MT Filtered Bass 1")
    page.click('[data-tab="mix"]')
    press_at(rack+'[data-source="1"] canvas')
    release_at('.hb-mix .hb-pot[mod-port-symbol="osc_1_pan"]')
    assert page.evaluate("gui.controls.route_1_target.value")==50
    assert page.evaluate("gui.controls.route_1_source.value")==1
    assert page.evaluate("gui.controls.osc_1_pan.value")==0
    page.keyboard.press("Escape")
    press_at('[data-drop="50"] .hb-amount',.815)
    page.mouse.up()
    page.click(".hb-unlink")
    assert page.evaluate("gui.controls.route_1_source.value===0")
    print("PASS MOD mixer host level round trip and LFO to pan")
    page.click('[data-tab="motion"]')
    assert pedal.locator('.hb-sources [data-source="12"] small').inner_text()=="Steps"
    page.select_option('select[mod-port-symbol="mono_lfo_3_sync"]',value="0")
    page.select_option('select[mod-port-symbol="mono_lfo_3_waveform"]',value="12")
    assert page.evaluate('gui.controls.mono_lfo_3_waveform.value===12 && gui.controls.mono_lfo_3_sync.value===0')
    page.click('[data-tab="synth"]')
    for n in (1,2):
        symbol = f"wt_{n}_position"
        graph = pedal.locator(f'.hb-synth [data-plot="wave{n}"]')
        bank_shapes = set()
        for shape in range(11,15):
            page.select_option(f'select[mod-port-symbol="wave{n}"]',value=str(shape))
            page.evaluate("()=>new Promise(requestAnimationFrame)")
            bank_shapes.add(graph.evaluate("n=>n.toDataURL()"))
        assert len(bank_shapes)==4
        page.evaluate("k=>gui.setPortWidgetsValue(k,.75,null,true)",symbol)
        page.evaluate("()=>new Promise(requestAnimationFrame)")
        assert graph.evaluate("n=>n.toDataURL()") not in bank_shapes
        press_at(rack+'[data-source="12"] canvas')
        release_at(f'.hb-pot[mod-port-symbol="{symbol}"]')
        assert page.evaluate(f"gui.controls.route_{n}_source.value===12 && gui.controls.route_{n}_target.value==={59+n}")
        page.keyboard.press("Escape")
    pedal.screenshot(path=str(output/"wavetable.png"))
    page.click('[data-tab="steps"]')
    page.select_option('select[mod-port-symbol="sf_on"]',value="1")
    page.click('.hb-setup')
    assert page.evaluate("gui.controls.mode.value===3 && gui.controls.shift.value===24 && gui.controls.osc_1_transpose.value===11 && gui.controls.mx_pitch_steps.value===24")
    page.select_option('select[mod-port-symbol="sf_root"]',value="6")
    page.select_option('select[mod-port-symbol="sf_scale"]',value="12")
    assert page.evaluate("gui.controls.sf_root.value===6 && gui.controls.sf_scale.value===12")
    assert pedal.locator("[data-follow]").count()==32
    page.evaluate("gui.setPortWidgetsValue('step_seq_00',0,null,true)")
    page.wait_for_selector('[data-follow="0"][data-pitch="F♯4"]')
    page.wait_for_selector('[data-follow="1"][data-pitch="JT"]')
    # C major has no F sharp. At a tie, the DSP snaps to the lower note.
    page.select_option('select[mod-port-symbol="sf_root"]',value="0")
    page.select_option('select[mod-port-symbol="sf_scale"]',value="1")
    page.wait_for_selector('[data-follow="0"][data-pitch="F4"]')
    assert page.evaluate("gui.controls.step_seq_00.value")==0
    pedal.screenshot(path=str(output/"static-follow.png"))
    for start,key in ((0,"sf_mask_lo"),(16,"sf_mask_hi")):
        page.evaluate("k=>gui.setPortWidgetsValue(k,43690,null,true)",key)
        page.click(f'[data-follow="{start}"]')
        page.click(f'[data-follow="{start+15}"]')
        assert page.evaluate(f"gui.controls.{key}.value")==(43690 ^ 32769)
        page.evaluate("k=>gui.setPortWidgetsValue(k,0,null,true)",key)
        page.wait_for_selector(f'[data-follow="{start}"][aria-pressed="false"]')
        page.evaluate("k=>gui.disable(k)",key)
        page.click(f'[data-follow="{start}"]')
        assert page.evaluate(f"gui.controls.{key}.value")==0
        page.evaluate("k=>gui.enable(k)",key)
    for policy,count in ((2,32),(1,0),(0,0)):
        page.select_option('select[mod-port-symbol="sf_policy"]',value=str(policy))
        page.evaluate("()=>new Promise(requestAnimationFrame)")
        assert pedal.locator('[data-follow][aria-pressed="true"]').count()==count
        assert pedal.locator('[data-follow]:disabled').count()==(32 if policy else 0)
    page.select_option('[mod-role="presets"]',label="MT Filtered Bass 1")
    assert page.evaluate("gui.controls.sf_on.value===0 && gui.controls.sf_mask_lo.value===43690 && gui.controls.sf_mask_hi.value===43690")
    print("PASS WT curves, LFO 3 routes, Static/Follow masks, policy, host lock and preset restore")
    for tab,sym in [('mix','osc_1_pan'),('steps','step_seq_31'),('matrix','mx_cut_steps'),('morph','morph_amount')]:
        page.click(f'[data-tab="{tab}"]')
        dial=pedal.locator(f'.hb-pot[mod-port-symbol="{sym}"]')
        box=dial.bounding_box()
        page.mouse.move(box['x']+16,box['y']+16)
        page.mouse.down()
        page.mouse.move(box['x']+16,box['y']-15,steps=6)
        page.mouse.up()
        assert page.evaluate(f'gui.controls.{sym}.value')>0,sym
    page.click('[data-tab="synth"]')
    page.select_option('[mod-port-symbol="wave1"]',value="1")
    assert page.evaluate("gui.controls.wave1.value")==1
    knob=page.locator('.hb-pot[mod-port-symbol="cut"]')
    bounds = knob.bounding_box()
    x,y = bounds['x']+16,bounds['y']+16
    initial = page.evaluate("gui.controls.cut.value")
    page.mouse.move(x,y)
    page.mouse.down()
    page.mouse.move(x,y-30,steps=6)
    page.mouse.up()
    assert page.evaluate("gui.controls.cut.value") > initial
    page.click('[mod-role="bypass"]')
    assert page.evaluate('gui.controls[":bypass"].value') == 1

    # Simulate the board's scaled canvas. Only the controls should expand,
    # with the original ports and selection still present on return.
    page.click('[mod-role="bypass"]')
    page.set_viewport_size({"width":1440, "height":900})
    pedal.evaluate("n => n.parentElement.style.transform='scale(0.75)'")
    bounds = pedal.bounding_box()
    full = pedal.locator(".hb-fullscreen")
    active = ".hb-fullscreen[aria-pressed=true]"
    closed = ".hb-fullscreen[aria-pressed=false]"
    panel = pedal.locator(".hb-shell")
    fits = """() => {
        const r = document.querySelector('.hb-shell').getBoundingClientRect();
        return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight &&
            Math.abs(r.width/744 - r.height/562) < .001 &&
            Math.min(r.left, r.top) < 10;
    }"""
    page.click('[data-tab="voices"]')
    preset = page.locator('[mod-role="presets"]').input_value()
    event_count = page.evaluate("events.length")
    full.click()
    page.wait_for_selector(active)
    assert page.evaluate("document.fullscreenElement === document.querySelector('.hb-stage')")
    page.wait_for_function(fits)
    assert panel.bounding_box()['width'] > 1100
    assert pedal.get_attribute("data-view") == "voices"
    assert page.evaluate("events.length") == event_count
    page.mouse.move(1,1)
    page.screenshot(path=str(output/"fullscreen.png"))
    page.click('[data-tab="synth"]')
    page.select_option('select[mod-port-symbol="wave1"]',value="2")
    assert page.evaluate("gui.controls.wave1.value")==2
    box = knob.bounding_box()
    initial = page.evaluate("gui.controls.cut.value")
    x,y = box["x"]+box["width"]/2, box["y"]+box["height"]/2
    page.mouse.move(x,y)
    page.mouse.down()
    page.mouse.move(x,y+30,steps=6)
    page.mouse.up()
    assert page.evaluate("gui.controls.cut.value") < initial
    press_at(rack+'[data-source="3"] canvas')
    release_at(cutoff)
    assert page.evaluate("gui.controls.route_1_source.value===3 && gui.controls.route_1_target.value===3")
    press_at(depth,.815)
    page.mouse.up()
    page.click('.hb-unlink')
    assert page.evaluate("gui.controls.route_1_source.value===0")
    page.set_viewport_size({"width":650, "height":880})
    page.wait_for_function(fits)
    assert panel.bounding_box()['width'] < 650
    full.click()
    page.wait_for_selector(closed)
    assert not page.evaluate("document.fullscreenElement")
    page.set_viewport_size({"width":1440, "height":900})
    assert pedal.bounding_box() == bounds
    assert pedal.get_attribute("data-view") == "synth"
    assert page.locator('[mod-role="presets"]').input_value() == preset
    assert page.evaluate("gui.controls.wave1.value")==2
    full.click()
    page.wait_for_selector(active)
    page.evaluate("document.exitFullscreen()")
    page.wait_for_selector(closed)
    # Embedding policies can reject the request despite API availability.
    pedal.locator(".hb-stage").evaluate("n => n.requestFullscreen=() => Promise.reject(new Error('blocked'))")
    full.click()
    page.wait_for_selector(active)
    page.wait_for_function(fits)
    page.keyboard.press("Escape")
    page.wait_for_selector(closed)
    assert pedal.bounding_box() == bounds
    assert page.evaluate('gui.controls[":bypass"].value') == 0
    page.evaluate("d => loadPanel(d)",dict(fixture,instance="/graph/helm_2"))
    second = pedal.nth(1)
    second.evaluate("n => n.style.left='400px'")
    second.locator(".hb-fullscreen").click()
    second.locator(active).wait_for()
    second.locator('[data-tab="voices"]').click()
    assert pedal.first.get_attribute("data-view") == "synth"
    assert pedal.first.locator(closed).is_visible()
    second.locator(".hb-fullscreen").click()
    second.locator(closed).wait_for()
    assert pedal.first.bounding_box() == bounds
    print("PASS full screen, resize, state, host exit, popover fallback and two instances")
    assert not errors, errors[:4]
    assert page.evaluate('!!gui.jsCallback')
    print("PASS MOD GUI: 233 controls, 8 jacks, 11 pages, 323 presets, user bank, host clock, arrows, knob drag, waveform and bypass")
    browser.close()

shutil.copyfile(output/"synth.png",gui/"screenshot.png")
thumb = Image.open(gui/"screenshot.png")
thumb.thumbnail((256,256), Image.Resampling.LANCZOS)
thumb.save(gui/"thumbnail.png")
