/* AE MCP Studio - project_comp.jsx (Strict ES3: Status, Project, Comp, Stage Screen Slicer) */

AEMCP_STUDIO.registerOp("status", function () {
    var p = app.project;
    var act = p ? p.activeItem : null;
    var activeComp = null;
    if (act && (act instanceof CompItem)) {
        activeComp = {
            id: act.id,
            name: act.name,
            width: act.width,
            height: act.height,
            frameRate: act.frameRate,
            duration: act.duration,
            time: act.time,
            numLayers: act.numLayers
        };
    }
    var allowFilesNetwork = null;
    try {
        if (app.preferences && typeof app.preferences.getPrefAsLong === "function") {
            allowFilesNetwork = app.preferences.getPrefAsLong("Main Pref Section", "Pref_SCRIPTING_FILE_NETWORK_SECURITY") === 1;
        }
    } catch (ePref) {
        allowFilesNetwork = null;
    }
    return {
        studioVersion: AEMCP_STUDIO.version,
        aeVersion: app.version,
        buildName: app.buildName,
        isoLanguage: app.isoLanguage,
        scriptingFileNetworkEnabled: allowFilesNetwork,
        projectFile: (p && p.file) ? p.file.fsName : null,
        dirty: p ? !!p.dirty : false,
        numItems: p ? p.numItems : 0,
        activeComp: activeComp,
        modules: AEMCP_STUDIO.modules,
        loadErrors: AEMCP_STUDIO.loadErrors
    };
}, true);

AEMCP_STUDIO.itemTypeName = function (it) {
    if (it instanceof CompItem) return "Comp";
    if (it instanceof FolderItem) return "Folder";
    if (it instanceof FootageItem) return "Footage";
    return "Item";
};

AEMCP_STUDIO.registerOp("project_info", function (args) {
    var p = app.project;
    var items = [];
    var maxItems = (args && args.limit) ? Number(args.limit) : 500;
    var i, it, entry;
    for (i = 1; i <= p.numItems && items.length < maxItems; i++) {
        it = p.item(i);
        entry = {
            index: i,
            id: it.id,
            name: it.name,
            type: AEMCP_STUDIO.itemTypeName(it),
            parentFolderId: it.parentFolder ? it.parentFolder.id : null
        };
        if (it instanceof CompItem) {
            entry.width = it.width;
            entry.height = it.height;
            entry.frameRate = it.frameRate;
            entry.duration = it.duration;
            entry.numLayers = it.numLayers;
        } else if (it instanceof FootageItem) {
            entry.width = it.width;
            entry.height = it.height;
            entry.duration = it.duration;
            entry.footageMissing = !!it.footageMissing;
            try {
                if (it.mainSource && (it.mainSource instanceof FileSource) && it.mainSource.file) {
                    entry.file = it.mainSource.file.fsName;
                }
            } catch (eSrc) {}
        }
        items.push(entry);
    }
    return {
        file: p.file ? p.file.fsName : null,
        dirty: !!p.dirty,
        bitsPerChannel: p.bitsPerChannel,
        expressionEngine: p.expressionEngine,
        numItems: p.numItems,
        items: items
    };
}, true);

AEMCP_STUDIO.registerOp("project_save", function (args) {
    var p = app.project;
    if (args && args.saveAsPath) {
        var f = AEMCP_STUDIO.ensureParentFolder(args.saveAsPath);
        p.save(f);
    } else {
        if (!p.file) {
            throw new Error("Project has never been saved. Save the .aep to a project folder or provide saveAsPath.");
        }
        p.save();
    }
    return {
        file: p.file ? p.file.fsName : null,
        dirty: !!p.dirty
    };
}, false);

AEMCP_STUDIO.registerOp("project_snapshot_prep", function (args) {
    var p = app.project;
    if (!p.file) {
        throw new Error("Project has not been saved on disk yet. Please save the .aep file first so snapshot can copy without hijacking your active path.");
    }
    if (args && args.saveFirst !== false && p.dirty) {
        p.save();
    }
    return {
        file: p.file.fsName,
        dirty: !!p.dirty,
        projectName: p.file.displayName || p.file.name
    };
}, false);

AEMCP_STUDIO.registerOp("project_open", function (args) {
    if (!args || !args.path) {
        throw new Error("project_open requires 'path'");
    }
    var f = new File(args.path);
    if (!f.exists) {
        throw new Error("Project file does not exist: " + args.path);
    }
    if (args.saveCurrentFirst && app.project.file && app.project.dirty) {
        app.project.save();
    }
    app.openFast(f);
    return {
        file: app.project.file ? app.project.file.fsName : null,
        numItems: app.project.numItems
    };
}, false);

AEMCP_STUDIO.registerOp("comp_list", function () {
    var out = [];
    var i, it;
    for (i = 1; i <= app.project.numItems; i++) {
        it = app.project.item(i);
        if (it instanceof CompItem) {
            out.push({
                id: it.id,
                name: it.name,
                width: it.width,
                height: it.height,
                pixelAspect: it.pixelAspect,
                frameRate: it.frameRate,
                duration: it.duration,
                time: it.time,
                workAreaStart: it.workAreaStart,
                workAreaDuration: it.workAreaDuration,
                numLayers: it.numLayers,
                renderer: it.renderer
            });
        }
    }
    return { count: out.length, comps: out };
}, true);

AEMCP_STUDIO.registerOp("comp_info", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var layers = [];
    var i, lyr, info, fxGroup;
    for (i = 1; i <= comp.numLayers; i++) {
        lyr = comp.layer(i);
        fxGroup = lyr.property("ADBE Effect Parade");
        info = {
            index: lyr.index,
            id: lyr.id,
            name: lyr.name,
            type: AEMCP_STUDIO.layerTypeName(lyr),
            enabled: !!lyr.enabled,
            locked: !!lyr.locked,
            shy: !!lyr.shy,
            solo: !!lyr.solo,
            threeDLayer: !!lyr.threeDLayer,
            guideLayer: !!lyr.guideLayer,
            inPoint: lyr.inPoint,
            outPoint: lyr.outPoint,
            startTime: lyr.startTime,
            parentId: lyr.parent ? lyr.parent.id : null,
            effectCount: fxGroup ? fxGroup.numProperties : 0
        };
        try {
            if (typeof lyr.trackMatteType !== "undefined") {
                info.hasTrackMatte = (lyr.trackMatteType !== TrackMatteType.NO_TRACK_MATTE);
            }
            if (typeof lyr.trackMatteLayer !== "undefined" && lyr.trackMatteLayer) {
                info.trackMatteLayerId = lyr.trackMatteLayer.id;
            }
        } catch (eTm) {}
        layers.push(info);
    }
    return {
        id: comp.id,
        name: comp.name,
        width: comp.width,
        height: comp.height,
        pixelAspect: comp.pixelAspect,
        frameRate: comp.frameRate,
        duration: comp.duration,
        time: comp.time,
        workAreaStart: comp.workAreaStart,
        workAreaDuration: comp.workAreaDuration,
        bgColor: AEMCP_STUDIO.safeValue(comp.bgColor),
        motionBlur: !!comp.motionBlur,
        renderer: comp.renderer,
        renderers: AEMCP_STUDIO.safeValue(comp.renderers),
        numLayers: comp.numLayers,
        layers: layers
    };
}, true);

AEMCP_STUDIO.registerOp("comp_create", function (args) {
    var name = (args && args.name) ? String(args.name) : "Comp 1";
    var width = (args && args.width) ? Number(args.width) : 1920;
    var height = (args && args.height) ? Number(args.height) : 1080;
    var pixelAspect = (args && args.pixelAspect) ? Number(args.pixelAspect) : 1;
    var duration = (args && args.duration) ? Number(args.duration) : 10;
    var frameRate = (args && args.frameRate) ? Number(args.frameRate) : 25;

    var comp = app.project.items.addComp(name, width, height, pixelAspect, duration, frameRate);
    if (args && args.bgColor && AEMCP_STUDIO.isArray(args.bgColor)) {
        comp.bgColor = args.bgColor;
    }
    if (!args || args.open !== false) {
        comp.openInViewer();
    }
    return {
        id: comp.id,
        name: comp.name,
        width: comp.width,
        height: comp.height,
        frameRate: comp.frameRate,
        duration: comp.duration
    };
}, false);

AEMCP_STUDIO.registerOp("comp_modify", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    if (args.name !== undefined) comp.name = String(args.name);
    if (args.width !== undefined) comp.width = Number(args.width);
    if (args.height !== undefined) comp.height = Number(args.height);
    if (args.pixelAspect !== undefined) comp.pixelAspect = Number(args.pixelAspect);
    if (args.frameRate !== undefined) comp.frameRate = Number(args.frameRate);
    if (args.duration !== undefined) comp.duration = Number(args.duration);
    if (args.bgColor !== undefined) comp.bgColor = args.bgColor;
    if (args.motionBlur !== undefined) comp.motionBlur = !!args.motionBlur;
    if (args.workAreaStart !== undefined) comp.workAreaStart = Number(args.workAreaStart);
    if (args.workAreaDuration !== undefined) comp.workAreaDuration = Number(args.workAreaDuration);
    if (args.time !== undefined) comp.time = Number(args.time);
    return {
        id: comp.id,
        name: comp.name,
        width: comp.width,
        height: comp.height,
        frameRate: comp.frameRate,
        duration: comp.duration,
        time: comp.time
    };
}, false);

AEMCP_STUDIO.registerOp("comp_time_get", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    return {
        id: comp.id,
        name: comp.name,
        time: comp.time,
        frameRate: comp.frameRate,
        frameDuration: comp.frameDuration,
        displayStartTime: comp.displayStartTime,
        displayStartFrame: comp.displayStartFrame,
        duration: comp.duration,
        workAreaStart: comp.workAreaStart,
        workAreaDuration: comp.workAreaDuration
    };
}, true);

AEMCP_STUDIO.registerOp("comp_time_set", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    if (args.time === undefined || args.time === null) {
        throw new Error("comp_time_set requires 'time' in seconds");
    }
    comp.time = Number(args.time);
    return { id: comp.id, name: comp.name, time: comp.time };
}, false);

AEMCP_STUDIO.checkGroupExpressions = function (group, lyr, issues) {
    var k, p;
    if (!group || !group.numProperties) return;
    for (k = 1; k <= group.numProperties; k++) {
        p = group.property(k);
        if (!p) continue;
        if (p.propertyType === PropertyType.PROPERTY) {
            if (p.canSetExpression && p.expressionEnabled && p.expressionError) {
                issues.push({
                    layerIndex: lyr.index,
                    layerName: lyr.name,
                    property: p.name,
                    matchName: p.matchName,
                    error: p.expressionError
                });
            }
        } else {
            AEMCP_STUDIO.checkGroupExpressions(p, lyr, issues);
        }
    }
};

AEMCP_STUDIO.registerOp("comp_check", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var zeroLength = [];
    var badInOut = [];
    var missingFootage = [];
    var exprErrors = [];
    var i, lyr;

    for (i = 1; i <= comp.numLayers; i++) {
        lyr = comp.layer(i);
        if (lyr.outPoint <= lyr.inPoint) {
            zeroLength.push({ index: lyr.index, id: lyr.id, name: lyr.name, inPoint: lyr.inPoint, outPoint: lyr.outPoint });
        }
        if (lyr.outPoint < 0 || lyr.inPoint > comp.duration) {
            badInOut.push({ index: lyr.index, id: lyr.id, name: lyr.name, inPoint: lyr.inPoint, outPoint: lyr.outPoint });
        }
        if ((lyr instanceof AVLayer) && lyr.source && (lyr.source instanceof FootageItem) && lyr.source.footageMissing) {
            missingFootage.push({ index: lyr.index, id: lyr.id, name: lyr.name, sourceName: lyr.source.name });
        }
        AEMCP_STUDIO.checkGroupExpressions(lyr, lyr, exprErrors);
    }

    return {
        comp: { id: comp.id, name: comp.name, numLayers: comp.numLayers },
        healthy: (zeroLength.length === 0 && missingFootage.length === 0 && exprErrors.length === 0),
        zeroLengthLayers: zeroLength,
        outOfRangeLayers: badInOut,
        missingFootage: missingFootage,
        expressionErrors: exprErrors
    };
}, true);

AEMCP_STUDIO.findOrCreateFolder = function (name) {
    var i, it;
    for (i = 1; i <= app.project.numItems; i++) {
        it = app.project.item(i);
        if ((it instanceof FolderItem) && it.name === name) return it;
    }
    return app.project.items.addFolder(name);
};

AEMCP_STUDIO.registerOp("comp_slice_screens", function (args) {
    if (!args || !AEMCP_STUDIO.isArray(args.screens) || args.screens.length === 0) {
        throw new Error("comp_slice_screens requires non-empty 'screens' array");
    }
    var master = AEMCP_STUDIO.findComp(args.masterComp || args.comp);
    var folderName = args.folderName ? String(args.folderName) : (master.name + "_Slices");
    var folder = AEMCP_STUDIO.findOrCreateFolder(folderName);
    var addGuides = (args.addGuideOverlay !== false);
    var queueRender = !!args.queueToRender;
    var prefix = args.namePrefix ? String(args.namePrefix) : "";

    var created = [];
    var i, sc, cname, sComp, nested, tr, guideText, borderLayer, shapeGrp, rectPath, strokeGrp;
    for (i = 0; i < args.screens.length; i++) {
        sc = args.screens[i];
        if (!sc || !sc.name || !sc.width || !sc.height) {
            throw new Error("Each screen must include name, width, height (index " + i + ")");
        }
        var sx = Number(sc.x || 0);
        var sy = Number(sc.y || 0);
        var sw = Math.round(Number(sc.width));
        var sh = Math.round(Number(sc.height));
        cname = prefix + String(sc.name) + "_" + sw + "x" + sh;

        sComp = app.project.items.addComp(cname, sw, sh, master.pixelAspect, master.duration, master.frameRate);
        sComp.parentFolder = folder;
        sComp.bgColor = master.bgColor;

        nested = sComp.layers.add(master);
        nested.name = master.name;
        tr = nested.property("ADBE Transform Group");
        /* Top-left anchor [0,0] + [-sx, -sy] position prevents .5px half-pixel blur on odd dimensions */
        tr.property("ADBE Anchor Point").setValue([0, 0]);
        tr.property("ADBE Position").setValue([-sx, -sy]);

        if (addGuides) {
            borderLayer = sComp.layers.addShape();
            borderLayer.name = "GUIDE_" + sc.name;
            borderLayer.guideLayer = true;
            shapeGrp = borderLayer.property("ADBE Root Vectors Group").addProperty("ADBE Vector Group");
            shapeGrp.name = "FrameBorder";
            rectPath = shapeGrp.property("ADBE Vectors Group").addProperty("ADBE Vector Shape - Rect");
            rectPath.property("ADBE Vector Rect Size").setValue([sw - 2, sh - 2]);
            strokeGrp = shapeGrp.property("ADBE Vectors Group").addProperty("ADBE Vector Graphic - Stroke");
            strokeGrp.property("ADBE Vector Stroke Color").setValue([0, 1, 0.7, 1]);
            strokeGrp.property("ADBE Vector Stroke Width").setValue(2);

            guideText = sComp.layers.addText(
                String(sc.name) + " | " + sw + "x" + sh + " | @(" + sx + "," + sy + ")"
            );
            guideText.name = "GUIDE_Label_" + sc.name;
            guideText.guideLayer = true;
            var tdProp = guideText.property("ADBE Text Properties").property("ADBE Text Document");
            var td = tdProp.value;
            td.fontSize = Math.max(20, Math.min(48, Math.round(sh * 0.04)));
            td.fillColor = [0, 1, 0.7];
            tdProp.setValue(td);
            guideText.property("ADBE Transform Group").property("ADBE Anchor Point").setValue([0, 0]);
            guideText.property("ADBE Transform Group").property("ADBE Position").setValue([24, 48]);
        }

        if (queueRender) {
            app.project.renderQueue.items.add(sComp);
        }

        created.push({
            id: sComp.id,
            name: sComp.name,
            width: sw,
            height: sh,
            x: sx,
            y: sy
        });
    }

    return {
        masterComp: { id: master.id, name: master.name, width: master.width, height: master.height },
        folderId: folder.id,
        folderName: folder.name,
        queuedToRender: queueRender,
        slices: created
    };
}, false);
