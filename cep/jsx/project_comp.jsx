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
        canSaveUntitledOnRevert: true,
        projectAvailable: !!p,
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

AEMCP_STUDIO.isSnapshotFile = function (file) {
    return !!file && /(^|[\\\/])\.ae-studio-snapshots[\\\/][^\\\/]+$|\.aes-[a-f0-9]{12}-[a-f0-9]{12}\.aepx?$/i.test(file.fsName);
};

AEMCP_STUDIO.checkProjectSource = function (p, args) {
    if (args && args.expectedProjectFile !== undefined && args.expectedProjectFile !== (p && p.file ? p.file.fsName : null)) {
        throw new Error("The active project changed. Recheck ae_status before retrying.");
    }
};

AEMCP_STUDIO.registerOp("project_save", function (args) {
    var p = app.project;
    AEMCP_STUDIO.checkProjectSource(p, args);
    if (args && args.saveAsPath) {
        var f = new File(args.saveAsPath);
        if (AEMCP_STUDIO.isSnapshotFile(f) || (AEMCP_STUDIO.isSnapshotFile(p.file) && f.exists)) {
            throw new Error("Choose a new working file outside the snapshots folder.");
        }
        p.save(AEMCP_STUDIO.ensureParentFolder(args.saveAsPath));
    } else {
        if (!p.file) throw new Error("Project has never been saved. Provide saveAsPath.");
        AEMCP_STUDIO.saveProjectChecked(p);
    }
    return { file: p.file ? p.file.fsName : null, dirty: !!p.dirty };
}, false);

AEMCP_STUDIO.saveProjectChecked = function (p, saveAsPath) {
    var dest;
    if (p.file) {
        if (saveAsPath) {
            throw new Error("The project is no longer untitled. Check the current file before retrying.");
        }
        if (AEMCP_STUDIO.isSnapshotFile(p.file)) throw new Error("Snapshot is read-only. Save As a new working file first.");
        dest = p.file;
        p.save();
    } else {
        if (!saveAsPath || !/\.aep$/i.test(saveAsPath)) {
            throw new Error("Untitled project has unsaved changes. Provide a new .aep saveAsPath.");
        }
        if (AEMCP_STUDIO.isSnapshotFile(new File(saveAsPath))) throw new Error("Save outside the snapshots folder.");
        dest = AEMCP_STUDIO.ensureParentFolder(saveAsPath);
        if (dest.exists) {
            throw new Error("The requested saveAsPath already exists. Choose a new file.");
        }
        p.save(dest);
    }
    if (!p.file || p.file.fsName !== dest.fsName || p.dirty || !p.file.exists) {
        throw new Error("AE did not confirm the save. Check the project file and save manually before retrying.");
    }
};

AEMCP_STUDIO.registerOp("project_snapshot_prep", function (args) {
    var p = app.project;
    AEMCP_STUDIO.checkProjectSource(p, args);
    if (!p.file) {
        throw new Error("Project has not been saved on disk yet. Please save the .aep file first so snapshot can copy without hijacking your active path.");
    }
    if ((!args || args.saveFirst !== false) && p.dirty) {
        AEMCP_STUDIO.saveProjectChecked(p);
    }
    return {
        file: p.file.fsName,
        dirty: !!p.dirty,
        projectName: p.file.displayName || p.file.name
    };
}, false);

AEMCP_STUDIO.registerOp("project_open", function (args) {
    var f, p, savedCurrentFile;
    try {
        if (!args || !args.path) throw new Error("project_open requires 'path'");
        f = new File(args.path);
        if (!f.exists) throw new Error("Project file does not exist: " + args.path);
        if (AEMCP_STUDIO.isSnapshotFile(f)) throw new Error("Use ae_project revert to open a working copy of the snapshot.");
        p = app.project;
        AEMCP_STUDIO.checkProjectSource(p, args);
        if (p && p.dirty) {
            if (!args.saveCurrentFirst) throw new Error("There are unsaved changes. Save them before opening another project.");
            AEMCP_STUDIO.saveProjectChecked(p, args.saveAsPath);
        }
        savedCurrentFile = p && p.file ? p.file.fsName : null;
    } catch (beforeOpen) {
        var failure = new Error(String(beforeOpen.message || beforeOpen));
        failure.details = { openAttempted: false };
        throw failure;
    }
    if (app.open) app.open(f);
    else app.openFast(f);
    if (!app.project || !app.project.file || (!args.verifyPathInNode && app.project.file.fsName !== f.fsName)) {
        throw new Error("AE did not open the requested project. Check the active project before retrying.");
    }
    return {
        file: app.project.file ? app.project.file.fsName : null,
        previousProjectFile: savedCurrentFile,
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
    // Validate the whole request, including raw batch arguments, before renaming.
    var ordered = ["name", "width", "height", "pixelAspect", "frameRate", "duration",
        "bgColor", "motionBlur", "workAreaStart", "workAreaDuration", "time"];
    var fields = [], before = {}, i, k, v;
    var duration = args.duration !== undefined ? args.duration : comp.duration;
    function inRange(n, lo, hi) {
        return typeof n === "number" && isFinite(n) && n >= lo && n <= hi;
    }
    function valid(field, value) {
        if (field === "name") return typeof value === "string" && value.length > 0;
        if (field === "width" || field === "height") return inRange(value, 1, 30000) && Math.floor(value) === value;
        if (field === "pixelAspect") return inRange(value, 0.01, 100);
        if (field === "frameRate") return inRange(value, 1, 999);
        if (field === "duration") return inRange(value, 0, 10800) && value > 0;
        if (field === "motionBlur") return typeof value === "boolean";
        if (field === "bgColor") {
            return AEMCP_STUDIO.isArray(value) && value.length === 3 &&
                inRange(value[0], 0, 1) && inRange(value[1], 0, 1) && inRange(value[2], 0, 1);
        }
        return inRange(value, 0, duration) && (field !== "workAreaDuration" || value > 0);
    }
    for (i = 0; i < ordered.length; i++) {
        k = ordered[i];
        v = args[k];
        if (v === undefined) continue;
        if (!valid(k, v)) throw new Error("Invalid comp_modify " + k + " (no fields written)");
        fields.push(k);
        before[k] = comp[k];
    }
    var fps = args.frameRate !== undefined ? args.frameRate : comp.frameRate;
    var frame = 1 / fps, epsilon = 0.000001;
    var moveStart = args.workAreaStart !== undefined, setLength = args.workAreaDuration !== undefined;
    var start = moveStart ? args.workAreaStart : (comp.workAreaStart || 0);
    if (args.duration !== undefined && duration < frame - epsilon) {
        throw new Error("Composition must span at least one frame (no fields written)");
    }
    if ((moveStart && start + frame > duration + epsilon) ||
            (setLength && (args.workAreaDuration < frame - epsilon || start + args.workAreaDuration > duration + epsilon))) {
        throw new Error("Work area must fit the composition and span at least one frame. Supply both start and duration when moving it (no fields written)");
    }
    if (moveStart || setLength || args.duration !== undefined || args.frameRate !== undefined) {
        before.workAreaStart = comp.workAreaStart;
        before.workAreaDuration = comp.workAreaDuration;
    }
    try {
        for (i = 0; i < fields.length; i++) {
            k = fields[i];
            if (k === "workAreaStart") {
                // AE clamps a move beyond the old end to its last frame. Extend first,
                // then preserve the previous length where possible on start-only moves.
                var oldLength = comp.workAreaDuration;
                if (start + comp.frameDuration > comp.workAreaStart + oldLength + epsilon) {
                    comp.workAreaDuration = comp.duration - comp.workAreaStart;
                }
                comp.workAreaStart = start;
                var retained = Math.min(oldLength, comp.duration - comp.workAreaStart);
                if (!setLength && Math.abs(comp.workAreaDuration - retained) > epsilon) comp.workAreaDuration = retained;
                if (Math.abs(comp.workAreaStart - start) > comp.frameDuration / 2 + epsilon) {
                    throw new Error("AE adjusted the requested start by more than half a frame");
                }
            } else if (k !== "workAreaDuration" || Math.abs(comp.workAreaDuration - args[k]) > epsilon) {
                // AE may reject even a no-op duration assignment on the very last frame.
                comp[k] = args[k];
            }
        }
    } catch (eSet) {
        // Re-read even the rejecting setter. Do not undo unrelated host edits.
        var info = { compId: comp.id, failedField: k, changed: [], unknown: [], unexecuted: fields.slice(i + 1) };
        var j, field, current;
        // Duration, frame rate and work area setters can also change unrequested range fields.
        for (j = 0; j < ordered.length; j++) {
            field = ordered[j];
            if (!before.hasOwnProperty(field)) continue;
            try {
                current = comp[field];
                if (JSON.stringify(before[field]) !== JSON.stringify(current)) {
                    info.changed.push({ field: field, before: before[field], after: current });
                }
            } catch (eRead) { info.unknown.push(field); }
        }
        info.status = info.unknown.length ? "unknown" : (info.changed.length ? "partial" : "failed");
        var failure = new Error("comp_modify " + k + " failed: " + String(eSet) + ". Check changed fields before retrying.");
        failure.details = info;
        throw failure;
    }
    return {
        id: comp.id,
        name: comp.name,
        width: comp.width,
        height: comp.height,
        frameRate: comp.frameRate,
        duration: comp.duration,
        workAreaStart: comp.workAreaStart,
        workAreaDuration: comp.workAreaDuration,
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

/* Layer.numProperties omits native named groups such as Transform. Keep the
 * validator and the panel on the same traversal without visiting a root twice. */
AEMCP_STUDIO.visitExpressionChildren = function (group, lyr, visit) {
    var k, p, seen = {}, named;
    if (!group) return;
    for (k = 1; k <= group.numProperties; k++) {
        p = group.property(k);
        if (!p) continue;
        if (group === lyr) seen[p.matchName] = true;
        if (visit(p) === false) return;
    }
    if (group !== lyr) return;
    named = ["ADBE Transform Group", "ADBE Text Properties", "ADBE Root Vectors Group",
        "ADBE Camera Options Group", "ADBE Light Options Group", "ADBE Audio Group",
        "ADBE Time Remapping", "ADBE Material Options Group", "ADBE Layer Styles"];
    for (k = 0; k < named.length; k++) {
        if (seen[named[k]]) continue;
        try { p = group.property(named[k]); } catch (unsupported) { continue; }
        if (p && p.matchName === named[k] && visit(p) === false) return;
    }
};

AEMCP_STUDIO.checkGroupExpressions = function (group, lyr, issues) {
    AEMCP_STUDIO.visitExpressionChildren(group, lyr, function (p) {
        if (p.propertyType === PropertyType.PROPERTY) {
            var error = p.canSetExpression && p.expressionError;
            if (error) {
                issues.push({
                    layerId: lyr.id,
                    layerIndex: lyr.index,
                    layerName: lyr.name,
                    property: p.name,
                    matchName: p.matchName,
                    enabled: !!p.expressionEnabled,
                    error: String(error)
                });
            }
        } else {
            AEMCP_STUDIO.checkGroupExpressions(p, lyr, issues);
        }
    });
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
