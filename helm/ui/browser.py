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
    gui.render('/graph/helm', function(icon, settings) {
        $('body').append(icon);
        window.ready = true;
    });
}
"""
with sync_playwright() as pw:
    chrome = shutil.which("google-chrome") or shutil.which("chromium")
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
    page.evaluate("d => loadPanel(d)",dict(data,html=(gui/"icon.html").read_text(),
                                            script=(gui/"panel.js").read_text()))
    page.wait_for_function("window.ready && !!gui.jsCallback")
    pedal = page.locator(".hb-fast")
    assert pedal.locator(".hb-brand").get_attribute("aria-label") == "Helm Synth for bass"
    assert pedal.evaluate("""root => {
        let a = root.querySelector(".hb-brand").getBoundingClientRect();
        let b = root.querySelector(".hb-bank").getBoundingClientRect();
        return a.right < b.left && a.height < 50;
    }""")
    assert pedal.locator('[mod-role="input-control-port"]').count() == len(data["ports"]) - 1 == 166
    assert pedal.locator('[mod-role="presets"] option').count() == 49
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
    for tab in ("synth","voices","live","motion","matrix","steps","rhythm","presets"):
        page.click(f'[data-tab="{tab}"]')
        assert pedal.get_attribute("data-view")==tab
        if tab=="rhythm":
            page.select_option('select[mod-port-symbol="clock_source"]',value="1")
            page.wait_for_function('document.querySelector(".hb-clock-readout em").textContent==="FALLBACK"')
            page.evaluate('gui.setOutputPortValue("clock_monitor",97.5)')
            page.wait_for_function('document.querySelector(".hb-clock-readout b").textContent==="97.5"')
            assert pedal.locator(".hb-clock-readout em").inner_text()=="HOST"
            assert page.evaluate('gui.controls.beats_per_minute.value')==120
        clipped = pedal.evaluate("""root => Array.from(root.querySelectorAll(
            '.hb-folders,.hb-results,.hb-clock-readout,.hb-nav,.hb-step-clock,.hb-matrix-grid,.hb-step-grid,.hb-part,.hb-grid,.hb-dial,.hb-head,.hb-top,.hb-choices,.hb-shell,.hb-strip,.hb-waves'))
            .filter(n=>n.clientWidth && (n.scrollWidth>n.clientWidth+2 || n.scrollHeight>n.clientHeight+2))
            .map(n=>[n.className,n.innerText.slice(0,20),n.clientWidth,n.scrollWidth,n.clientHeight,n.scrollHeight])""")
        if clipped: print("Overflow",tab,clipped)
        assert not clipped
        file = output / (tab+".png")
        pedal.screenshot(path=str(file))
        pedal.screenshot(path=str(output / (tab+".jpg")), type="jpeg", quality=92)
        print("Rendered",tab,Image.open(file).size)
    def browse(group):
        page.click(f'[data-folder="{group}"]')
        return pedal.locator(".hb-items button")
    def current():
        return pedal.locator('.hb-items button[aria-pressed=true]').inner_text()
    assert current()=="MT Filtered Bass 1"
    assert pedal.locator(".hb-items").evaluate("n => n.scrollHeight <= n.clientHeight")
    assert pedal.locator(".hb-items button").all_inner_texts().index("COA Hard Bass 2") < pedal.locator(".hb-items button").all_inner_texts().index("COA Hard Bass 11")
    page.click(".hb-branch")
    assert not pedal.locator(".hb-categories").is_visible()
    page.click(".hb-branch")
    for group,n in (("Synth Bass",18),("Lead Synth",7),("Pad",3),("Keys",6),
                    ("Live + MIDI / CV",8),("Rhythmic",6)):
        assert browse(group).count()==n,group
    assert page.evaluate("window.loaded")=="MT Filtered Bass 1"
    pedal.locator('.hb-items button[title="CM Kleer Arp"]').click()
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
    assert pedal.locator('[mod-role="presets"] option').count()==49
    assert browse("My presets").count()==0
    page.select_option('[mod-role="presets"]',label="MT Filtered Bass 1")
    assert current()=="MT Filtered Bass 1"
    page.click('[data-tab="rhythm"]')
    page.evaluate('gui.setOutputPortValue("clock_monitor",0)')
    page.wait_for_function('document.querySelector(".hb-clock-readout em").textContent==="FALLBACK"')
    page.select_option('select[mod-port-symbol="clock_source"]',value="0")
    page.wait_for_function('document.querySelector(".hb-clock-readout em").textContent==="LOCAL"')
    for tab,sym,val in [('live','delay_sync',1),('live','delay_tempo',8),('rhythm','arp_on',1),('rhythm','arp_pattern',2),
                        ('rhythm','stutter_on',1),('rhythm','stutter_tempo',4),
                        ('motion','poly_lfo_waveform',11), ('live','filter_lock',1),
                        ('synth','filter_style',2), ('synth','distortion_type',3)]:
        page.click(f'[data-tab="{tab}"]')
        page.select_option(f'select[mod-port-symbol="{sym}"]',value=str(val))
        assert page.evaluate(f'gui.controls.{sym}.value')==val, sym
    for tab,sym in [('steps','step_seq_31'),('matrix','mx_cut_steps')]:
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
    assert not errors, errors[:4]
    assert page.evaluate('!!gui.jsCallback')
    print("PASS MOD GUI: 166 controls, 8 jacks, 8 pages, 48 presets, user bank, host clock, arrows, knob drag, waveform and bypass")
    browser.close()

shutil.copyfile(output/"synth.png",gui/"screenshot.png")
thumb = Image.open(gui/"screenshot.png")
thumb.thumbnail((256,256), Image.Resampling.LANCZOS)
thumb.save(gui/"thumbnail.png")
