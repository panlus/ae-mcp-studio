/* AE MCP Studio - scene3d_io.jsx (Strict ES3: 3D, Footage, Items, Markers, Guides, Render Queue, App, Batch) */

/* ---------------- 3D Operations ---------------- */

AEMCP_STUDIO.registerOp("scene3d_info", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var threeDLayers = [];
    var i, lyr;
    for (i = 1; i <= comp.numLayers; i++) {
        lyr = comp.layer(i);
        if (lyr.threeDLayer || (lyr instanceof CameraLayer) || (lyr instanceof LightLayer)) {
            threeDLayers.push({
                index: lyr.index,
                id: lyr.id,
                name: lyr.name,
                type: AEMCP_STUDIO.layerTypeName(lyr)
            });
        }
    }
    return {
        comp: { id: comp.id, name: comp.name },
        renderer: comp.renderer,
        renderers: AEMCP_STUDIO.safeValue(comp.renderers),
        threeDLayers: threeDLayers
    };
}, true);

AEMCP_STUDIO.matchRendererName = function (comp, reqRaw) {
    var avail = comp.renderers || [];
    var req = String(reqRaw || "").toLowerCase();
    var matched = null;
    var i, r;
    for (i = 0; i < avail.length; i++) {
        r = String(avail[i]);
        if (r.toLowerCase() === req) { matched = r; break; }
    }
    if (!matched) {
        for (i = 0; i < avail.length; i++) {
            r = String(avail[i]);
            if (req === "classic" && (r.indexOf("Classic") >= 0 || r.indexOf("Ernst") >= 0)) { matched = r; break; }
            if (req === "advanced" && r.indexOf("Advanced") >= 0) { matched = r; break; }
            if ((req === "c4d" || req === "cinema4d") && (r.indexOf("Calder") >= 0 || r.indexOf("Cinema") >= 0 || r.indexOf("C4D") >= 0)) { matched = r; break; }
            if (r.toLowerCase().indexOf(req) >= 0) { matched = r; break; }
        }
    }
    if (!matched) {
        throw new Error("Renderer '" + reqRaw + "' not matched in available renderers: " + JSON.stringify(avail));
    }
    comp.renderer = matched;
    return matched;
};

AEMCP_STUDIO.registerOp("scene3d_renderer_set", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var avail = comp.renderers || [];
    AEMCP_STUDIO.matchRendererName(comp, args.renderer);
    return { comp: comp.name, renderer: comp.renderer, available: avail };
}, false);

AEMCP_STUDIO.registerOp("scene3d_camera_set", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var lyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    if (!(lyr instanceof CameraLayer)) throw new Error("Layer '" + lyr.name + "' is not a CameraLayer");
    var opts = lyr.property("ADBE Camera Options Group");
    var map = {
        zoom: "ADBE Camera Zoom",
        depthOfField: "ADBE Camera Depth of Field",
        focusDistance: "ADBE Camera Focus Distance",
        aperture: "ADBE Camera Aperture",
        blurLevel: "ADBE Camera Blur Level",
        irisShape: "ADBE Camera Iris Shape",
        irisRotation: "ADBE Camera Iris Rotation",
        irisRoundness: "ADBE Camera Iris Roundness",
        irisAspectRatio: "ADBE Camera Iris Aspect Ratio",
        irisDiffractionFringe: "ADBE Camera Iris Diffraction Fringe",
        highlightGain: "ADBE Camera Highlight Gain",
        highlightThreshold: "ADBE Camera Highlight Threshold",
        highlightSaturation: "ADBE Camera Highlight Saturation"
    };
    var keys = AEMCP_STUDIO.objKeys(args.params || args);
    var src = args.params || args;
    var i, k, mn, pr;
    for (i = 0; i < keys.length; i++) {
        k = keys[i];
        mn = map[k];
        if (!mn) continue;
        pr = opts.property(mn);
        if (pr) pr.setValue(src[k]);
    }
    return { layer: lyr.name, zoom: opts.property("ADBE Camera Zoom").value };
}, false);

AEMCP_STUDIO.registerOp("scene3d_light_set", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var lyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    if (!(lyr instanceof LightLayer)) throw new Error("Layer '" + lyr.name + "' is not a LightLayer");
    if (args.lightType) {
        var lt = String(args.lightType).toLowerCase();
        if (lt === "spot") lyr.lightType = LightType.SPOT;
        else if (lt === "parallel") lyr.lightType = LightType.PARALLEL;
        else if (lt === "ambient") lyr.lightType = LightType.AMBIENT;
        else if (lt === "environment") lyr.lightType = LightType.ENVIRONMENT;
        else lyr.lightType = LightType.POINT;
    }
    var opts = lyr.property("ADBE Light Options Group");
    var map = {
        intensity: "ADBE Light Intensity",
        color: "ADBE Light Color",
        coneAngle: "ADBE Light Cone Angle",
        coneFeather: "ADBE Light Cone Feather",
        falloff: "ADBE Light Falloff Type",
        radius: "ADBE Light Radius",
        falloffDistance: "ADBE Light Falloff Distance",
        castsShadows: "ADBE Light Casts Shadows",
        shadowDarkness: "ADBE Light Shadow Darkness",
        shadowDiffusion: "ADBE Light Shadow Diffusion"
    };
    var src = args.params || args;
    var keys = AEMCP_STUDIO.objKeys(src);
    var i, k, mn, pr;
    for (i = 0; i < keys.length; i++) {
        k = keys[i];
        mn = map[k];
        if (!mn) continue;
        pr = opts.property(mn);
        if (pr) pr.setValue(src[k]);
    }
    return { layer: lyr.name, intensity: opts.property("ADBE Light Intensity").value };
}, false);

AEMCP_STUDIO.registerOp("scene3d_material_set", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var lyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    if (!lyr.threeDLayer) lyr.threeDLayer = true;
    var mat = lyr.property("ADBE Material Options Group");
    if (!mat) throw new Error("Layer '" + lyr.name + "' has no Material Options");
    var map = {
        castsShadows: "ADBE Casts Shadows",
        lightTransmission: "ADBE Light Transmission",
        acceptsShadows: "ADBE Accepts Shadows",
        acceptsLights: "ADBE Accepts Lights",
        ambient: "ADBE Ambient Coefficient",
        diffuse: "ADBE Diffuse Coefficient",
        specular: "ADBE Specular Coefficient",
        specularIntensity: "ADBE Specular Coefficient",
        shininess: "ADBE Shininess Coefficient",
        specularShininess: "ADBE Shininess Coefficient",
        metal: "ADBE Metal Coefficient",
        metalness: "ADBE Metal Coefficient"
    };
    var src = args.params || args;
    var keys = AEMCP_STUDIO.objKeys(src);
    var updated = [];
    var skipped = [];
    var i, k, mn, pr;
    for (i = 0; i < keys.length; i++) {
        k = keys[i];
        mn = map[k];
        if (!mn) continue;
        pr = mat.property(mn);
        if (AEMCP_STUDIO.isWritableProp(pr)) {
            try {
                pr.setValue(src[k]);
                updated.push(k);
            } catch (eSetMat) {
                skipped.push({ key: k, reason: String(eSetMat.message || eSetMat) });
            }
        } else {
            skipped.push({ key: k, reason: "Property unavailable or read-only under current renderer" });
        }
    }
    return { layer: lyr.name, updated: updated, skipped: skipped };
}, false);

AEMCP_STUDIO.findFirstCamera = function (comp) {
    var i, lyr;
    for (i = 1; i <= comp.numLayers; i++) {
        lyr = comp.layer(i);
        if (lyr instanceof CameraLayer) return lyr;
    }
    return null;
};

AEMCP_STUDIO.findPrecompLayerName = function (masterComp, childComp) {
    var i, lyr;
    for (i = 1; i <= masterComp.numLayers; i++) {
        lyr = masterComp.layer(i);
        if (lyr.source && lyr.source === childComp) return lyr.name;
    }
    return null;
};

AEMCP_STUDIO.bindExprSafe = function (group, matchName, exprText, errorsOut) {
    var p;
    try { p = group.property(matchName); } catch (e0) { return false; }
    if (!p || !p.canSetExpression) return false;
    try {
        p.expression = String(exprText);
        if (p.expressionError) {
            errorsOut.push({ property: matchName, error: p.expressionError });
        }
        return true;
    } catch (e1) {
        errorsOut.push({ property: matchName, error: String(e1.message || e1) });
        return false;
    }
};

AEMCP_STUDIO.clearExprAndSet = function (group, matchName, val) {
    var p;
    try { p = group.property(matchName); } catch (e0) { return; }
    if (!p) return;
    try { if (p.canSetExpression) p.expression = ""; } catch (e1) {}
    try { if (AEMCP_STUDIO.isWritableProp(p)) p.setValue(val); } catch (e2) {}
};

AEMCP_STUDIO.linkCameraBetweenComps = function (opts) {
    if (!opts || !opts.masterComp) throw new Error("link_camera requires 'masterComp'");
    var childComp = AEMCP_STUDIO.findComp(opts.comp);
    var masterComp = AEMCP_STUDIO.findComp(opts.masterComp);
    if (opts.syncLights && childComp.id === masterComp.id) {
        throw new Error("syncLights requires different source and target compositions");
    }
    var masterCam = opts.masterCamera ? AEMCP_STUDIO.findLayer(masterComp, opts.masterCamera) : AEMCP_STUDIO.findFirstCamera(masterComp);
    if (!masterCam || !(masterCam instanceof CameraLayer)) {
        throw new Error("No camera found in masterComp '" + masterComp.name + "'");
    }

    var preLayerName = opts.precompLayerName || AEMCP_STUDIO.findPrecompLayerName(masterComp, childComp);
    var targetCam = null;
    if (opts.targetCamera) {
        targetCam = AEMCP_STUDIO.findLayer(childComp, opts.targetCamera);
        if (!(targetCam instanceof CameraLayer)) throw new Error("targetCamera is not a CameraLayer");
    } else {
        targetCam = AEMCP_STUDIO.findFirstCamera(childComp);
        if (!targetCam) {
            targetCam = childComp.layers.addCamera(opts.name ? String(opts.name) : (masterCam.name + "_Sync"), [childComp.width * 0.5, childComp.height * 0.5]);
        }
    }

    var prefix = "var m=comp(" + JSON.stringify(masterComp.name) + ");\nvar c=m.layer(" + JSON.stringify(masterCam.name) + ");\n";
    if (preLayerName) {
        prefix += "var t=time+m.layer(" + JSON.stringify(preLayerName) + ").startTime;\n";
    } else {
        prefix += "var t=time;\n";
    }

    var useWorld = (masterCam.parent !== null) || !!opts.forceWorldSpace;
    var exprErrors = [];
    var tgtTr = targetCam.property("ADBE Transform Group");

    if (useWorld) {
        AEMCP_STUDIO.bindExprSafe(tgtTr, "ADBE Position", prefix + "c.toWorld([0,0,0], t);", exprErrors);
        var hasPoi = false;
        try { hasPoi = !!masterCam.property("ADBE Transform Group").property("ADBE Anchor Point"); } catch (ePoi) {}
        if (hasPoi) {
            AEMCP_STUDIO.bindExprSafe(tgtTr, "ADBE Anchor Point", prefix + "c.toWorld([0,0,1000], t);", exprErrors);
        }
        AEMCP_STUDIO.clearExprAndSet(tgtTr, "ADBE Orientation", [0, 0, 0]);
        AEMCP_STUDIO.clearExprAndSet(tgtTr, "ADBE Rotate X", 0);
        AEMCP_STUDIO.clearExprAndSet(tgtTr, "ADBE Rotate Y", 0);
        var rollExpr = prefix +
            "var f=normalize(c.toWorldVec([0,0,1], t));\n" +
            "var u=normalize(c.toWorldVec([0,-1,0], t));\n" +
            "var wu=[0,-1,0];\n" +
            "var r=cross(f, wu);\n" +
            "if (length(r) < 0.0001) { r=[1,0,0]; } else { r=normalize(r); }\n" +
            "var upRef=cross(r, f);\n" +
            "radiansToDegrees(Math.atan2(dot(u, r), dot(u, upRef)));";
        AEMCP_STUDIO.bindExprSafe(tgtTr, "ADBE Rotate Z", rollExpr, exprErrors);
    } else {
        AEMCP_STUDIO.bindExprSafe(tgtTr, "ADBE Position", prefix + "c.transform.position.valueAtTime(t);", exprErrors);
        AEMCP_STUDIO.bindExprSafe(tgtTr, "ADBE Anchor Point", prefix + "c.transform.pointOfInterest.valueAtTime(t);", exprErrors);
        AEMCP_STUDIO.bindExprSafe(tgtTr, "ADBE Orientation", prefix + "c.transform.orientation.valueAtTime(t);", exprErrors);
        AEMCP_STUDIO.bindExprSafe(tgtTr, "ADBE Rotate X", prefix + "c.transform.xRotation.valueAtTime(t);", exprErrors);
        AEMCP_STUDIO.bindExprSafe(tgtTr, "ADBE Rotate Y", prefix + "c.transform.yRotation.valueAtTime(t);", exprErrors);
        AEMCP_STUDIO.bindExprSafe(tgtTr, "ADBE Rotate Z", prefix + "c.transform.zRotation.valueAtTime(t);", exprErrors);
    }

    var masterOpts = masterCam.property("ADBE Camera Options Group");
    var tgtOpts = targetCam.property("ADBE Camera Options Group");
    var camOptMap = [
        "ADBE Camera Zoom",
        "ADBE Camera Depth of Field",
        "ADBE Camera Focus Distance",
        "ADBE Camera Aperture",
        "ADBE Camera Blur Level"
    ];
    var i, mn, mOpt, tOpt;
    for (i = 0; i < camOptMap.length; i++) {
        mn = camOptMap[i];
        try {
            mOpt = masterOpts ? masterOpts.property(mn) : null;
            tOpt = tgtOpts ? tgtOpts.property(mn) : null;
            if (mOpt && tOpt && tOpt.canSetExpression) {
                AEMCP_STUDIO.bindExprSafe(
                    tgtOpts,
                    mn,
                    prefix + "c(\"ADBE Camera Options Group\")(" + mOpt.propertyIndex + ").valueAtTime(t);",
                    exprErrors
                );
            }
        } catch (eCamOpt) {}
    }

    var syncedLights = [];
    if (opts.syncLights) {
        var j, ml, cl, lPrefix, clTr, clOpts, mlOpts, lmn, mlOpt, clOpt;
        var lightOptMap = [
            "ADBE Light Intensity",
            "ADBE Light Color",
            "ADBE Light Cone Angle",
            "ADBE Light Cone Feather"
        ];
        for (j = 1; j <= masterComp.numLayers; j++) {
            ml = masterComp.layer(j);
            if (!(ml instanceof LightLayer)) continue;
            cl = childComp.layers.addLight(ml.name + "_Sync", [childComp.width * 0.5, childComp.height * 0.5]);
            cl.lightType = ml.lightType;
            lPrefix = "var m=comp(" + JSON.stringify(masterComp.name) + ");\nvar l=m.layer(" + JSON.stringify(ml.name) + ");\n" +
                (preLayerName ? ("var t=time+m.layer(" + JSON.stringify(preLayerName) + ").startTime;\n") : "var t=time;\n");
            clTr = cl.property("ADBE Transform Group");
            clOpts = cl.property("ADBE Light Options Group");
            mlOpts = ml.property("ADBE Light Options Group");
            AEMCP_STUDIO.bindExprSafe(clTr, "ADBE Position", lPrefix + "l.toWorld([0,0,0], t);", exprErrors);
            if (ml.lightType === LightType.SPOT || ml.lightType === LightType.PARALLEL) {
                AEMCP_STUDIO.bindExprSafe(clTr, "ADBE Anchor Point", lPrefix + "l.toWorld([0,0,1000], t);", exprErrors);
            }
            if (mlOpts && clOpts) {
                var k;
                for (k = 0; k < lightOptMap.length; k++) {
                    lmn = lightOptMap[k];
                    try {
                        mlOpt = mlOpts.property(lmn);
                        clOpt = clOpts.property(lmn);
                        if (mlOpt && clOpt && clOpt.canSetExpression) {
                            AEMCP_STUDIO.bindExprSafe(
                                clOpts,
                                lmn,
                                lPrefix + "l(\"ADBE Light Options Group\")(" + mlOpt.propertyIndex + ").valueAtTime(t);",
                                exprErrors
                            );
                        }
                    } catch (eLOpt) {}
                }
            }
            syncedLights.push({ masterId: ml.id, targetId: cl.id, name: cl.name });
        }
    }

    return {
        masterComp: { id: masterComp.id, name: masterComp.name },
        childComp: { id: childComp.id, name: childComp.name },
        masterCamera: { id: masterCam.id, name: masterCam.name },
        targetCamera: { id: targetCam.id, name: targetCam.name },
        mode: useWorld ? "world_space" : "direct",
        precompLayerName: preLayerName,
        syncedLights: syncedLights,
        expressionErrors: exprErrors
    };
};

AEMCP_STUDIO.registerOp("scene3d_link_camera", function (args) {
    return AEMCP_STUDIO.linkCameraBetweenComps(args);
}, false);

AEMCP_STUDIO.registerOp("scene3d_hybrid_precomp", function (args) {
    var masterComp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    if (!args || !AEMCP_STUDIO.isArray(args.layers) || args.layers.length === 0) {
        throw new Error("scene3d_hybrid_precomp requires non-empty 'layers' array");
    }
    var masterCam = args.masterCamera ? AEMCP_STUDIO.findLayer(masterComp, args.masterCamera) : AEMCP_STUDIO.findFirstCamera(masterComp);

    var indices = [];
    var i, lyr;
    for (i = 0; i < args.layers.length; i++) {
        lyr = AEMCP_STUDIO.findLayer(masterComp, args.layers[i]);
        if (masterCam && lyr.id === masterCam.id) {
            throw new Error("Do not include masterCamera in hybrid_precomp 'layers'; it stays in the master comp and syncs automatically");
        }
        indices.push(lyr.index);
    }

    if (args.masterRenderer) {
        AEMCP_STUDIO.matchRendererName(masterComp, args.masterRenderer);
    }

    var childName = args.name ? String(args.name) : "PRE_3D_Hero";
    var moveAll = (args.moveAllAttributes !== false);
    var childComp = masterComp.layers.precompose(indices, childName, moveAll);

    /* Ensure Collapse Transformations is OFF so child comp keeps its own 3D renderer */
    var preLayer = null;
    for (i = 1; i <= masterComp.numLayers; i++) {
        if (masterComp.layer(i).source === childComp) {
            preLayer = masterComp.layer(i);
            break;
        }
    }
    if (preLayer) {
        try { preLayer.collapseTransformation = false; } catch (eCt) {}
    }

    var childRenderer = args.renderer ? String(args.renderer) : "c4d";
    AEMCP_STUDIO.matchRendererName(childComp, childRenderer);

    var linkedCamera = null;
    if (masterCam) {
        linkedCamera = AEMCP_STUDIO.linkCameraBetweenComps({
            comp: "@id:" + childComp.id,
            masterComp: "@id:" + masterComp.id,
            masterCamera: "@id:" + masterCam.id,
            precompLayerName: preLayer ? preLayer.name : undefined,
            forceWorldSpace: !!args.forceWorldSpace,
            syncLights: !!args.syncLights
        });
    }

    return {
        masterComp: { id: masterComp.id, name: masterComp.name, renderer: masterComp.renderer },
        precomp: { id: childComp.id, name: childComp.name, renderer: childComp.renderer, numLayers: childComp.numLayers },
        precompLayer: preLayer ? { id: preLayer.id, index: preLayer.index, name: preLayer.name, collapseTransformation: !!preLayer.collapseTransformation } : null,
        linkedCamera: linkedCamera
    };
}, false);

/* ---------------- Footage & Item Operations ---------------- */

AEMCP_STUDIO.registerOp("footage_import", function (args) {
    if (!args || !args.path) throw new Error("footage_import requires 'path'");
    var f = new File(args.path);
    if (!f.exists) throw new Error("File not found: " + args.path);
    var io = new ImportOptions(f);
    if (args.sequence !== undefined) io.sequence = !!args.sequence;
    if (args.forceAlphabetical !== undefined) io.forceAlphabetical = !!args.forceAlphabetical;
    if (args.importAs === "comp") io.importAs = ImportAsType.COMP;
    else if (args.importAs === "comp_cropped_layers") io.importAs = ImportAsType.COMP_CROPPED_LAYERS;
    else if (args.importAs === "project") io.importAs = ImportAsType.PROJECT;
    else io.importAs = ImportAsType.FOOTAGE;

    var item = app.project.importFile(io);
    if (args.folder) {
        item.parentFolder = AEMCP_STUDIO.findOrCreateFolder(String(args.folder));
    }
    return { id: item.id, name: item.name, type: AEMCP_STUDIO.itemTypeName(item) };
}, false);

AEMCP_STUDIO.registerOp("footage_import_folder", function (args) {
    if (!args || !args.folderPath) throw new Error("footage_import_folder requires 'folderPath'");
    var dir = new Folder(args.folderPath);
    if (!dir.exists) throw new Error("Folder not found: " + args.folderPath);
    var exts = /\.(png|jpe?g|tiff?|tga|exr|psd|ai|eps|mp4|mov|mxf|avi|mkv|wav|mp3|aiff?|aac)$/i;
    var files = dir.getFiles();
    var targetFolder = args.targetFolder ? AEMCP_STUDIO.findOrCreateFolder(String(args.targetFolder)) : null;
    var imported = [];
    var i, f, io, item;
    for (i = 0; i < files.length; i++) {
        f = files[i];
        if ((f instanceof File) && exts.test(f.name)) {
            try {
                io = new ImportOptions(f);
                io.importAs = ImportAsType.FOOTAGE;
                item = app.project.importFile(io);
                if (targetFolder) item.parentFolder = targetFolder;
                imported.push({ id: item.id, name: item.name });
                if (args.sequence) break;
            } catch (eImp) {}
        }
    }
    return { count: imported.length, items: imported };
}, false);

AEMCP_STUDIO.registerOp("footage_missing", function () {
    var out = [];
    var i, it;
    for (i = 1; i <= app.project.numItems; i++) {
        it = app.project.item(i);
        if ((it instanceof FootageItem) && it.footageMissing) {
            out.push({ id: it.id, name: it.name });
        }
    }
    return { count: out.length, missing: out };
}, true);

AEMCP_STUDIO.registerOp("footage_reload", function (args) {
    var it = AEMCP_STUDIO.findItemByRef(args.item);
    if (!(it instanceof FootageItem)) throw new Error("Item is not FootageItem");
    it.mainSource.reload();
    return { id: it.id, name: it.name, reloaded: true };
}, false);

AEMCP_STUDIO.registerOp("footage_replace", function (args) {
    if (!args || !args.path) throw new Error("footage_replace requires 'path'");
    var f = new File(args.path);
    if (!f.exists) throw new Error("Replacement file not found: " + args.path);
    if (args.layer !== undefined) {
        var comp = AEMCP_STUDIO.findComp(args.comp);
        var lyr = AEMCP_STUDIO.findLayer(comp, args.layer);
        var io = new ImportOptions(f);
        var newItem = app.project.importFile(io);
        lyr.replaceSource(newItem, args.fixExpressions !== false);
        return { layer: lyr.name, newSourceId: newItem.id, newSourceName: newItem.name };
    }
    var it = AEMCP_STUDIO.findItemByRef(args.item);
    if (!(it instanceof FootageItem)) throw new Error("Item is not FootageItem");
    if (args.sequence) it.replaceWithSequence(f, !!args.forceAlphabetical);
    else it.replace(f);
    return { id: it.id, name: it.name, replaced: true };
}, false);

AEMCP_STUDIO.registerOp("footage_interpret", function (args) {
    var it = AEMCP_STUDIO.findItemByRef(args.item);
    if (!(it instanceof FootageItem)) throw new Error("Item is not FootageItem");
    var ms = it.mainSource;
    if (args.conformFrameRate !== undefined && !ms.isStill) ms.conformFrameRate = Number(args.conformFrameRate);
    if (args.loop !== undefined && !ms.isStill) ms.loop = Number(args.loop);
    if (args.invertAlpha !== undefined) ms.invertAlpha = !!args.invertAlpha;
    if (args.nativeFrameRate !== undefined) {}
    if (args.alphaMode) {
        var am = String(args.alphaMode).toLowerCase();
        if (am === "ignore") ms.alphaMode = AlphaMode.IGNORE;
        else if (am === "straight") ms.alphaMode = AlphaMode.STRAIGHT;
        else if (am === "premultiplied") ms.alphaMode = AlphaMode.PREMULTIPLIED;
    }
    return { id: it.id, name: it.name, conformFrameRate: ms.conformFrameRate, loop: ms.loop };
}, false);

AEMCP_STUDIO.registerOp("footage_proxy", function (args) {
    var it = AEMCP_STUDIO.findItemByRef(args.item);
    if (!AEMCP_STUDIO.isAVItem(it)) throw new Error("Item is not a FootageItem or CompItem");
    if (args.remove) {
        it.setProxyToNone();
        return { id: it.id, name: it.name, hasProxy: false };
    }
    if (args.path) {
        var f = new File(args.path);
        if (!f.exists) throw new Error("Proxy file not found: " + args.path);
        if (args.sequence) it.setProxyWithSequence(f, !!args.forceAlphabetical);
        else it.setProxy(f);
    } else if (args.solidColor) {
        it.setProxyWithSolid(
            args.solidColor,
            args.solidName || (it.name + "_Proxy"),
            args.width || it.width || 1920,
            args.height || it.height || 1080,
            args.pixelAspect || 1
        );
    }
    return { id: it.id, name: it.name, hasProxy: !!it.useProxy };
}, false);

AEMCP_STUDIO.registerOp("item_activate", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.item : null);
    comp.openInViewer();
    return { id: comp.id, name: comp.name };
}, false);

AEMCP_STUDIO.registerOp("item_organize", function (args) {
    if (args && args.byType) {
        var i, it, targetName;
        var moved = 0;
        var toMove = [];
        for (i = 1; i <= app.project.numItems; i++) {
            it = app.project.item(i);
            if (it.parentFolder === app.project.rootFolder && !(it instanceof FolderItem)) {
                toMove.push(it);
            }
        }
        for (i = 0; i < toMove.length; i++) {
            it = toMove[i];
            if (it instanceof CompItem) targetName = "Comps";
            else if (it instanceof FootageItem && (it.mainSource instanceof SolidSource)) targetName = "Solids";
            else targetName = "Footage";
            it.parentFolder = AEMCP_STUDIO.findOrCreateFolder(targetName);
            moved++;
        }
        return { organizedByType: true, moved: moved };
    }
    var item = AEMCP_STUDIO.findItemByRef(args.item);
    var folder = AEMCP_STUDIO.findOrCreateFolder(String(args.folder));
    item.parentFolder = folder;
    return { id: item.id, name: item.name, folder: folder.name };
}, false);

AEMCP_STUDIO.registerOp("item_rename", function (args) {
    var item = AEMCP_STUDIO.findItemByRef(args.item);
    item.name = String(args.name);
    return { id: item.id, name: item.name };
}, false);

AEMCP_STUDIO.registerOp("item_set", function (args) {
    var item = AEMCP_STUDIO.findItemByRef(args.item);
    if (args.comment !== undefined) item.comment = String(args.comment);
    if (args.label !== undefined) item.label = Number(args.label);
    if (args.selected !== undefined) item.selected = !!args.selected;
    return { id: item.id, name: item.name, label: item.label };
}, false);

AEMCP_STUDIO.registerOp("item_remove", function (args) {
    var item = AEMCP_STUDIO.findItemByRef(args.item);
    var res = { id: item.id, name: item.name };
    item.remove();
    return { removed: res };
}, false);

/* ---------------- Marker & Guide Operations ---------------- */

AEMCP_STUDIO.markerPropOf = function (comp, layerRef) {
    if (layerRef !== undefined && layerRef !== null && layerRef !== "") {
        return AEMCP_STUDIO.findLayer(comp, layerRef).property("ADBE Marker");
    }
    if (!comp.markerProperty) throw new Error("Comp markerProperty requires AE 14.0+");
    return comp.markerProperty;
};

AEMCP_STUDIO.registerOp("marker_list", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var mp = AEMCP_STUDIO.markerPropOf(comp, args ? args.layer : null);
    var list = [];
    var k, mv;
    for (k = 1; k <= mp.numKeys; k++) {
        mv = mp.keyValue(k);
        list.push({
            index: k,
            time: mp.keyTime(k),
            duration: mv.duration,
            comment: mv.comment,
            chapter: mv.chapter,
            label: mv.label
        });
    }
    return { count: list.length, markers: list };
}, true);

AEMCP_STUDIO.registerOp("marker_add", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var mp = AEMCP_STUDIO.markerPropOf(comp, args ? args.layer : null);
    var t = (args.time !== undefined && args.time !== null) ? Number(args.time) : comp.time;
    var mv = new MarkerValue(args.comment ? String(args.comment) : "");
    if (args.duration !== undefined) mv.duration = Number(args.duration);
    if (args.chapter !== undefined) mv.chapter = String(args.chapter);
    if (args.url !== undefined) mv.url = String(args.url);
    if (args.label !== undefined) mv.label = Number(args.label);
    mp.setValueAtTime(t, mv);
    return { time: t, comment: mv.comment, numMarkers: mp.numKeys };
}, false);

AEMCP_STUDIO.registerOp("marker_remove", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var mp = AEMCP_STUDIO.markerPropOf(comp, args ? args.layer : null);
    if (args.index !== undefined && args.index !== null) {
        mp.removeKey(Number(args.index));
        return { removedIndex: Number(args.index), numMarkers: mp.numKeys };
    }
    if (args.time !== undefined && args.time !== null) {
        var k = mp.nearestKeyIndex(Number(args.time));
        mp.removeKey(k);
        return { removedIndex: k, numMarkers: mp.numKeys };
    }
    throw new Error("marker_remove requires 'index' or 'time'");
}, false);

AEMCP_STUDIO.findNearestMarker = function (mp, refTime, dir) {
    if (mp.numKeys === 0) return null;
    var best = null;
    var bestDist = 1e12;
    var k, kt, dist;
    for (k = 1; k <= mp.numKeys; k++) {
        kt = mp.keyTime(k);
        if (dir === "next" && kt <= refTime + 1e-6) continue;
        if (dir === "prev" && kt >= refTime - 1e-6) continue;
        dist = Math.abs(kt - refTime);
        if (dist < bestDist) {
            bestDist = dist;
            best = { index: k, time: kt, comment: mp.keyValue(k).comment };
        }
    }
    return best;
};

AEMCP_STUDIO.registerOp("marker_nearest", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var mp = AEMCP_STUDIO.markerPropOf(comp, args ? args.layer : null);
    var t = (args.time !== undefined && args.time !== null) ? Number(args.time) : comp.time;
    return { marker: AEMCP_STUDIO.findNearestMarker(mp, t, args.dir || "nearest") };
}, true);

AEMCP_STUDIO.registerOp("marker_snap", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var mp = AEMCP_STUDIO.markerPropOf(comp, args ? args.layer : null);
    var found = AEMCP_STUDIO.findNearestMarker(mp, comp.time, args.dir || "nearest");
    if (!found) throw new Error("No matching marker found");
    if (args.set !== false) comp.time = found.time;
    return { snapped: found, compTime: comp.time };
}, false);

AEMCP_STUDIO.guideTarget = function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var tgt = (args && args.layer !== undefined && args.layer !== null) ? AEMCP_STUDIO.findLayer(comp, args.layer) : comp;
    if (typeof tgt.guides === "undefined") {
        throw new Error("Guides API requires After Effects 26.5+");
    }
    return tgt;
};

AEMCP_STUDIO.registerOp("guide_list", function (args) {
    var tgt = AEMCP_STUDIO.guideTarget(args);
    var gs = tgt.guides;
    var out = [];
    var i, g;
    for (i = 0; i < gs.length; i++) {
        g = gs[i];
        out.push({
            index: i,
            orientationType: String(g.orientationType),
            positionType: String(g.positionType),
            position: g.position
        });
    }
    return { count: out.length, guides: out };
}, true);

AEMCP_STUDIO.registerOp("guide_add", function (args) {
    var tgt = AEMCP_STUDIO.guideTarget(args);
    var ori = (String(args.orientation || "horizontal").toLowerCase() === "vertical") ? 1 : 0;
    var posType = (String(args.positionType || "pixel").toLowerCase() === "percentage") ? 1 : 0;
    tgt.addGuide(ori, Number(args.position), posType);
    return { count: tgt.guides.length };
}, false);

AEMCP_STUDIO.registerOp("guide_set", function (args) {
    var tgt = AEMCP_STUDIO.guideTarget(args);
    tgt.setGuidePositionAt(Number(args.position), Number(args.index));
    return { index: Number(args.index), position: Number(args.position) };
}, false);

AEMCP_STUDIO.registerOp("guide_remove", function (args) {
    var tgt = AEMCP_STUDIO.guideTarget(args);
    tgt.removeGuide(Number(args.index));
    return { removedIndex: Number(args.index), count: tgt.guides.length };
}, false);

/* ---------------- Render Queue & MOGRT ---------------- */

AEMCP_STUDIO.registerOp("rq_list", function () {
    var rq = app.project.renderQueue;
    var items = [];
    var i, it, om, outPath;
    for (i = 1; i <= rq.numItems; i++) {
        it = rq.item(i);
        om = it.numOutputModules > 0 ? it.outputModule(1) : null;
        outPath = (om && om.file) ? om.file.fsName : null;
        items.push({
            index: i,
            compName: it.comp ? it.comp.name : null,
            render: !!it.render,
            status: String(it.status),
            outputPath: outPath
        });
    }
    return { rendering: !!rq.rendering, count: items.length, items: items };
}, true);

AEMCP_STUDIO.registerOp("rq_add", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var item = app.project.renderQueue.items.add(comp);
    if (args.template && item.numOutputModules > 0) {
        item.outputModule(1).applyTemplate(String(args.template));
    }
    if (args.outputPath && item.numOutputModules > 0) {
        var f = AEMCP_STUDIO.ensureParentFolder(args.outputPath);
        item.outputModule(1).file = f;
    }
    return { index: item.index, comp: comp.name };
}, false);

AEMCP_STUDIO.registerOp("rq_item_set", function (args) {
    var rq = app.project.renderQueue;
    var item = rq.item(Number(args.index));
    if (args.render !== undefined) item.render = !!args.render;
    if (args.timeSpanStart !== undefined) item.timeSpanStart = Number(args.timeSpanStart);
    if (args.timeSpanDuration !== undefined) item.timeSpanDuration = Number(args.timeSpanDuration);
    if (args.template && item.numOutputModules > 0) item.outputModule(1).applyTemplate(String(args.template));
    if (args.outputPath && item.numOutputModules > 0) item.outputModule(1).file = AEMCP_STUDIO.ensureParentFolder(args.outputPath);
    return { index: item.index, render: !!item.render };
}, false);

AEMCP_STUDIO.registerOp("rq_remove", function (args) {
    var rq = app.project.renderQueue;
    if (args && args.all) {
        var c = rq.numItems;
        while (rq.numItems > 0) rq.item(rq.numItems).remove();
        return { removedAll: c };
    }
    rq.item(Number(args.index)).remove();
    return { removedIndex: Number(args.index) };
}, false);

AEMCP_STUDIO.registerOp("rq_control", function (args) {
    var rq = app.project.renderQueue;
    var act = String(args.actionName || "").toLowerCase();
    if (act === "pause") rq.pauseRendering(true);
    else if (act === "resume") rq.pauseRendering(false);
    else if (act === "stop") rq.stopRendering();
    else throw new Error("rq_control supports pause, resume, or stop");
    return { rendering: !!rq.rendering };
}, false);

AEMCP_STUDIO.registerOp("rq_templates", function () {
    var rq = app.project.renderQueue;
    if (rq.numItems === 0) {
        return { note: "Render queue is empty; add one item first to enumerate templates.", renderSettings: [], outputModules: [] };
    }
    var it = rq.item(1);
    return {
        renderSettings: AEMCP_STUDIO.safeValue(it.templates),
        outputModules: it.numOutputModules > 0 ? AEMCP_STUDIO.safeValue(it.outputModule(1).templates) : []
    };
}, true);

AEMCP_STUDIO.registerOp("mogrt_param", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var lyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    var prop = AEMCP_STUDIO.resolveProperty(lyr, args.property);
    if (args.mode === "check") {
        return { canAdd: prop.canAddToMotionGraphicsTemplate(comp) };
    }
    if (args.mode === "addAs" && typeof prop.addToMotionGraphicsTemplateAs === "function") {
        return { added: prop.addToMotionGraphicsTemplateAs(comp, String(args.name)) };
    }
    return { added: prop.addToMotionGraphicsTemplate(comp) };
}, false);

AEMCP_STUDIO.registerOp("mogrt_export", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    if (!app.project.file) throw new Error("Save the project before exporting MOGRT");
    var ok = comp.exportAsMotionGraphicsTemplate(!!args.overwrite, args.outputPath ? String(args.outputPath) : undefined);
    return { exported: !!ok, comp: comp.name };
}, false);

/* ---------------- App & Batch Operations ---------------- */

AEMCP_STUDIO.registerOp("app_cache", function (args) {
    var mode = String(args.mode || "purge").toLowerCase();
    if (mode === "purge") {
        app.purge(PurgeTarget.ALL_CACHES);
        return { purged: "ALL_CACHES" };
    }
    if (mode === "memory") {
        app.setMemoryUsageLimits(Number(args.imageCachePercent), Number(args.memoryPercent));
        return { updatedMemoryLimits: true };
    }
    throw new Error("Unsupported app_cache mode: " + mode);
}, false);

AEMCP_STUDIO.registerOp("app_viewer", function (args) {
    var v = app.activeViewer;
    if (!v) return { activeViewer: null };
    if (args.mode === "info") {
        return {
            type: String(v.type),
            maximized: !!v.maximized,
            activeViewIndex: v.activeViewIndex,
            viewsCount: v.views ? v.views.length : 0
        };
    }
    if (args.maximized !== undefined) v.maximized = !!args.maximized;
    if (args.activeViewIndex !== undefined && v.views && v.views[Number(args.activeViewIndex)]) {
        v.views[Number(args.activeViewIndex)].setActive();
    }
    var av = v.activeViewIndex !== undefined && v.views ? v.views[v.activeViewIndex] : null;
    if (av && av.options) {
        if (args.zoom !== undefined) av.options.zoom = Number(args.zoom);
        if (args.checkerboards !== undefined) av.options.checkerboards = !!args.checkerboards;
        if (args.exposure !== undefined) av.options.exposure = Number(args.exposure);
        if (args.fastPreview !== undefined) av.options.fastPreview = args.fastPreview;
    }
    return { updated: true };
}, false);

AEMCP_STUDIO.registerOp("app_command", function (args) {
    if (args.mode === "find") {
        return { command: String(args.command), id: app.findMenuCommandId(String(args.command)) };
    }
    var cid = (typeof args.command === "number") ? args.command : app.findMenuCommandId(String(args.command));
    if (!cid) throw new Error("Menu command not found: " + args.command);
    app.executeCommand(cid);
    return { executedCommandId: cid };
}, false);

AEMCP_STUDIO.registerOp("app_settings", function (args) {
    var sec = String(args.section);
    var key = String(args.key);
    if (args.mode === "get") {
        var has = app.settings.haveSetting(sec, key);
        return { exists: has, value: has ? app.settings.getSetting(sec, key) : null };
    }
    if (args.mode === "set") {
        app.settings.saveSetting(sec, key, String(args.value));
        if (args.saveToDisk) app.preferences.saveToDisk();
        return { saved: true };
    }
    throw new Error("Unsupported app_settings mode: " + args.mode);
}, false);

AEMCP_STUDIO.registerOp("app_restart", function (args) {
    if (!args || args.confirm !== true) {
        throw new Error("app_restart requires confirm: true");
    }
    if (typeof app.restart !== "function") {
        throw new Error("app.restart requires AE 25.4+");
    }
    app.scheduleTask("app.restart();", 1200, false);
    return { restartingInMs: 1200 };
}, false);

AEMCP_STUDIO.registerOp("batch_run", function (args) {
    if (!args || !AEMCP_STUDIO.isArray(args.steps) || args.steps.length === 0) {
        throw new Error("batch_run requires non-empty 'steps' array");
    }
    var onError = String(args.onError || "stop").toLowerCase();
    var results = [];
    var succeeded = 0;
    var failed = 0;
    var i, st, fn, out;
    for (i = 0; i < args.steps.length; i++) {
        st = args.steps[i];
        try {
            if (!st || !st.op) throw new Error("Step missing 'op'");
            if (st.op === "batch_run") throw new Error("Nested batch_run is not allowed");
            fn = AEMCP_STUDIO.ops[st.op];
            if (typeof fn !== "function") throw new Error("Unknown op in batch: " + st.op);
            out = fn(st.args || {});
            succeeded++;
            results.push({ index: i, op: st.op, ok: true, data: out });
        } catch (eStep) {
            failed++;
            results.push({ index: i, op: st ? st.op : null, ok: false, error: String(eStep.message || eStep) });
            if (onError !== "continue") break;
        }
    }
    return {
        total: args.steps.length,
        executed: results.length,
        succeeded: succeeded,
        failed: failed,
        results: results
    };
}, false);
