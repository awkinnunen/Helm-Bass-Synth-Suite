// SPDX-License-Identifier: GPL-3.0-or-later
function setupRouting(root,event,api,state,values,hint) {
    const tiles = root.querySelectorAll(".hb-sources button small");
    const rate = small => {
        const key=small.parentNode.querySelector("canvas").dataset.plot;
        const sync=values[key+"_sync"];
        const choices=root.querySelector('select[mod-port-symbol="'+key+'_tempo"]').options;
        const label=sync===4 ? "Steps" : sync ? choices[values[key+"_tempo"]]?.text+["",""," D"," T"][sync]
                         : +Number(values[key+"_frequency"]).toFixed(2)+" Hz";
        if (small.textContent!==label) small.textContent=label;
    };
    const shell = root.querySelector(".hb-shell");
    const sources = [...shell.querySelectorAll("[data-source]")];
    const slots = [...shell.querySelectorAll(".hb-cable[data-slot]")].map(row=>{
        const prefix="route_"+row.dataset.slot+"_";
        return {row,prefix,number:row.dataset.slot,controls:[...row.querySelectorAll('[mod-role="input-control-port"]')]};
    });
    if (!api?.set_port_value || !window.PointerEvent || !slots.length)
        return {refresh(){tiles.forEach(rate);},changed(){}};

    const sourceNames=slots[0].controls[0].options, targetNames=slots[0].controls[1].options;
    const sourceName=id=>sourceNames[id].text;
    const targetName=id=>targetNames[id].text;
    // MOD can start its GUI while the icon is detached. Let CSS resolve
    // the palette after insertion, including for preset routes on startup.
    const colors={};
    for (const tile of sources) {
        const id=tile.dataset.source;
        colors[id]="var(--hb-source-"+id+")";
        tile.style.setProperty("--src",colors[id]);
    }
    const part=(slot,field)=>values[slot.prefix+field];
    const routesFor=id=>slots.filter(s=>part(s,"target")===id && part(s,"source"));
    const free=slot=>["source","target","depth"].every(k=>part(slot,k)===0);
    const writable=el=>!el.disabled && !el.classList.contains("disabled") &&
        event.icon.find('[mod-role="input-control-port"][mod-port-symbol="'+el.getAttribute("mod-port-symbol")+'"]').data("enabled")!==false;
    const usable=slot=>slot.controls.every(writable);
    const pct=v=>(v>0?"+":"")+(+v.toFixed(1))+"%";
    let dirty=true, selected=0, gesture=null, hovered=null, tabTimer=0, messageTimer=0;
    let editor=null, internal=false, savedHint="";
    const focusRoute=new Map();

    function write(slot,k,v) {
        const key=slot.prefix+k;
        if (values[key]===v) return;
        // MOD does not echo changes originating in the panel. Web does.
        internal=true;
        try {
            api.set_port_value(key,v);
            if (values[key]!==v) state.update(key,v);
        } finally { internal=false; }
    }

    // Keep the modulation handle outside the original knob's hit area.
    const targets=new Map();
    for (const port of shell.querySelectorAll("[data-destination]")) {
        const id=+port.dataset.destination;
        const dial=port.closest(".hb-dial");
        let body=dial;
        if (!body) {
            body=document.createElement("span");
            body.className="hb-choice-target";
            port.before(body);
            body.append(port);
        }
        body.dataset.drop=String(id);
        const handle=document.createElement("button");
        handle.type="button";
        handle.className="hb-amount"+(dial?"":" hb-pin");
        handle.hidden=true;
        handle.setAttribute("aria-label","Edit modulation of "+targetName(id));
        (dial?port.parentElement:body).append(handle);
        targets.set(id,{id,body,port,handle,needsTab:dial && !port.hasAttribute("tabindex")});
    }
    const tabs=[...shell.querySelectorAll("[data-tab]")].map(tab=>({
        tab,page:shell.querySelector(".hb-"+tab.dataset.tab)
    }));
    for (const t of targets.values()) {
        const key=t.port.getAttribute("mod-port-symbol");
        t.pages=tabs.filter(({page})=>page?.contains(t.body) || page?.querySelector('[data-level="'+key+'"]'));
    }

    // Trace an existing connection in either direction without changing it.
    const lit=new Set();
    function highlight(el,id) {
        if(!el)return;
        el.style.setProperty("--link",colors[id]);
        el.classList.add("hb-connected");
        lit.add(el);
    }
    function clearLinks(){
        for(const el of lit){
            el.classList.remove("hb-connected");
            el.style.removeProperty("--link");
        }
        lit.clear();
    }
    function trace(id,t) {
        clearLinks();
        for(const s of slots) {
            const src=part(s,"source"),dst=targets.get(part(s,"target"));
            if(!src || !dst || (id?src!==id:dst!==t))continue;
            if(id) {
                highlight(dst.body,src);
                for(const item of dst.pages)highlight(item.tab,src);
            } else {
                for(const tile of sources)if(+tile.dataset.source===src)highlight(tile,src);
            }
        }
    }
    function preview(node,id,t) {
        const enter=e=>{if(e.pointerType!=="touch" && !selected && !gesture && !editor)trace(id,t);};
        const leave=()=>{if(!selected && !gesture)clearLinks();};
        node.addEventListener("pointerenter",enter);
        node.addEventListener("pointerleave",leave);
        node.addEventListener("focusin",enter);
        node.addEventListener("focusout",leave);
    }
    for(const node of sources)preview(node,+node.dataset.source);
    for(const t of targets.values())preview(t.body,0,t);

    const pop=document.createElement("div");
    pop.className="hb-route-tip";
    pop.setAttribute("role","status");
    pop.hidden=true;
    shell.append(pop);
    function position(el,at,offset) {
        const r=shell.getBoundingClientRect(), scale=r.width/shell.offsetWidth;
        const x=(at.x-r.left)/scale, y=(at.y-r.top)/scale;
        el.style.left=Math.max(6,Math.min(x-el.offsetWidth/2,shell.offsetWidth-el.offsetWidth-6))+"px";
        const top=Math.max(0,-r.top/scale)+6;
        const bottom=Math.min(shell.offsetHeight,(window.innerHeight-r.top)/scale)-6;
        const above=y-el.offsetHeight-offset,below=y+offset;
        const preferred=above>=top?above:below;
        el.style.top=Math.max(top,Math.min(preferred,bottom-el.offsetHeight))+"px";
    }
    const center=el=>{
        const box=el.getBoundingClientRect();
        return {x:box.left+box.width/2,y:box.top+box.height/2};
    };
    function hideTip(){clearTimeout(messageTimer);pop.hidden=true;}
    function show(text,at,color,brief=false,offset=brief?42:22) {
        clearTimeout(messageTimer);
        if (pop.textContent!==text) pop.textContent=text;
        pop.style.setProperty("--route",color);
        pop.hidden=false;
        position(pop,at,offset);
        if (brief) messageTimer=setTimeout(hideTip,1750);
    }
    function info(slot) {
        return sourceName(part(slot,"source"))+" → "+targetName(part(slot,"target"))+"  "+pct(part(slot,"depth"));
    }
    function paint(target) {
        const {id,handle,body}=target, rows=routesFor(id);
        const slot=rows.find(s=>part(s,"source")===selected)||rows.find(s=>focusRoute.get(id)===s)||rows[0];
        handle.hidden=!slot;
        body.classList.toggle("hb-linked-target",!!slot);
        if (!slot) { focusRoute.delete(id); return; }
        const depth=part(slot,"depth");
        handle.style.setProperty("--route",colors[part(slot,"source")]);
        handle.style.setProperty("--start",Math.min(depth*1.52,0)+"deg");
        handle.style.setProperty("--end",Math.max(depth*1.52,0)+"deg");
        handle.dataset.slot=slot.number;
        handle.dataset.count=rows.length>1?String(rows.length):"";
        handle.setAttribute("aria-label",info(slot)+". Drag for depth, click to edit.");
        handle.title=rows.map(info).join("\n")+"\nDrag up or down for depth. Click to edit or remove.";
    }
    function mark() {
        for (const t of targets.values()) paint(t);
        for (const slot of slots) {
            const id=part(slot,"source");
            slot.row.style.setProperty("--linked",id?colors[id]:"");
        }
        dirty=false;
    }
    function choose(id) {
        if(id && !selected)savedHint=hint.textContent;
        if(!id && selected)hint.textContent=savedHint;
        selected=id;
        watch(!!(selected||editor||gesture));
        shell.classList.toggle("hb-routing",!!id);
        shell.style.setProperty("--pick",colors[id]||"");
        for (const el of sources) el.setAttribute("aria-pressed",String(+el.dataset.source===id));
        if(id)trace(id);
        else clearLinks();
        for (const {tab,page} of tabs) {
            tab.classList.toggle("hb-has-targets",!!id && !!page?.querySelector("[data-drop],[data-level]"));
        }
        for(const target of targets.values()) {
            const accepts=!!id && writable(target.port);
            target.body.classList.toggle("hb-accepts",accepts);
            if(target.needsTab && !target.port.hasAttribute("role")) {
                if(accepts)target.port.tabIndex=0;
                else target.port.removeAttribute("tabindex");
            }
            target.body.classList.remove("hb-over");
        }
        mark();
    }
    function closeEditor() {
        if(!editor)return;
        editor.box.remove();
        editor=null;
        watch(!!(selected||gesture));
    }
    function openEditor(t,slot) {
        closeEditor();
        hideTip();
        clearLinks();
        const box=document.createElement("div");
        box.className="hb-route-edit";
        box.setAttribute("role","group");
        box.setAttribute("aria-label","Edit modulation");
        box.innerHTML='<div><strong></strong><button type="button" class="hb-edit-close" aria-label="Close">×</button></div>'+
          '<div class="hb-route-list"></div><div><input type="range" min="-100" max="100" step="0.1" aria-label="Modulation depth"><output></output></div>'+
          '<button type="button" class="hb-unlink">Remove route</button>';
        shell.append(box);
        const list=box.querySelector(".hb-route-list"), rail=box.querySelector("input");
        const rows=routesFor(t.id);
        const source=part(slot,"source");
        const title=targetName(t.id);
        focusRoute.set(t.id,slot);
        paint(t);
        box.style.setProperty("--route",colors[source]);
        box.querySelector("strong").textContent=title+" · Route "+slot.number;
        box.querySelector(".hb-edit-close").onclick=closeEditor;
        for(const s of rows) {
            const b=document.createElement("button");
            b.type="button";
            b.textContent=sourceName(part(s,"source"));
            b.style.setProperty("--route",colors[part(s,"source")]);
            b.setAttribute("aria-pressed",String(s===slot));
            b.onclick=()=>openEditor(t,s);
            list.append(b);
        }
        const remove=box.querySelector(".hb-unlink");
        function sync() {
            if(part(slot,"source")!==source || part(slot,"target")!==t.id){closeEditor();return;}
            rail.value=part(slot,"depth");
            box.querySelector("output").textContent=pct(part(slot,"depth"));
            rail.disabled=!writable(slot.controls[2]);
            remove.disabled=!usable(slot);
        }
        rail.oninput=()=>{
            if(writable(slot.controls[2]))write(slot,"depth",+rail.value);
        };
        remove.onclick=()=>{
            if(!usable(slot))return;
            closeEditor();
            // Silence first, then release the slot. Never edit the base control.
            write(slot,"depth",0); write(slot,"source",0); write(slot,"target",0);
            paint(t);
            show("Removed "+sourceName(source)+" → "+title,center(t.port),colors[source],true);
        };
        editor={box,sync};
        watch(true);
        sync();
        position(box,center(t.port),29);
    }
    function assign(source,t) {
        const at=center(t.port), color=colors[source];
        if (!writable(t.port)) {show("This control is assigned on MOD",at,color,true);return;}
        const same=routesFor(t.id).find(s=>part(s,"source")===source);
        if (same) { openEditor(t,same);return; }
        const slot=slots.find(s=>free(s)&&usable(s));
        if(!slot) {show("No free route · Clear a row in Routes",at,"#ffb269",true);return;}
        // Only a completed drop writes to the host. Connect depth last.
        write(slot,"source",source);
        write(slot,"target",t.id);
        write(slot,"depth",20);
        focusRoute.set(t.id,slot);
        paint(t);
        show(info(slot),at,color,true);
    }

    // Keep capture on the shell. The originating canvas may disappear when
    // the pointer dwells on a different tab, including in browser fullscreen.
    const within=(node,selector)=>{
        const el=node?.closest(selector);
        return el && shell.contains(el)?el:null;
    };
    const destination=node=>targets.get(+within(node,"[data-drop]")?.dataset.drop);
    const under=e=>document.elementFromPoint(e.clientX,e.clientY);
    function hover(node) {
        const tab=within(node,"[data-tab]");
        if(tab===hovered)return;
        clearTimeout(tabTimer);
        hovered=tab;
        if(tab?.classList.contains("hb-has-targets") && tab.dataset.tab!==root.dataset.view)
            tabTimer=setTimeout(()=>{ if(gesture && hovered===tab) tab.click(); },300);
    }
    function finish(restore=false) {
        const g=gesture;
        gesture=null;
        watch(false);
        if(g && shell.hasPointerCapture(g.id))shell.releasePointerCapture(g.id);
        clearTimeout(tabTimer);
        hovered=null;
        hideTip();
        if(selected)choose(0);
        else clearLinks();
        if(restore && g?.slot && part(g.slot,"source")===g.source && part(g.slot,"target")===g.t.id &&
           writable(g.slot.controls[2]))write(g.slot,"depth",g.start);
        closeEditor();
    }
    function escape(e) {
        if(e.key==="Escape" && (selected||gesture||editor)){
            e.preventDefault();e.stopPropagation();finish(true);
        }
    }
    // Register global listeners only while something is being edited.
    function outside(e) {
        if(!shell.contains(e.target))finish();
    }
    function watch(on) {
        const method=on?"addEventListener":"removeEventListener";
        window[method]("keydown",escape,true);
        window[method]("pointerdown",outside,true);
        window[method]("blur",finish);
    }
    function arm(id) {
        choose(id);
        if(id)hint.textContent=sourceName(id)+" · Choose a highlighted control. Press Esc to cancel.";
    }
    function start(e) {
        if(e.button!==0 || !e.isPrimary || gesture)return;
        if(editor?.box.contains(e.target))return;
        const src=within(e.target,"[data-source]");
        const grip=within(e.target,".hb-amount");
        const t=destination(e.target);
        if(editor)closeEditor();
        if(!src && !grip && (!t||!selected)){
            if(selected && !within(e.target,"[data-tab]"))finish();
            return;
        }
        e.stopPropagation();
        e.preventDefault();
        const g={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false};
        hideTip();
        if(src) {
            g.toggle=selected===+src.dataset.source;
            g.source=+src.dataset.source;
            arm(g.source);
        } else if(selected) {
            g.source=selected;
            g.tapTarget=t;
        } else {
            g.t=t;
            g.slot=slots[+grip.dataset.slot-1];
            if(!g.slot||part(g.slot,"target")!==t.id)return;
            g.source=part(g.slot,"source");
            g.start=part(g.slot,"depth");
            trace(0,t);
        }
        gesture=g;
        watch(true);
        shell.setPointerCapture(g.id);
    }
    function move(e) {
        const g=gesture;
        if(!g||e.pointerId!==g.id)return;
        e.stopPropagation();
        if(!g.moved && Math.hypot(e.clientX-g.x,e.clientY-g.y)<4)return;
        g.moved=true;
        const at={x:e.clientX,y:e.clientY},color=colors[g.source];
        if(g.slot){
            if(!writable(g.slot.controls[2])){
                show("Depth is assigned on MOD",at,color);return;
            }
            const v=g.start+(g.y-e.clientY)*(e.shiftKey ? .1 : 1);
            write(g.slot,"depth",Math.max(-100,Math.min(100,Math.round(v*10)/10)));
            show(info(g.slot),at,color);
            return;
        }
        const node=under(e);
        hover(node);
        const t=destination(node);
        if(g.over!==t) {
            g.over?.body.classList.remove("hb-over");
            if(t?.body.classList.contains("hb-accepts"))t.body.classList.add("hb-over");
            g.over=t;
        }
        if (t) show(sourceName(g.source)+" → "+targetName(t.id),center(t.port),color,false,42);
        else show(sourceName(g.source)+"  ·  Drop on a control",at,color);
    }
    function end(e) {
        const g=gesture;
        if(!g || e.pointerId!==g.id)return;
        e.stopPropagation();
        if(!g.moved && Math.hypot(e.clientX-g.x,e.clientY-g.y)>=4)move(e);
        const t=destination(under(e));
        finish();
        if(g.slot) {
            if(!g.moved)openEditor(g.t,g.slot);
            else show(info(g.slot),center(g.t.port),colors[g.source],true);
        } else if(!g.moved && !g.tapTarget) {
            if(!g.toggle)arm(g.source);
        } else if(t && (!g.tapTarget||t===g.tapTarget)) {
            assign(g.source,t);
        }
    }
    shell.addEventListener("pointerdown",start,true);
    shell.addEventListener("pointermove",move,true);
    shell.addEventListener("pointerup",end,true);
    for(const name of ["pointercancel","lostpointercapture"])shell.addEventListener(name,e=>{
        if(e.pointerId===gesture?.id)finish(true);
    });
    shell.addEventListener("keydown",e=>{
        if(editor?.box.contains(e.target))return;
        const src=within(e.target,"[data-source]"),t=destination(e.target);
        const handle=within(e.target,".hb-amount");
        if(handle && !selected && ["ArrowUp","ArrowDown","ArrowRight","ArrowLeft"].includes(e.key)) {
            e.preventDefault(); e.stopPropagation();
            const s=slots[+handle.dataset.slot-1];
            if(writable(s.controls[2])) {
                const delta=(["ArrowUp","ArrowRight"].includes(e.key)?1:-1)*(e.shiftKey ? .1 : 1);
                write(s,"depth",Math.max(-100,Math.min(100,part(s,"depth")+delta)));
            }
            return;
        }
        if(e.repeat || !["Enter"," "].includes(e.key) || !(src||handle||selected&&t))return;
        e.preventDefault();e.stopPropagation();
        const previous=selected;
        finish();
        if(src){
            if(previous!==+src.dataset.source)arm(+src.dataset.source);
        } else if(previous)assign(previous,t);
        else openEditor(t,slots[+handle.dataset.slot-1]);
    },true);
    root.querySelector('[mod-role="presets"]').addEventListener("change",()=>finish());
    shell.querySelector(".hb-fullscreen").addEventListener("click",()=>finish());
    shell.querySelectorAll("[data-tab]").forEach(tab=>tab.addEventListener("click",()=>{
        closeEditor();
        if(!gesture)hideTip();
        if(tab.dataset.tab==="presets" || gesture?.slot)finish();
    }));

    return {
        refresh() {
            tiles.forEach(rate);
            if(dirty)mark();
            if(selected)savedHint=hint.textContent;
            if(selected)hint.textContent=sourceName(selected)+" · Choose a highlighted control. Press Esc to cancel.";
            if(editor)editor.sync();
        },
        changed(symbol) {
            const route=symbol.startsWith("route_");
            if(route) {
                dirty=true;
                if(!internal)clearLinks();
            }
            if(!internal && (route || symbol==="pc_monitor") && (editor || gesture || selected))finish();
        }
    };
}
