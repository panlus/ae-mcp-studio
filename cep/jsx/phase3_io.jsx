/* AE MCP Studio - phase3_io.jsx (Strict ES3: Audio Sources, Subtitles, Envelopes, Asset Import, Presets) */

AEMCP_STUDIO.registerOp("audio_layer_sources", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var out = [];
    var i, lyr, src, fp;
    for (i = 1; i <= comp.numLayers; i++) {
        lyr = comp.layer(i);
        if ((lyr instanceof AVLayer) && lyr.hasAudio) {
            src = lyr.source;
            fp = null;
            try {
                if (src && (src instanceof FootageItem) && (src.mainSource instanceof FileSource) && src.mainSource.file) {
                    fp = src.mainSource.file.fsName;
                }
            } catch (eFp) {}
            out.push({
                id: lyr.id,
                index: lyr.index,
                name: lyr.name,
                audioEnabled: !!lyr.audioEnabled,
                startTime: lyr.startTime,
                inPoint: lyr.inPoint,
                outPoint: lyr.outPoint,
                duration: src ? src.duration : null,
                sourcePath: fp
            });
        }
    }
    return { comp: { id: comp.id, name: comp.name }, count: out.length, layers: out };
}, true);

AEMCP_STUDIO.registerOp("marker_batch_add", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var mp = AEMCP_STUDIO.markerPropOf(comp, args ? args.layer : null);
    if (!args || !AEMCP_STUDIO.isArray(args.markers)) {
        throw new Error("marker_batch_add requires 'markers' array");
    }
    if (args.clearExisting) {
        while (mp.numKeys > 0) mp.removeKey(1);
    }
    var i, m, mv;
    var added = 0;
    for (i = 0; i < args.markers.length; i++) {
        m = args.markers[i];
        mv = new MarkerValue(m.comment ? String(m.comment) : "");
        if (m.duration !== undefined) mv.duration = Number(m.duration);
        if (m.chapter !== undefined) mv.chapter = String(m.chapter);
        if (m.label !== undefined) mv.label = Number(m.label);
        mp.setValueAtTime(Number(m.time), mv);
        added++;
    }
    return { added: added, totalMarkers: mp.numKeys };
}, false);

AEMCP_STUDIO.configureSubtitleTextDoc = function (td, args) {
    if (args.fontSize) td.fontSize = Number(args.fontSize);
    if (args.font) td.font = String(args.font);
    if (args.fillColor) td.fillColor = args.fillColor;
    if (args.justification === "left") td.justification = ParagraphJustification.LEFT_JUSTIFY;
    else if (args.justification === "right") td.justification = ParagraphJustification.RIGHT_JUSTIFY;
    else td.justification = ParagraphJustification.CENTER_JUSTIFY;
};

AEMCP_STUDIO.registerOp("audio_import_subtitles", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    if (!args || !AEMCP_STUDIO.isArray(args.cues) || args.cues.length === 0) {
        throw new Error("audio_import_subtitles requires non-empty 'cues' array");
    }
    var mode = String(args.mode || "text_layer").toLowerCase();
    var offset = (args.timeOffset !== undefined && args.timeOffset !== null) ? Number(args.timeOffset) : 0;
    var cues = args.cues;
    var createdIds = [];
    var i, c, st, en;

    if (mode === "markers") {
        var mp = AEMCP_STUDIO.markerPropOf(comp, args.layer || null);
        for (i = 0; i < cues.length; i++) {
            c = cues[i];
            st = Math.max(0, Number(c.start) + offset);
            en = Math.max(st, Number(c.end) + offset);
            var mv = new MarkerValue(String(c.text || ""));
            if (en > st) mv.duration = en - st;
            if (args.label !== undefined) mv.label = Number(args.label);
            mp.setValueAtTime(st, mv);
        }
        return { mode: "markers", count: cues.length, comp: { id: comp.id, name: comp.name }, createdLayerIds: [] };
    }

    var defPos = args.position || [comp.width * 0.5, comp.height * 0.85];

    if (mode === "separate_layers") {
        for (i = 0; i < cues.length; i++) {
            c = cues[i];
            st = Math.max(0, Number(c.start) + offset);
            en = Math.max(st + 0.04, Number(c.end) + offset);
            var lyr = comp.layers.addText(String(c.text || ""));
            var idxStr = String(i + 1);
            while (idxStr.length < 3) idxStr = "0" + idxStr;
            var snippet = String(c.text || "").replace(/[\r\n]+/g, " ").substring(0, 18);
            lyr.name = "SUB_" + idxStr + "_" + snippet;
            var tdP = lyr.property("ADBE Text Properties").property("ADBE Text Document");
            var td = tdP.value;
            AEMCP_STUDIO.configureSubtitleTextDoc(td, args);
            tdP.setValue(td);
            lyr.property("ADBE Transform Group").property("ADBE Position").setValue(defPos);
            lyr.inPoint = st;
            lyr.outPoint = en;
            if (args.label !== undefined) lyr.label = Number(args.label);
            createdIds.push(lyr.id);
        }
        return { mode: "separate_layers", count: cues.length, comp: { id: comp.id, name: comp.name }, createdLayerIds: createdIds };
    }

    var subLayer = comp.layers.addText("");
    subLayer.name = args.layerName ? String(args.layerName) : "Subtitles";
    if (args.label !== undefined) subLayer.label = Number(args.label);
    subLayer.property("ADBE Transform Group").property("ADBE Position").setValue(defPos);

    var docProp = subLayer.property("ADBE Text Properties").property("ADBE Text Document");
    var baseDoc = docProp.value;
    AEMCP_STUDIO.configureSubtitleTextDoc(baseDoc, args);
    docProp.setValue(baseDoc);

    var kIdx, nextStart, kClear;
    for (i = 0; i < cues.length; i++) {
        c = cues[i];
        st = Math.max(0, Number(c.start) + offset);
        en = Math.max(st + 0.04, Number(c.end) + offset);
        var cueDoc = docProp.valueAtTime(st, false);
        cueDoc.text = String(c.text || "");
        AEMCP_STUDIO.configureSubtitleTextDoc(cueDoc, args);
        kIdx = docProp.addKey(st);
        docProp.setValueAtKey(kIdx, cueDoc);
        try { docProp.setInterpolationTypeAtKey(kIdx, KeyframeInterpolationType.HOLD, KeyframeInterpolationType.HOLD); } catch (eHold1) {}

        nextStart = (i + 1 < cues.length) ? Math.max(0, Number(cues[i + 1].start) + offset) : 1e9;
        if (nextStart - en > 0.02) {
            var emptyDoc = docProp.valueAtTime(en, false);
            emptyDoc.text = "";
            AEMCP_STUDIO.configureSubtitleTextDoc(emptyDoc, args);
            kClear = docProp.addKey(en);
            docProp.setValueAtKey(kClear, emptyDoc);
            try { docProp.setInterpolationTypeAtKey(kClear, KeyframeInterpolationType.HOLD, KeyframeInterpolationType.HOLD); } catch (eHold2) {}
        }
    }
    createdIds.push(subLayer.id);
    return {
        mode: "text_layer",
        count: cues.length,
        numKeys: docProp.numKeys,
        comp: { id: comp.id, name: comp.name },
        createdLayerIds: createdIds
    };
}, false);

AEMCP_STUDIO.registerOp("audio_apply_envelope", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    if (!args || !AEMCP_STUDIO.isArray(args.channels) || !args.channels.length) {
        throw new Error("audio_apply_envelope requires non-empty 'channels' array");
    }
    var i, j, ch, plan = [], keys, entry;
    for (i = 0; i < args.channels.length; i++) {
        ch = args.channels[i];
        keys = AEMCP_STUDIO.sortedKeys(ch && ch.keys, args.clearExisting);
        if (ch.property === undefined || ch.property === null) {
            for (j = 0; j < keys.length; j++) {
                if (!AEMCP_STUDIO.validNumber(keys[j].v)) throw new Error("Envelope sliders require scalar numeric values");
            }
        }
        plan.push({ keys: keys, path: ch.property, name: ch.name, slider: String(ch.name || ("Audio Band " + (i + 1))) });
    }

    var target = null, ctrlName = String(args.controllerName || "CTRL_Audio_Envelope");
    if (args.layer !== undefined && args.layer !== null) {
        target = AEMCP_STUDIO.findLayer(comp, args.layer);
    } else {
        for (i = 1; i <= comp.numLayers; i++) {
            if (comp.layer(i).name === ctrlName) {
                if (target) throw new Error("Multiple envelope controllers match. Specify layer by index or ID.");
                target = comp.layer(i);
            }
        }
    }

    var createdLayer = false, added = [], parade, fx, props = [], results = [];
    try {
        if (!target) {
            target = comp.layers.addNull(comp.duration);
            createdLayer = true;
            target.name = ctrlName;
            target.guideLayer = true;
            try { target.label = 11; } catch (eLabel) {}
        }
        // Adding effects invalidates indexed children in AE. Resolve all properties after the final add.
        for (i = 0; i < plan.length; i++) {
            entry = plan[i];
            if (entry.path !== undefined && entry.path !== null) continue;
            parade = target.property("ADBE Effect Parade");
            if (!parade) throw new Error("Layer cannot host envelope sliders");
            fx = null;
            for (j = 1; j <= parade.numProperties; j++) {
                if (parade.property(j).name === entry.slider) {
                    if (fx) throw new Error("Ambiguous envelope slider: " + entry.slider);
                    fx = parade.property(j);
                }
            }
            if (!fx) {
                fx = parade.addProperty("ADBE Slider Control");
                if (!fx) throw new Error("Failed to add envelope slider");
                added.push(fx.propertyIndex);
                fx.name = entry.slider;
            }
            entry.index = fx.propertyIndex;
        }
        for (i = 0; i < plan.length; i++) {
            entry = plan[i];
            var prop = entry.index !== undefined ?
                parade.property(entry.index).property("ADBE Slider Control-0001") :
                AEMCP_STUDIO.resolveProperty(target, entry.path);
            if (!prop || !prop.canVaryOverTime) {
                throw new Error("Envelope channel " + i + " needs an animatable property");
            }
            if (prop.numKeys && args.clearExisting === undefined) {
                throw new Error("Envelope target already animated. Specify clearExisting: true to replace or false to merge");
            }
            for (j = 0; j < props.length; j++) {
                // ExtendScript can wrap the same native property in distinct JS objects.
                if (prop == props[j]) throw new Error("Duplicate envelope target: " + prop.name);
            }
            AEMCP_STUDIO.checkKeyValues(prop, entry.keys, true);
            props.push(prop);
        }
        AEMCP_STUDIO.protectTracks(props, function (p, index) {
            AEMCP_STUDIO.writeKeyValues(p, plan[index].keys, args.clearExisting === true);
            results.push({ name: plan[index].name || p.name, numKeys: p.numKeys });
        });
    } catch (failure) {
        var errors = [];
        if (createdLayer) {
            try { target.remove(); } catch (eLayer) { errors.push(String(eLayer)); }
        } else {
            for (i = added.length - 1; i >= 0; i--) {
                try { parade.property(added[i]).remove(); } catch (eSlider) { errors.push(String(eSlider)); }
            }
        }
        if (errors.length) {
            var err = new Error(String(failure.message || failure) + ". Envelope cleanup incomplete. Inspect the controller before retrying.");
            err.details = { recovery: "incomplete", cleanupErrors: errors, tracks: failure.details || null };
            throw err;
        }
        throw failure;
    }
    return { comp: { id: comp.id, name: comp.name }, layerId: target.id, layerName: target.name, channels: results };
}, false);

AEMCP_STUDIO.applyPresetToLayer = function (comp, layerRef, presetPath, atTime) {
    if (!presetPath) throw new Error("Preset path is required");
    var f = new File(String(presetPath));
    if (!f.exists) throw new Error("Preset .ffx file not found: " + presetPath);
    var lyr = AEMCP_STUDIO.findLayer(comp, layerRef);
    var fxGroup = lyr.property("ADBE Effect Parade");
    var beforeNames = [];
    var i;
    if (fxGroup) {
        for (i = 1; i <= fxGroup.numProperties; i++) {
            beforeNames.push(fxGroup.property(i).name);
        }
    }

    var prevSelected = [];
    for (i = 1; i <= comp.numLayers; i++) {
        if (comp.layer(i).selected) prevSelected.push(comp.layer(i));
        comp.layer(i).selected = false;
    }
    var prevTime = comp.time;
    try { comp.openInViewer(); } catch (eOpen) {}
    if (atTime !== undefined && atTime !== null) {
        comp.time = Number(atTime);
    }
    lyr.selected = true;
    try {
        lyr.applyPreset(f);
    } finally {
        try { comp.time = prevTime; } catch (eTime) {}
        try { lyr.selected = false; } catch (eDes) {}
        for (i = 0; i < prevSelected.length; i++) {
            try { prevSelected[i].selected = true; } catch (eSel) {}
        }
    }

    var addedEffects = [];
    if (fxGroup) {
        for (i = beforeNames.length + 1; i <= fxGroup.numProperties; i++) {
            addedEffects.push({
                index: i,
                name: fxGroup.property(i).name,
                matchName: fxGroup.property(i).matchName
            });
        }
    }
    return {
        comp: { id: comp.id, name: comp.name },
        layerId: lyr.id,
        layerName: lyr.name,
        presetPath: f.fsName,
        addedEffects: addedEffects,
        totalEffects: fxGroup ? fxGroup.numProperties : 0
    };
};

AEMCP_STUDIO.registerOp("preset_apply", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    return AEMCP_STUDIO.applyPresetToLayer(comp, args.layer, args.path, args.atTime);
}, false);

AEMCP_STUDIO.registerOp("asset_import", function (args) {
    if (!args || !args.path) throw new Error("asset_import requires 'path'");
    var f = new File(String(args.path));
    if (!f.exists) throw new Error("Asset file not found: " + args.path);

    var extMatch = String(args.path).match(/\.([a-z0-9]+)$/i);
    var ext = extMatch ? extMatch[1].toLowerCase() : "";
    var aType = String(args.assetType || "auto").toLowerCase();
    if (aType === "auto") {
        if (ext === "ffx") aType = "ffx";
        else if (ext === "aep" || ext === "aet") aType = "aep";
        else aType = "footage";
    }

    if (aType === "ffx") {
        var ffxComp = AEMCP_STUDIO.findComp(args.comp || null);
        if (args.targetLayer === undefined && args.layer === undefined) {
            throw new Error("Importing .ffx preset requires 'layer' or 'targetLayer'");
        }
        return AEMCP_STUDIO.applyPresetToLayer(
            ffxComp,
            args.targetLayer !== undefined ? args.targetLayer : args.layer,
            args.path,
            args.atTime
        );
    }

    var comp = null;
    if (args.addToComp !== false) {
        try { comp = AEMCP_STUDIO.findComp(args.comp || null); } catch (eComp) { comp = null; }
    }

    if (aType === "aep") {
        var existingIds = {};
        var i, it;
        for (i = 1; i <= app.project.numItems; i++) {
            existingIds[app.project.item(i).id] = true;
        }

        var ioAep = new ImportOptions(f);
        ioAep.importAs = ImportAsType.PROJECT;
        var retItem = app.project.importFile(ioAep);

        var newComps = [];
        var newTopFolders = [];
        var newItems = [];
        for (i = 1; i <= app.project.numItems; i++) {
            it = app.project.item(i);
            if (!existingIds[it.id]) {
                newItems.push({ id: it.id, name: it.name, type: AEMCP_STUDIO.itemTypeName(it) });
                if (it instanceof CompItem) newComps.push(it);
                if ((it instanceof FolderItem) && it.parentFolder === app.project.rootFolder) {
                    newTopFolders.push(it);
                }
            }
        }

        if (args.folder) {
            var dstFolder = AEMCP_STUDIO.findOrCreateFolder(String(args.folder));
            if (retItem && retItem.parentFolder === app.project.rootFolder && retItem !== dstFolder) {
                retItem.parentFolder = dstFolder;
            }
            for (i = 0; i < newTopFolders.length; i++) {
                if (newTopFolders[i] !== dstFolder) {
                    newTopFolders[i].parentFolder = dstFolder;
                }
            }
        }

        /* Choose primary imported CompItem */
        var primaryComp = null;
        if (retItem && (retItem instanceof CompItem)) {
            primaryComp = retItem;
        } else if (newComps.length > 0) {
            for (i = 0; i < newComps.length; i++) {
                if (retItem && newComps[i].parentFolder === retItem) {
                    primaryComp = newComps[i];
                    break;
                }
            }
            if (!primaryComp) primaryComp = newComps[0];
        }

        var addedLayer = null;
        if (comp && primaryComp) {
            var aepLyr = comp.layers.add(primaryComp);
            if (args.atTime !== undefined && args.atTime !== null) {
                aepLyr.startTime = Number(args.atTime);
            }
            if (args.collapseTransformations !== undefined) {
                try { aepLyr.collapseTransformation = !!args.collapseTransformations; } catch (eCt2) {}
            }
            if (args.fitToComp && primaryComp.width > 0 && primaryComp.height > 0) {
                var sx = (comp.width / primaryComp.width) * 100;
                var sy = (comp.height / primaryComp.height) * 100;
                aepLyr.property("ADBE Transform Group").property("ADBE Scale").setValue([sx, sy]);
            }
            addedLayer = { id: aepLyr.id, index: aepLyr.index, name: aepLyr.name, startTime: aepLyr.startTime };
        }

        return {
            importedType: "aep",
            primaryComp: primaryComp ? { id: primaryComp.id, name: primaryComp.name, width: primaryComp.width, height: primaryComp.height } : null,
            newItemCount: newItems.length,
            addedLayer: addedLayer
        };
    }

    var io = new ImportOptions(f);
    io.importAs = ImportAsType.FOOTAGE;
    var item = app.project.importFile(io);
    if (args.folder) {
        item.parentFolder = AEMCP_STUDIO.findOrCreateFolder(String(args.folder));
    }
    var added = null;
    if (comp && AEMCP_STUDIO.isAVItem(item)) {
        var fl = comp.layers.add(item);
        if (args.atTime !== undefined && args.atTime !== null) {
            fl.startTime = Number(args.atTime);
        }
        if (args.fitToComp && item.width > 0 && item.height > 0) {
            var fsx = (comp.width / item.width) * 100;
            var fsy = (comp.height / item.height) * 100;
            fl.property("ADBE Transform Group").property("ADBE Scale").setValue([fsx, fsy]);
        }
        added = { id: fl.id, index: fl.index, name: fl.name, startTime: fl.startTime };
    }
    return {
        importedType: "footage",
        item: { id: item.id, name: item.name, type: AEMCP_STUDIO.itemTypeName(item) },
        addedLayer: added
    };
}, false);

/* ---------------- CEP Panel Expression Library & Inspector Ops ---------------- */

AEMCP_STUDIO.collectGroupExpressions = function (lyr, group, displayTrail, resolveTrail, out, maxItems, depth) {
    if (out.length >= maxItems || depth > 8) return;
    if (!group || !group.numProperties) return;
    var isIndexed = (group.propertyType === PropertyType.INDEXED_GROUP);
    var i, p, segResolve, segDisplay, nextDisplay, nextResolve, expr;
    for (i = 1; i <= group.numProperties && out.length < maxItems; i++) {
        p = group.property(i);
        if (!p) continue;
        segResolve = isIndexed ? ("#" + p.propertyIndex) : (p.matchName || p.name);
        segDisplay = p.name;
        nextDisplay = displayTrail.slice(0);
        nextDisplay.push(segDisplay);
        nextResolve = resolveTrail.slice(0);
        nextResolve.push(segResolve);

        if (p.propertyType === PropertyType.PROPERTY) {
            try {
                if (p.canSetExpression && p.expression && p.expression.length > 0) {
                    out.push({
                        layerId: lyr.id,
                        layerIndex: lyr.index,
                        layerName: lyr.name,
                        propName: p.name,
                        propDisplayPath: nextDisplay.join(" > "),
                        propPath: nextResolve,
                        matchName: p.matchName,
                        enabled: !!p.expressionEnabled,
                        error: p.expressionError ? String(p.expressionError) : "",
                        expression: String(p.expression)
                    });
                }
            } catch (eProp) {}
        } else {
            AEMCP_STUDIO.collectGroupExpressions(lyr, p, nextDisplay, nextResolve, out, maxItems, depth + 1);
        }
    }
};

AEMCP_STUDIO.collectCompExpressions = function (comp, maxItems) {
    var cap = maxItems ? Number(maxItems) : 500;
    var items = [];
    var i, lyr;
    for (i = 1; i <= comp.numLayers && items.length < cap; i++) {
        lyr = comp.layer(i);
        AEMCP_STUDIO.collectGroupExpressions(lyr, lyr, [], [], items, cap, 1);
    }
    return {
        comp: { id: comp.id, name: comp.name },
        count: items.length,
        truncated: items.length >= cap,
        items: items
    };
};

AEMCP_STUDIO.registerOp("panel_scan_comp_expressions", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    return AEMCP_STUDIO.collectCompExpressions(comp, args ? args.maxItems : 500);
}, true);

AEMCP_STUDIO.registerOp("panel_apply_expr_selected", function (args) {
    if (!args || args.expression === undefined || args.expression === null) {
        throw new Error("panel_apply_expr_selected requires 'expression'");
    }
    var comp = AEMCP_STUDIO.findComp(args.comp || null);
    var selProps = comp.selectedProperties || [];
    var results = [];
    var i, p, lyr;
    for (i = 0; i < selProps.length; i++) {
        p = selProps[i];
        if (!p || p.propertyType !== PropertyType.PROPERTY || !p.canSetExpression) continue;
        p.expression = String(args.expression);
        try { p.expressionEnabled = true; } catch (eEn) {}
        lyr = null;
        try {
            var cur = p;
            while (cur && cur.parentProperty) cur = cur.parentProperty;
            lyr = cur;
        } catch (ePar) {}
        results.push({
            layerId: lyr ? lyr.id : null,
            layerName: lyr ? lyr.name : "",
            propName: p.name,
            expressionError: p.expressionError ? String(p.expressionError) : ""
        });
    }
    if (results.length === 0) {
        throw new Error("Select one or more expression-capable properties in the active composition first.");
    }
    return {
        comp: comp.name,
        appliedCount: results.length,
        results: results
    };
}, false);

AEMCP_STUDIO.registerOp("panel_capture_expr_selected", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var selProps = comp.selectedProperties || [];
    var items = [];
    var i, p, cur;

    for (i = 0; i < selProps.length; i++) {
        p = selProps[i];
        if (!p || p.propertyType !== PropertyType.PROPERTY || !p.canSetExpression) continue;
        if (!p.expression || p.expression.length === 0) continue;
        cur = p;
        while (cur && cur.parentProperty) cur = cur.parentProperty;
        items.push({
            layerId: cur ? cur.id : null,
            layerName: cur ? cur.name : "",
            propName: p.name,
            matchName: p.matchName,
            enabled: !!p.expressionEnabled,
            error: p.expressionError ? String(p.expressionError) : "",
            expression: String(p.expression)
        });
    }

    if (items.length === 0) {
        var selLayers = comp.selectedLayers || [];
        if (selLayers.length > 0) {
            AEMCP_STUDIO.collectGroupExpressions(selLayers[0], selLayers[0], [], [], items, 10, 1);
        }
    }

    return {
        comp: { id: comp.id, name: comp.name },
        count: items.length,
        items: items
    };
}, true);

AEMCP_STUDIO.registerOp("panel_toggle_comp_expr", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var lyr = AEMCP_STUDIO.findLayer(comp, "@id:" + Number(args.layerId));
    var prop = AEMCP_STUDIO.resolveProperty(lyr, args.propPath);
    if (!prop || !prop.canSetExpression) {
        throw new Error("Target property cannot accept expressions");
    }
    prop.expressionEnabled = !!args.enabled;
    return {
        layerId: lyr.id,
        propName: prop.name,
        enabled: !!prop.expressionEnabled,
        error: prop.expressionError ? String(prop.expressionError) : ""
    };
}, false);
