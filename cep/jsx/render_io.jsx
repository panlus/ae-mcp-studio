/* AE MCP Studio - render_io.jsx (Strict ES3: Frame Export for Multi-Modal Inspection) */

/*
 * Third-party render guard (field notes 2026-12-01).
 * Every AE hang in the session involved Red Giant Universe ("GUI hazard", see core.jsx);
 * Deep Glow 2 / BCC / Sapphire render fine in the GUI from script. render_frame scans the
 * render tree (precomps included) and, by policy:
 *   "auto"         (default) Universe present -> GUI_HAZARD_RENDER_BLOCKED (use aerender);
 *                  other third-party -> render with dialog suppression lifted
 *   "block"        any third-party effect -> THIRD_PARTY_RENDER_BLOCKED (strict)
 *   "bypass"       switch Universe effects off for the preview, render the rest; restore via
 *                  render_bypass_restore AFTER the PNG has flushed (saveFrameToPng is async)
 *   "unsuppressed" render everything (incl. Universe) with suppression lifted (hung once)
 *   "allow"        legacy: render under the request's suppression state
 */

AEMCP_STUDIO.renderBypass = AEMCP_STUDIO.renderBypass || [];

AEMCP_STUDIO.scanThirdPartyEffects = function (comp, maxHits) {
    var hits = [];
    var visited = {};
    var limit = maxHits || 200;
    function walk(c, depth) {
        var i, k, lyr, fx, eff;
        if (!c || visited[c.id] || depth > 12 || hits.length >= limit) return;
        visited[c.id] = true;
        for (i = 1; i <= c.numLayers; i++) {
            lyr = c.layer(i);
            fx = null;
            try { fx = lyr.property("ADBE Effect Parade"); } catch (e1) { fx = null; }
            if (fx) {
                for (k = 1; k <= fx.numProperties; k++) {
                    eff = fx.property(k);
                    if (!AEMCP_STUDIO.isBuiltinEffect(eff.matchName)) {
                        hits.push({
                            compId: c.id,
                            comp: c.name,
                            layerId: lyr.id,
                            layer: lyr.name,
                            effectIndex: k,
                            effect: eff.name,
                            matchName: eff.matchName,
                            hazard: AEMCP_STUDIO.isGuiHazardEffect(eff.matchName),
                            enabled: !!eff.enabled,
                            layerEnabled: !!lyr.enabled
                        });
                        if (hits.length >= limit) return;
                    }
                }
            }
            try {
                if (lyr.source && (lyr.source instanceof CompItem)) {
                    walk(lyr.source, depth + 1);
                }
            } catch (e2) {}
        }
    }
    walk(comp, 0);
    return hits;
};

AEMCP_STUDIO.layerFromHit = function (hit) {
    var lyr = null;
    if (typeof app.project.layerByID === "function") {
        try { lyr = app.project.layerByID(hit.layerId); } catch (e) { lyr = null; }
    }
    if (!lyr) {
        var c = AEMCP_STUDIO.findComp("@id:" + hit.compId);
        for (var i = 1; i <= c.numLayers; i++) {
            if (c.layer(i).id === hit.layerId) { lyr = c.layer(i); break; }
        }
    }
    return lyr;
};

AEMCP_STUDIO.registerOp("render_risk_scan", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var hits = AEMCP_STUDIO.scanThirdPartyEffects(comp, args && args.maxHits ? Number(args.maxHits) : 200);
    var active = 0, hazard = 0, activeHazard = 0;
    for (var i = 0; i < hits.length; i++) {
        var on = hits[i].enabled && hits[i].layerEnabled;
        if (on) active++;
        if (hits[i].hazard) { hazard++; if (on) activeHazard++; }
    }
    return { comp: comp.name, thirdPartyCount: hits.length, activeCount: active, hazardCount: hazard, activeHazardCount: activeHazard,
        effects: hits, pendingBypassRestore: AEMCP_STUDIO.renderBypass.length };
}, true);

AEMCP_STUDIO.registerOp("render_bypass_restore", function () {
    var restored = 0, failed = [];
    var list = AEMCP_STUDIO.renderBypass;
    for (var i = 0; i < list.length; i++) {
        try {
            var lyr = AEMCP_STUDIO.layerFromHit(list[i]);
            lyr.property("ADBE Effect Parade").property(list[i].effectIndex).enabled = true;
            restored++;
        } catch (e) {
            failed.push(list[i].layer + " > " + list[i].effect + ": " + e.toString());
        }
    }
    AEMCP_STUDIO.renderBypass = [];
    return { restored: restored, failed: failed };
}, true); /* no undo group: bypass itself is not undoable either */

AEMCP_STUDIO.registerOp("render_frame", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    if (!args || !args.path) {
        throw new Error("render_frame requires 'path'");
    }
    var policy = String(args.thirdPartyPolicy || "auto");
    var activeThirdParty = 0;
    var bypassed = [];
    if (policy !== "allow") {
        var hits = AEMCP_STUDIO.scanThirdPartyEffects(comp, 200);
        var active = [];
        for (var h = 0; h < hits.length; h++) {
            if (hits[h].enabled && hits[h].layerEnabled) active.push(hits[h]);
        }
        activeThirdParty = active.length;
        var hazards = [];
        for (var hz = 0; hz < active.length; hz++) if (active[hz].hazard) hazards.push(active[hz]);
        if (policy === "auto" && hazards.length > 0) {
            var hn = [];
            for (var hq = 0; hq < hazards.length && hq < 8; hq++) hn.push(hazards[hq].comp + " > " + hazards[hq].layer + " > " + hazards[hq].matchName);
            throw new Error("GUI_HAZARD_RENDER_BLOCKED: " + hazards.length + " Red Giant Universe effect(s) in the render tree of '" + comp.name +
                "' (" + hn.join("; ") + "). Universe hung AE in the GUI; render with aerender (ae_render_visual default) or thirdPartyPolicy='bypass'.");
        }
        if (active.length > 0 && policy === "block") {
            var names = [];
            for (var n = 0; n < active.length && n < 8; n++) {
                names.push(active[n].comp + " > " + active[n].layer + " > " + active[n].matchName);
            }
            throw new Error("THIRD_PARTY_RENDER_BLOCKED: " + active.length +
                " active third-party effect(s) in the render tree of '" + comp.name + "' (" + names.join("; ") +
                (active.length > 8 ? "; ..." : "") +
                "). Scripted GUI renders of such plugins dead-locked AE. Render them with aerender " +
                "(ae_render_visual default), or use thirdPartyPolicy='bypass' for a layout preview without them.");
        }
        if (active.length > 0 && policy === "bypass") {
            active = hazards; /* only hazard plugins need to be switched off; others render fine */
            for (var b = 0; b < active.length; b++) {
                var lyrB = AEMCP_STUDIO.layerFromHit(active[b]);
                lyrB.property("ADBE Effect Parade").property(active[b].effectIndex).enabled = false;
                AEMCP_STUDIO.renderBypass.push(active[b]);
                bypassed.push(active[b].matchName);
            }
        }
    }

    var outFile = AEMCP_STUDIO.ensureParentFolder(args.path);
    var t = (args.time !== undefined && args.time !== null) ? Number(args.time) : comp.time;
    if (t < 0) t = 0;
    if (t > comp.duration) t = comp.duration;

    var prevTime = comp.time;
    var ok;
    var liftMode = (policy === "unsuppressed" || policy === "auto" || policy === "bypass");
    var lifted = (liftMode && activeThirdParty > 0 && AEMCP_STUDIO.dialogsSuppressed);
    try {
        if (liftMode && activeThirdParty > 0) {
            ok = AEMCP_STUDIO.withDialogsUnsuppressed(function () { return comp.saveFrameToPng(t, outFile); });
        } else {
            ok = comp.saveFrameToPng(t, outFile);
        }
    } finally {
        if (args.restoreTime !== false && Math.abs(comp.time - prevTime) > 1e-6) {
            try { comp.time = prevTime; } catch (eRestore) {}
        }
    }

    return {
        comp: { id: comp.id, name: comp.name, width: comp.width, height: comp.height },
        time: t,
        path: outFile.fsName,
        savedSyncResult: (ok === undefined) ? true : !!ok,
        thirdPartyPolicy: policy,
        activeThirdPartyEffects: activeThirdParty,
        dialogSuppressionLifted: lifted,
        bypassedEffects: bypassed,
        pendingBypassRestore: AEMCP_STUDIO.renderBypass.length
    };
}, true);
