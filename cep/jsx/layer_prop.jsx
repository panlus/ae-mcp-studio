/* AE MCP Studio - layer_prop.jsx (Strict ES3: Layers, Track Matte, Properties, Cubic-Bezier Keyframes, Expressions) */

AEMCP_STUDIO.BEZIER_PRESETS = {
    "linear": [0, 0, 1, 1],
    "ease": [0.25, 0.1, 0.25, 1],
    "easeIn": [0.42, 0, 1, 1],
    "easeOut": [0, 0, 0.58, 1],
    "easeInOut": [0.33, 0, 0.67, 1],
    "expoOut": [0.16, 1, 0.3, 1],
    "quintOut": [0.22, 1, 0.36, 1],
    "cubicInOut": [0.65, 0, 0.35, 1],
    "snappy": [0.2, 0.8, 0.2, 1]
};

AEMCP_STUDIO.clamp = function (v, mn, mx) {
    if (v < mn) return mn;
    if (v > mx) return mx;
    return v;
};

AEMCP_STUDIO.interpName = function (itp) {
    if (itp === KeyframeInterpolationType.LINEAR) return "linear";
    if (itp === KeyframeInterpolationType.BEZIER) return "bezier";
    if (itp === KeyframeInterpolationType.HOLD) return "hold";
    return String(itp);
};

AEMCP_STUDIO.parseInterp = function (name) {
    var s = String(name || "bezier").toLowerCase();
    if (s === "linear") return KeyframeInterpolationType.LINEAR;
    if (s === "hold") return KeyframeInterpolationType.HOLD;
    return KeyframeInterpolationType.BEZIER;
};

AEMCP_STUDIO.easeDimsForProp = function (prop) {
    var pvt = prop.propertyValueType;
    if (pvt === PropertyValueType.TwoD) return 2;
    if (pvt === PropertyValueType.ThreeD) return 3;
    return 1;
};

AEMCP_STUDIO.isSpatialProp = function (prop) {
    var pvt = prop.propertyValueType;
    return (pvt === PropertyValueType.TwoD_SPATIAL || pvt === PropertyValueType.ThreeD_SPATIAL);
};

AEMCP_STUDIO.resolveBezierSpec = function (bezierSpec) {
    var curve = bezierSpec;
    if (typeof curve === "string") {
        curve = AEMCP_STUDIO.BEZIER_PRESETS[curve];
        if (!curve) throw new Error("Unknown bezier preset: " + bezierSpec);
    }
    if (!AEMCP_STUDIO.isArray(curve) || curve.length !== 4) {
        throw new Error("Bezier must be a preset name or [x1, y1, x2, y2]");
    }
    var i;
    for (i = 0; i < 4; i++) {
        if (typeof curve[i] !== "number" || !isFinite(curve[i])) throw new Error("Bezier coordinates must be finite numbers");
    }
    return curve;
};

AEMCP_STUDIO.bezierToEaseArrays = function (prop, v0, v1, dt, bezierSpec) {
    if (!(dt > 0) || !isFinite(dt)) throw new Error("Bezier requires a finite positive duration");
    var curve = AEMCP_STUDIO.resolveBezierSpec(bezierSpec);
    var x1 = AEMCP_STUDIO.clamp(Number(curve[0]), 0, 1);
    var y1 = Number(curve[1]);
    var x2 = AEMCP_STUDIO.clamp(Number(curve[2]), 0, 1);
    var y2 = Number(curve[3]);

    var outInf = AEMCP_STUDIO.clamp(x1 * 100, 0.1, 100);
    var inInf = AEMCP_STUDIO.clamp((1 - x2) * 100, 0.1, 100);
    // Coincident endpoint handles use the next control point's tangent.
    // Vertical handles are approximated at AE's minimum 0.1% influence.
    var slopeOut = y1 / Math.max(x1, 0.001);
    var slopeIn = (1 - y2) / Math.max(1 - x2, 0.001);
    if (x1 === 0 && y1 === 0) slopeOut = (x2 === 0 && y2 === 0) ? 1 : y2 / Math.max(x2, 0.001);
    if (x2 === 1 && y2 === 1) slopeIn = (x1 === 1 && y1 === 1) ? 1 : (1 - y1) / Math.max(1 - x1, 0.001);

    var dims = AEMCP_STUDIO.easeDimsForProp(prop);
    var isSpatial = AEMCP_STUDIO.isSpatialProp(prop);
    var outArr = [];
    var inArr = [];
    var i;

    if (dims === 1 && !AEMCP_STUDIO.isArray(v0)) {
        var avg = (Number(v1) - Number(v0)) / dt;
        outArr.push(new KeyframeEase(avg * slopeOut, outInf));
        inArr.push(new KeyframeEase(avg * slopeIn, inInf));
        return { outArr: outArr, inArr: inArr };
    }

    if (isSpatial || dims === 1) {
        var a0 = AEMCP_STUDIO.isArray(v0) ? v0 : [Number(v0) || 0];
        var a1 = AEMCP_STUDIO.isArray(v1) ? v1 : [Number(v1) || 0];
        var len = Math.max(a0.length, a1.length);
        var sumSq = 0;
        var diff;
        for (i = 0; i < len; i++) {
            diff = (Number(a1[i]) || 0) - (Number(a0[i]) || 0);
            sumSq += diff * diff;
        }
        var avgSp = Math.sqrt(sumSq) / dt;
        if (prop.propertyValueType === PropertyValueType.COLOR) avgSp *= 255;
        outArr.push(new KeyframeEase(avgSp * slopeOut, outInf));
        inArr.push(new KeyframeEase(avgSp * slopeIn, inInf));
        return { outArr: outArr, inArr: inArr };
    }

    var arr0 = AEMCP_STUDIO.isArray(v0) ? v0 : [Number(v0) || 0];
    var arr1 = AEMCP_STUDIO.isArray(v1) ? v1 : [Number(v1) || 0];
    for (i = 0; i < dims; i++) {
        var chAvg = ((Number(arr1[i]) || 0) - (Number(arr0[i]) || 0)) / dt;
        outArr.push(new KeyframeEase(chAvg * slopeOut, outInf));
        inArr.push(new KeyframeEase(chAvg * slopeIn, inInf));
    }
    return { outArr: outArr, inArr: inArr };
};

AEMCP_STUDIO.normalizeEaseList = function (prop, rawEase) {
    var dims = AEMCP_STUDIO.easeDimsForProp(prop);
    var out = [];
    var i, item, spd, inf;
    if (AEMCP_STUDIO.isArray(rawEase) && rawEase.length > 0 && typeof rawEase[0] === "number") {
        spd = Number(rawEase[0]) || 0;
        inf = AEMCP_STUDIO.clamp(Number(rawEase[1] !== undefined ? rawEase[1] : 33.33), 0.1, 100);
        for (i = 0; i < dims; i++) out.push(new KeyframeEase(spd, inf));
        return out;
    }
    if (AEMCP_STUDIO.isArray(rawEase) && rawEase.length > 0 && typeof rawEase[0] === "object") {
        for (i = 0; i < dims; i++) {
            item = rawEase[i < rawEase.length ? i : rawEase.length - 1];
            spd = Number(item.speed || 0);
            inf = AEMCP_STUDIO.clamp(Number(item.influence !== undefined ? item.influence : 33.33), 0.1, 100);
            out.push(new KeyframeEase(spd, inf));
        }
        return out;
    }
    spd = Number(rawEase) || 0;
    for (i = 0; i < dims; i++) out.push(new KeyframeEase(spd, 33.33));
    return out;
};

AEMCP_STUDIO.parseBlendMode = function (name) {
    if (typeof name === "number") return name;
    var s = String(name).toUpperCase().replace(/[\s-]+/g, "_");
    if (BlendingMode[s] !== undefined) return BlendingMode[s];
    throw new Error("Unknown BlendingMode: " + name);
};

AEMCP_STUDIO.parseTrackMatte = function (name) {
    var s = String(name || "none").toLowerCase();
    if (s === "none" || s === "no_track_matte") return TrackMatteType.NO_TRACK_MATTE;
    if (s === "alpha") return TrackMatteType.ALPHA;
    if (s === "alpha_inverted") return TrackMatteType.ALPHA_INVERTED;
    if (s === "luma") return TrackMatteType.LUMA;
    if (s === "luma_inverted") return TrackMatteType.LUMA_INVERTED;
    throw new Error("Unknown trackMatte mode: " + name);
};

AEMCP_STUDIO.findItemByRef = function (ref) {
    var i, it;
    var id = AEMCP_STUDIO.parseRefId(ref);
    if (id !== null) {
        if (typeof app.project.itemByID === "function") {
            it = app.project.itemByID(id);
            if (it) return it;
        }
        for (i = 1; i <= app.project.numItems; i++) {
            it = app.project.item(i);
            if (it.id === id) return it;
        }
        throw new Error("Project item not found with id: " + id);
    }
    var nameStr = String(ref);
    for (i = 1; i <= app.project.numItems; i++) {
        it = app.project.item(i);
        if (it.name === nameStr) return it;
    }
    throw new Error("Project item not found: " + nameStr);
};

AEMCP_STUDIO.shiftScalarOrKeyedProp = function (prop, delta) {
    var k;
    if (!prop) return;
    if (prop.numKeys > 0) {
        for (k = 1; k <= prop.numKeys; k++) {
            prop.setValueAtKey(k, Number(prop.keyValue(k)) + delta);
        }
    } else {
        prop.setValue(Number(prop.value) + delta);
    }
};

AEMCP_STUDIO.centerLayerAnchor = function (lyr, atTime) {
    var t = (atTime !== undefined && atTime !== null) ? Number(atTime) : lyr.containingComp.time;
    if (typeof lyr.sourceRectAtTime !== "function") {
        throw new Error("Layer '" + lyr.name + "' does not support sourceRectAtTime");
    }
    var rect = lyr.sourceRectAtTime(t, false);
    var tr = lyr.property("ADBE Transform Group");
    var anchorProp = tr.property("ADBE Anchor Point");
    var posProp = tr.property("ADBE Position");
    var scaleProp = tr.property("ADBE Scale");

    if (anchorProp.numKeys > 0) {
        throw new Error("Cannot center anchor while Anchor Point has keyframes");
    }

    var curA = anchorProp.value;
    var curS = scaleProp.value;

    var targetAx = rect.left + rect.width * 0.5;
    var targetAy = rect.top + rect.height * 0.5;
    var dx = targetAx - curA[0];
    var dy = targetAy - curA[1];

    var sx = (curS[0] || 100) / 100;
    var sy = (curS[1] || 100) / 100;
    var sdx = dx * sx;
    var sdy = dy * sy;

    var rotDeg = 0;
    try {
        var rotProp = tr.property("ADBE Rotate Z");
        if (rotProp) rotDeg = Number(rotProp.value) || 0;
    } catch (eRot) {}
    var rad = rotDeg * Math.PI / 180;
    var cosR = Math.cos(rad);
    var sinR = Math.sin(rad);
    var rdx = sdx * cosR - sdy * sinR;
    var rdy = sdx * sinR + sdy * cosR;

    if (curA.length >= 3) {
        anchorProp.setValue([targetAx, targetAy, curA[2]]);
    } else {
        anchorProp.setValue([targetAx, targetAy]);
    }

    var k, kv;
    if (posProp.dimensionsSeparated) {
        AEMCP_STUDIO.shiftScalarOrKeyedProp(tr.property("ADBE Position_0"), rdx);
        AEMCP_STUDIO.shiftScalarOrKeyedProp(tr.property("ADBE Position_1"), rdy);
    } else if (posProp.numKeys > 0) {
        for (k = 1; k <= posProp.numKeys; k++) {
            kv = posProp.keyValue(k);
            if (kv.length >= 3) {
                posProp.setValueAtKey(k, [kv[0] + rdx, kv[1] + rdy, kv[2]]);
            } else {
                posProp.setValueAtKey(k, [kv[0] + rdx, kv[1] + rdy]);
            }
        }
    } else {
        var curP = posProp.value;
        if (curP.length >= 3) {
            posProp.setValue([curP[0] + rdx, curP[1] + rdy, curP[2]]);
        } else {
            posProp.setValue([curP[0] + rdx, curP[1] + rdy]);
        }
    }

    return {
        layerId: lyr.id,
        name: lyr.name,
        anchor: AEMCP_STUDIO.safeValue(anchorProp.value),
        position: AEMCP_STUDIO.safeValue(posProp.value),
        shiftedPositionKeys: posProp.numKeys,
        sourceRect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
    };
};

/* ---------------- Layer Operations ---------------- */

AEMCP_STUDIO.registerOp("layer_create", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var kind = String((args && args.type) ? args.type : "solid").toLowerCase();
    var name = args.name ? String(args.name) : undefined;
    // Layer indexes and default names change as soon as the new layer is inserted.
    var parent = (args.parent !== undefined && args.parent !== null) ? AEMCP_STUDIO.findLayer(comp, args.parent) : null;
    var always3D = kind === "camera" || kind === "light" || kind === "mesh";
    if (always3D && args.threeDLayer === false) throw new Error(kind + " is always 3D");
    var use3D = args.threeDLayer;
    if (!always3D && args.position && args.position.length === 3 && args.position[2] !== 0) {
        if (use3D === false) throw new Error("A nonzero Z position requires threeDLayer: true");
        use3D = true;
    }
    var dur = args.duration ? Number(args.duration) : comp.duration;
    var cp = args.centerPoint || [comp.width * 0.5, comp.height * 0.5];
    var srcItem, add;
    if (kind === "solid") {
        var col = args.color || [0.1, 0.1, 0.1];
        var w = args.width ? Number(args.width) : comp.width;
        var h = args.height ? Number(args.height) : comp.height;
        add = function () { return comp.layers.addSolid(col, name || "Solid", w, h, comp.pixelAspect, dur); };
    } else if (kind === "null") {
        add = function () { return comp.layers.addNull(dur); };
    } else if (kind === "adjustment") {
        add = function () { return comp.layers.addSolid([1, 1, 1], name || "Adjustment Layer", comp.width, comp.height, comp.pixelAspect, dur); };
    } else if (kind === "text") {
        add = function () { return comp.layers.addText(args.text !== undefined ? String(args.text) : "Text"); };
    } else if (kind === "shape") {
        add = function () { return comp.layers.addShape(); };
    } else if (kind === "av") {
        if (!args.item) throw new Error("layer_create type='av' requires 'item' reference");
        srcItem = AEMCP_STUDIO.findItemByRef(args.item);
        if (!AEMCP_STUDIO.isAVItem(srcItem)) {
            throw new Error("Item '" + srcItem.name + "' is not a FootageItem or CompItem");
        }
        add = function () { return comp.layers.add(srcItem); };
    } else if (kind === "camera") {
        add = function () { return comp.layers.addCamera(name || "Camera 1", cp); };
    } else if (kind === "light") {
        add = function () { return comp.layers.addLight(name || "Light 1", cp); };
    } else if (kind === "mesh") {
        if (typeof comp.layers.addParametricMesh !== "function") {
            throw new Error("Parametric 3D Mesh requires AE 26.3+ (addParametricMesh not available)");
        }
        add = function () { return comp.layers.addParametricMesh(args.meshType ? String(args.meshType) : "cube"); };
    } else {
        throw new Error("Unsupported layer type: " + kind);
    }

    // Null and adjustment layers may reuse a Solid. Only discard a new, unused source.
    var createsSolid = kind === "solid" || kind === "null" || kind === "adjustment";
    var previous = {}, source, i, id, total;
    if (createsSolid) {
        total = app.project.numItems;
        for (i = 1; i <= total; i++) {
            id = app.project.item(i).id;
            if (typeof id !== "number") {
                total = undefined;
                break;
            }
            previous[id] = true;
        }
    }

    return AEMCP_STUDIO.withNewItem(add, function (lyr) {
        if (createsSolid) source = lyr.source;
        if (name && (kind === "null" || kind === "text" || kind === "shape" || kind === "av" || kind === "mesh")) lyr.name = name;
        if (kind === "adjustment") lyr.adjustmentLayer = true;
        if (kind === "text" && (args.fontSize || args.font || args.fillColor || args.justification)) {
            var tdProp = lyr.property("ADBE Text Properties").property("ADBE Text Document");
            var td = tdProp.value;
            if (args.fontSize) td.fontSize = Number(args.fontSize);
            if (args.font) td.font = String(args.font);
            if (args.fillColor) td.fillColor = args.fillColor;
            if (args.justification === "center") td.justification = ParagraphJustification.CENTER_JUSTIFY;
            else if (args.justification === "right") td.justification = ParagraphJustification.RIGHT_JUSTIFY;
            else if (args.justification === "left") td.justification = ParagraphJustification.LEFT_JUSTIFY;
            tdProp.setValue(td);
        } else if (kind === "shape" && (args.shapeKind === "rect" || args.shapeKind === "ellipse")) {
            var grp = lyr.property("ADBE Root Vectors Group").addProperty("ADBE Vector Group");
            grp.name = args.shapeKind === "rect" ? "Rectangle" : "Ellipse";
            var vecs = grp.property("ADBE Vectors Group");
            var prim = vecs.addProperty(args.shapeKind === "rect" ? "ADBE Vector Shape - Rect" : "ADBE Vector Shape - Ellipse");
            if (args.size) prim.property(args.shapeKind === "rect" ? "ADBE Vector Rect Size" : "ADBE Vector Ellipse Size").setValue(args.size);
            if (args.fillColor) {
                var f = vecs.addProperty("ADBE Vector Graphic - Fill");
                f.property("ADBE Vector Fill Color").setValue(args.fillColor);
            }
            if (args.strokeColor) {
                var st = vecs.addProperty("ADBE Vector Graphic - Stroke");
                st.property("ADBE Vector Stroke Color").setValue(args.strokeColor);
                if (args.strokeWidth !== undefined) st.property("ADBE Vector Stroke Width").setValue(Number(args.strokeWidth));
            }
        } else if (kind === "camera" && args.zoom !== undefined) {
            lyr.property("ADBE Camera Options Group").property("ADBE Camera Zoom").setValue(Number(args.zoom));
        } else if (kind === "light") {
            if (args.lightType) {
                var lt = String(args.lightType).toLowerCase();
                if (lt === "spot") lyr.lightType = LightType.SPOT;
                else if (lt === "parallel") lyr.lightType = LightType.PARALLEL;
                else if (lt === "ambient") lyr.lightType = LightType.AMBIENT;
                else if (lt === "environment") lyr.lightType = LightType.ENVIRONMENT;
                else lyr.lightType = LightType.POINT;
            }
            if (args.intensity !== undefined) lyr.property("ADBE Light Options Group").property("ADBE Light Intensity").setValue(Number(args.intensity));
        }
        if (!always3D && use3D !== undefined) lyr.threeDLayer = !!use3D;
        if (args.position) lyr.property("ADBE Transform Group").property("ADBE Position").setValue(args.position);
        if (parent) lyr.parent = parent;
        if (args.label !== undefined) lyr.label = Number(args.label);
        if (args.inPoint !== undefined) lyr.inPoint = Number(args.inPoint);
        if (args.outPoint !== undefined) lyr.outPoint = Number(args.outPoint);
        return {
            comp: { id: comp.id, name: comp.name },
            id: lyr.id,
            index: lyr.index,
            name: lyr.name,
            type: AEMCP_STUDIO.layerTypeName(lyr)
        };
    }, function () {
        if (typeof comp.numLayers === "number") return comp.numLayers + "/" + app.project.numItems;
    }, function () {
        if (!source || (typeof isValid === "function" && !isValid(source))) return;
        if (typeof total !== "number" || typeof source.id !== "number") throw new Error("Unable to confirm source identity");
        if (!previous[source.id] && source.mainSource instanceof SolidSource && source.usedIn.length === 0) {
            var folder = source.parentFolder;
            source.remove();
            // A project's first solid can also create a Solids folder.
            if (folder && (typeof isValid !== "function" || isValid(folder)) &&
                    typeof folder.id === "number" && !previous[folder.id] &&
                    folder.id !== app.project.rootFolder.id && folder.numItems === 0) folder.remove();
        }
    });
}, false);

AEMCP_STUDIO.registerOp("layer_info", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var lyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    var tr = lyr.property("ADBE Transform Group");
    var fxGroup = lyr.property("ADBE Effect Parade");
    var effects = [];
    var i;
    if (fxGroup) {
        for (i = 1; i <= fxGroup.numProperties; i++) {
            effects.push({
                index: i,
                name: fxGroup.property(i).name,
                matchName: fxGroup.property(i).matchName,
                enabled: !!fxGroup.property(i).enabled
            });
        }
    }
    var out = {
        comp: { id: comp.id, name: comp.name },
        id: lyr.id,
        index: lyr.index,
        name: lyr.name,
        comment: lyr.comment,
        type: AEMCP_STUDIO.layerTypeName(lyr),
        enabled: !!lyr.enabled,
        locked: !!lyr.locked,
        shy: !!lyr.shy,
        solo: !!lyr.solo,
        threeDLayer: !!lyr.threeDLayer,
        guideLayer: !!lyr.guideLayer,
        adjustmentLayer: !!lyr.adjustmentLayer,
        motionBlur: !!lyr.motionBlur,
        inPoint: lyr.inPoint,
        outPoint: lyr.outPoint,
        startTime: lyr.startTime,
        stretch: lyr.stretch,
        label: lyr.label,
        parentId: lyr.parent ? lyr.parent.id : null,
        transform: {
            anchorPoint: tr.property("ADBE Anchor Point") ? AEMCP_STUDIO.safeValue(tr.property("ADBE Anchor Point").value) : null,
            position: tr.property("ADBE Position") ? AEMCP_STUDIO.safeValue(tr.property("ADBE Position").value) : null,
            scale: tr.property("ADBE Scale") ? AEMCP_STUDIO.safeValue(tr.property("ADBE Scale").value) : null,
            rotation: tr.property("ADBE Rotate Z") ? AEMCP_STUDIO.safeValue(tr.property("ADBE Rotate Z").value) : null,
            opacity: tr.property("ADBE Opacity") ? AEMCP_STUDIO.safeValue(tr.property("ADBE Opacity").value) : null
        },
        effects: effects
    };
    try {
        if (typeof lyr.trackMatteType !== "undefined") {
            out.hasTrackMatte = (lyr.trackMatteType !== TrackMatteType.NO_TRACK_MATTE);
            out.trackMatteType = String(lyr.trackMatteType);
        }
        if (typeof lyr.trackMatteLayer !== "undefined" && lyr.trackMatteLayer) {
            out.trackMatteLayerId = lyr.trackMatteLayer.id;
            out.trackMatteLayerName = lyr.trackMatteLayer.name;
        }
    } catch (eTm) {}
    return out;
}, true);

AEMCP_STUDIO.registerOp("layer_set", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var lyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    var tr = lyr.property("ADBE Transform Group");

    if (args.name !== undefined) lyr.name = String(args.name);
    if (args.comment !== undefined) lyr.comment = String(args.comment);
    if (args.enabled !== undefined) lyr.enabled = !!args.enabled;
    if (args.locked !== undefined) lyr.locked = !!args.locked;
    if (args.shy !== undefined) lyr.shy = !!args.shy;
    if (args.solo !== undefined) lyr.solo = !!args.solo;
    if (args.threeDLayer !== undefined) lyr.threeDLayer = !!args.threeDLayer;
    if (args.guideLayer !== undefined) lyr.guideLayer = !!args.guideLayer;
    if (args.adjustmentLayer !== undefined) lyr.adjustmentLayer = !!args.adjustmentLayer;
    if (args.collapseTransformation !== undefined) lyr.collapseTransformation = !!args.collapseTransformation;
    if (args.preserveTransparency !== undefined) lyr.preserveTransparency = !!args.preserveTransparency;
    if (args.effectsActive !== undefined) lyr.effectsActive = !!args.effectsActive;
    if (args.environmentLayer !== undefined) lyr.environmentLayer = !!args.environmentLayer;
    if (args.motionBlur !== undefined) lyr.motionBlur = !!args.motionBlur;
    if (args.label !== undefined) lyr.label = Number(args.label);
    if (args.startTime !== undefined) lyr.startTime = Number(args.startTime);
    if (args.inPoint !== undefined) lyr.inPoint = Number(args.inPoint);
    if (args.outPoint !== undefined) lyr.outPoint = Number(args.outPoint);
    if (args.stretch !== undefined) lyr.stretch = Number(args.stretch);
    if (args.blendMode !== undefined) lyr.blendingMode = AEMCP_STUDIO.parseBlendMode(args.blendMode);

    if (args.parent !== undefined) {
        if (args.parent === null || args.parent === "") {
            lyr.parent = null;
        } else {
            lyr.parent = AEMCP_STUDIO.findLayer(comp, args.parent);
        }
    }

    if (args.anchor !== undefined) tr.property("ADBE Anchor Point").setValue(args.anchor);
    if (args.position !== undefined) tr.property("ADBE Position").setValue(args.position);
    if (args.scale !== undefined) tr.property("ADBE Scale").setValue(args.scale);
    if (args.opacity !== undefined) tr.property("ADBE Opacity").setValue(Number(args.opacity));
    if (args.rotation !== undefined) tr.property("ADBE Rotate Z").setValue(Number(args.rotation));
    if (args.xRotation !== undefined) tr.property("ADBE Rotate X").setValue(Number(args.xRotation));
    if (args.yRotation !== undefined) tr.property("ADBE Rotate Y").setValue(Number(args.yRotation));
    if (args.zRotation !== undefined) tr.property("ADBE Rotate Z").setValue(Number(args.zRotation));
    if (args.orientation !== undefined) tr.property("ADBE Orientation").setValue(args.orientation);

    return { id: lyr.id, index: lyr.index, name: lyr.name };
}, false);

AEMCP_STUDIO.registerOp("layer_track_matte", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var lyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    var modeStr = String(args.mode || "alpha").toLowerCase();

    if (modeStr === "none" || args.matteLayer === null) {
        if (typeof lyr.removeTrackMatte === "function") {
            lyr.removeTrackMatte();
        } else {
            lyr.trackMatteType = TrackMatteType.NO_TRACK_MATTE;
        }
        return { id: lyr.id, name: lyr.name, hasTrackMatte: false };
    }

    if (args.matteLayer === undefined || args.matteLayer === "") {
        throw new Error("layer_track_matte requires 'matteLayer' unless mode='none'");
    }
    var matteLyr = AEMCP_STUDIO.findLayer(comp, args.matteLayer);
    var tmType = AEMCP_STUDIO.parseTrackMatte(modeStr);

    if (typeof lyr.setTrackMatte === "function") {
        lyr.setTrackMatte(matteLyr, tmType);
    } else {
        matteLyr.moveBefore(lyr);
        lyr.trackMatteType = tmType;
    }

    return {
        id: lyr.id,
        name: lyr.name,
        hasTrackMatte: true,
        mode: modeStr,
        matteLayerId: matteLyr.id,
        matteLayerName: matteLyr.name
    };
}, false);

AEMCP_STUDIO.registerOp("layer_duplicate", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var lyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    var count = args.count ? Math.max(1, Number(args.count)) : 1;
    var created = [];
    var i, dup;
    for (i = 0; i < count; i++) {
        dup = lyr.duplicate();
        created.push({ id: dup.id, index: dup.index, name: dup.name });
    }
    return { sourceId: lyr.id, created: created };
}, false);

AEMCP_STUDIO.registerOp("layer_remove", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var refs = AEMCP_STUDIO.isArray(args.layers) ? args.layers : [args.layer];
    var targets = [];
    var removed = [];
    var i, lyr;
    for (i = 0; i < refs.length; i++) {
        lyr = AEMCP_STUDIO.findLayer(comp, refs[i]);
        targets.push(lyr);
    }
    for (i = 0; i < targets.length; i++) {
        removed.push({ id: targets[i].id, name: targets[i].name });
        targets[i].remove();
    }
    return { removed: removed };
}, false);

AEMCP_STUDIO.registerOp("layer_reorder", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var lyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    var placement = String(args.placement || "before").toLowerCase();
    if (placement === "top") {
        lyr.moveToBeginning();
    } else if (placement === "bottom") {
        lyr.moveToEnd();
    } else {
        var target = AEMCP_STUDIO.findLayer(comp, args.targetLayer);
        if (placement === "after") lyr.moveAfter(target);
        else lyr.moveBefore(target);
    }
    return { id: lyr.id, index: lyr.index, name: lyr.name };
}, false);

AEMCP_STUDIO.registerOp("layer_precompose", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    if (!AEMCP_STUDIO.isArray(args.layers) || args.layers.length === 0) {
        throw new Error("layer_precompose requires non-empty 'layers' array");
    }
    var indices = [];
    var i, lyr;
    for (i = 0; i < args.layers.length; i++) {
        lyr = AEMCP_STUDIO.findLayer(comp, args.layers[i]);
        indices.push(lyr.index);
    }
    var name = args.name ? String(args.name) : "Pre-comp 1";
    var moveAll = (args.moveAllAttributes !== false);
    var newComp = comp.layers.precompose(indices, name, moveAll);
    return {
        comp: { id: newComp.id, name: newComp.name, numLayers: newComp.numLayers }
    };
}, false);

AEMCP_STUDIO.registerOp("layer_stagger", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    if (!AEMCP_STUDIO.isArray(args.layers) || args.layers.length === 0) {
        throw new Error("layer_stagger requires non-empty 'layers' array");
    }
    var step;
    if (args.stepSeconds !== undefined) {
        step = Number(args.stepSeconds);
    } else if (args.stepFrames !== undefined) {
        step = Number(args.stepFrames) / comp.frameRate;
    } else {
        step = 2 / comp.frameRate;
    }
    var base = (args.startTime !== undefined) ? Number(args.startTime) : 0;
    var updated = [];
    var i, lyr, targetStart, delta;
    for (i = 0; i < args.layers.length; i++) {
        lyr = AEMCP_STUDIO.findLayer(comp, args.layers[i]);
        targetStart = base + i * step;
        delta = targetStart - lyr.inPoint;
        lyr.startTime = lyr.startTime + delta;
        updated.push({ id: lyr.id, name: lyr.name, inPoint: lyr.inPoint, outPoint: lyr.outPoint, startTime: lyr.startTime });
    }
    return { stepSeconds: step, layers: updated };
}, false);

AEMCP_STUDIO.registerOp("layer_center_anchor", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var refs = AEMCP_STUDIO.isArray(args.layers) ? args.layers : [args.layer];
    var results = [];
    var i, lyr;
    for (i = 0; i < refs.length; i++) {
        lyr = AEMCP_STUDIO.findLayer(comp, refs[i]);
        results.push(AEMCP_STUDIO.centerLayerAnchor(lyr, args.atTime));
    }
    return { results: results };
}, false);

AEMCP_STUDIO.registerOp("layer_time_remap", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var lyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    if (!lyr.canSetTimeRemapEnabled) {
        throw new Error("Layer '" + lyr.name + "' does not support Time Remapping");
    }
    if (args.enabled !== undefined) {
        lyr.timeRemapEnabled = !!args.enabled;
    }
    return { id: lyr.id, name: lyr.name, timeRemapEnabled: !!lyr.timeRemapEnabled };
}, false);

/* ---------------- Property Operations ---------------- */

AEMCP_STUDIO.registerOp("property_get", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var lyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    var prop = AEMCP_STUDIO.resolveProperty(lyr, args.property);
    return AEMCP_STUDIO.serializePropMeta(prop, true);
}, true);

AEMCP_STUDIO.registerOp("property_set", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var lyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    var prop = AEMCP_STUDIO.resolveProperty(lyr, args.property);
    var label = "Layer '" + lyr.name + "', " + JSON.stringify(args.property) + " -> '" + prop.name + "' (" + prop.matchName + ")";
    var status = "failed";
    try {
        if (!AEMCP_STUDIO.isWritableProp(prop)) throw new Error("Property '" + prop.name + "' cannot be set directly");
        status = "unknown";
        prop.setValue(args.value);
        status = "partial";
        var result = AEMCP_STUDIO.serializePropMeta(prop, true);
        if (result.valueError || result.metadataError) throw new Error(result.valueError || result.metadataError);
        return result;
    } catch (eSet) {
        var reason = status === "partial" ? "setValue completed but readback failed. " : "";
        if (status === "unknown") reason = "Write outcome uncertain. ";
        var message = String(eSet);
        var failure = new Error(label + ": " + reason + message + (/[.!?]$/.test(message) ? " " : ". ") +
            "Read ae_property(get) before retrying.");
        failure.details = { status: status };
        try { failure.details.property = AEMCP_STUDIO.serializePropMeta(prop, false, true); } catch (ignored) {}
        throw failure;
    }
}, false);

AEMCP_STUDIO.dumpPropTree = function (group, depth, maxDepth, counter, maxNodes, includeValues) {
    var node = AEMCP_STUDIO.serializePropMeta(group, includeValues);
    counter.count++;
    if (group.propertyType !== PropertyType.PROPERTY && depth < maxDepth && counter.count < maxNodes) {
        node.children = [];
        var i, ch;
        for (i = 1; i <= group.numProperties && counter.count < maxNodes; i++) {
            ch = group.property(i);
            if (ch) {
                node.children.push(AEMCP_STUDIO.dumpPropTree(ch, depth + 1, maxDepth, counter, maxNodes, includeValues));
            }
        }
    }
    return node;
};

AEMCP_STUDIO.registerOp("property_tree", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var lyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    var root = args.root ? AEMCP_STUDIO.resolveProperty(lyr, args.root) : lyr;
    var maxDepth = args.maxDepth ? Number(args.maxDepth) : 4;
    var maxNodes = args.maxNodes ? Number(args.maxNodes) : 400;
    var includeValues = (args.includeValues !== false);
    var counter = { count: 0 };
    var tree = [];
    var i, ch;
    if (root === lyr || root.propertyType !== PropertyType.PROPERTY) {
        for (i = 1; i <= root.numProperties && counter.count < maxNodes; i++) {
            ch = root.property(i);
            if (ch) tree.push(AEMCP_STUDIO.dumpPropTree(ch, 1, maxDepth, counter, maxNodes, includeValues));
        }
    } else {
        tree.push(AEMCP_STUDIO.dumpPropTree(root, 1, maxDepth, counter, maxNodes, includeValues));
    }
    return {
        layer: { id: lyr.id, name: lyr.name },
        nodeCount: counter.count,
        truncated: counter.count >= maxNodes,
        tree: tree
    };
}, true);

AEMCP_STUDIO.registerOp("property_separate", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var lyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    var prop = AEMCP_STUDIO.resolveProperty(lyr, args.property || "position");
    if (!prop.isSeparationLeader) {
        throw new Error("Property '" + prop.name + "' does not support dimension separation");
    }
    if (args.separated !== undefined) {
        prop.dimensionsSeparated = !!args.separated;
    }
    return {
        name: prop.name,
        matchName: prop.matchName,
        dimensionsSeparated: !!prop.dimensionsSeparated
    };
}, false);

/* ---------------- Keyframe Operations ---------------- */

AEMCP_STUDIO.serializeKey = function (prop, k, independentEase) {
    var rec = {
        keyIndex: k,
        time: prop.keyTime(k),
        value: AEMCP_STUDIO.safeValue(prop.keyValue(k)),
        inInterpolation: AEMCP_STUDIO.interpName(prop.keyInInterpolationType(k)),
        outInterpolation: AEMCP_STUDIO.interpName(prop.keyOutInterpolationType(k))
    };
    function easeList(ease) {
        var list = [], i;
        for (i = 0; i < ease.length; i++) list.push({ speed: ease[i].speed, influence: ease[i].influence });
        return list;
    }
    // Keep the legacy all-or-nothing pair except for independent axis reads.
    try { rec.inEase = easeList(prop.keyInTemporalEase(k)); } catch (eIn) {}
    if (independentEase || rec.inEase) {
        try { rec.outEase = easeList(prop.keyOutTemporalEase(k)); }
        catch (eOut) { if (!independentEase) delete rec.inEase; }
    }
    return rec;
};

AEMCP_STUDIO.positionDimensions = function (lyr, prop) {
    // A 2D AVLayer can report ThreeD_SPATIAL. Cameras and lights lack the AV switch.
    if (typeof lyr.threeDLayer === "boolean") return lyr.threeDLayer ? 3 : 2;
    var type = AEMCP_STUDIO.propValueTypeName(prop.propertyValueType);
    if (type === "TwoD_SPATIAL" || type === "TwoD") return 2;
    if (type === "ThreeD_SPATIAL" || type === "ThreeD") return 3;
    throw new Error("Cannot determine separated Position dimensions: " + type);
};

AEMCP_STUDIO.positionFollower = function (prop, i) {
    var follower = prop.getSeparationFollower(i);
    if (!follower || follower.matchName !== "ADBE Position_" + i) {
        throw new Error("Missing or unexpected separation follower");
    }
    return follower;
};

AEMCP_STUDIO.activePositionAxis = function (lyr, prop) {
    var match = /^ADBE Position_([012])$/.exec(prop.matchName);
    if (!match) return null;
    var axis = "xyz".charAt(Number(match[1]));
    if (axis === "z" && lyr.threeDLayer === false) throw new Error("No zPosition on a 2D layer");
    // AE can still resolve a hidden follower after the user recombines Position.
    if (!AEMCP_STUDIO.resolveProperty(lyr, "position").dimensionsSeparated) {
        throw new Error(axis + "Position is inactive. Read the combined 'position' instead.");
    }
    return axis;
};

AEMCP_STUDIO.registerOp("keyframe_get", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var lyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    var prop = AEMCP_STUDIO.resolveProperty(lyr, args.property);

    function readKeys(p, axis) {
        var count = p.numKeys, k;
        var result = { property: p.name, matchName: p.matchName, numKeys: count, keys: [] };
        if (axis && (!AEMCP_STUDIO.validNumber(count) || count < 0 || count !== Math.floor(count))) {
            throw new Error("Invalid key count");
        }
        for (k = 1; k <= count; k++) {
            var key = AEMCP_STUDIO.serializeKey(p, k, !!axis);
            if (axis && (!AEMCP_STUDIO.validNumber(key.time) || !AEMCP_STUDIO.validNumber(key.value))) {
                throw new Error("Invalid time or value at key " + k);
            }
            result.keys.push(key);
        }
        if (axis && count === 0) {
            result.currentValue = p.value;
            if (!AEMCP_STUDIO.validNumber(result.currentValue)) {
                throw new Error("Invalid current value");
            }
        }
        return result;
    }

    // A separated leader has no shared timeline. Keep each follower's native times.
    var names = ["x", "y", "z"], i, axis, follower;
    if (prop.matchName === "ADBE Position" && prop.dimensionsSeparated) {
        var dims = AEMCP_STUDIO.positionDimensions(lyr, prop);
        var result = { property: prop.name, matchName: prop.matchName, dimensionsSeparated: true, axes: {} };
        for (i = 0; i < dims; i++) {
            axis = names[i];
            try {
                follower = AEMCP_STUDIO.positionFollower(prop, i);
                result.axes[axis] = readKeys(follower, axis);
            } catch (err) {
                result.partial = true;
                result.axes[axis] = { error: "Cannot read " + axis + "Position: " + String(err) };
            }
        }
        return result;
    }
    axis = AEMCP_STUDIO.activePositionAxis(lyr, prop);
    if (!axis) return readKeys(prop, null);
    try {
        return readKeys(prop, axis);
    } catch (axisError) {
        throw new Error("Cannot read " + axis + "Position: " + String(axisError));
    }
}, true);

AEMCP_STUDIO.applyEasePairBetweenKeys = function (prop, kStart, kEnd, bezierSpec) {
    var curve = AEMCP_STUDIO.resolveBezierSpec(bezierSpec);
    var t0 = prop.keyTime(kStart);
    var t1 = prop.keyTime(kEnd);
    var dt = t1 - t0;
    if (!(dt > 0)) return;
    if (AEMCP_STUDIO.clamp(curve[0], 0, 1) === curve[1] && AEMCP_STUDIO.clamp(curve[2], 0, 1) === curve[3]) {
        prop.setInterpolationTypeAtKey(kStart, prop.keyInInterpolationType(kStart), KeyframeInterpolationType.LINEAR);
        prop.setInterpolationTypeAtKey(kEnd, KeyframeInterpolationType.LINEAR, prop.keyOutInterpolationType(kEnd));
        return;
    }
    var v0 = prop.keyValue(kStart);
    var v1 = prop.keyValue(kEnd);
    var pair = AEMCP_STUDIO.bezierToEaseArrays(prop, v0, v1, dt, curve);

    // AE 27 turns BOTH sides into Bezier when setting ease. Retain the outside sides.
    var left = prop.keyInInterpolationType(kStart), right = prop.keyOutInterpolationType(kEnd);
    var curStartIn = prop.keyInTemporalEase(kStart);
    var curEndOut = prop.keyOutTemporalEase(kEnd);
    prop.setTemporalEaseAtKey(kStart, curStartIn, pair.outArr);
    prop.setTemporalEaseAtKey(kEnd, pair.inArr, curEndOut);
    prop.setInterpolationTypeAtKey(kStart, left, KeyframeInterpolationType.BEZIER);
    prop.setInterpolationTypeAtKey(kEnd, KeyframeInterpolationType.BEZIER, right);
};

/* Key writes share validation and a native (not JSON) recovery image. */
AEMCP_STUDIO.validNumber = function (n) {
    return typeof n === "number" && isFinite(n);
};

AEMCP_STUDIO.sortedKeys = function (keys, clearExisting) {
    if (!AEMCP_STUDIO.isArray(keys) || keys.length === 0) throw new Error("Expected non-empty 'keys' array");
    if (clearExisting !== undefined && typeof clearExisting !== "boolean") throw new Error("clearExisting must be boolean");
    var sorted = keys.slice(0), i;
    for (i = 0; i < sorted.length; i++) {
        if (!sorted[i] || !AEMCP_STUDIO.validNumber(sorted[i].t)) throw new Error("Key time must be a finite number at index " + i);
        if (sorted[i].v === undefined || sorted[i].v === null) throw new Error("Key value is required at index " + i);
    }
    sorted.sort(function (a, b) { return a.t - b.t; });
    for (i = 1; i < sorted.length; i++) {
        if (sorted[i].t === sorted[i - 1].t) throw new Error("Duplicate key time: " + sorted[i].t);
    }
    return sorted;
};

AEMCP_STUDIO.checkKeyRange = function (prop, value, component) {
    var low = prop.hasMin ? prop.minValue : null, high = prop.hasMax ? prop.maxValue : null;
    if (AEMCP_STUDIO.isArray(low)) low = low[component || 0];
    if (AEMCP_STUDIO.isArray(high)) high = high[component || 0];
    if ((AEMCP_STUDIO.validNumber(low) && value < low) || (AEMCP_STUDIO.validNumber(high) && value > high)) {
        throw new Error("Key value " + value + " outside range of " + prop.name);
    }
};

AEMCP_STUDIO.checkKeyValues = function (prop, sorted, numericOnly) {
    var i, item, j;
    var pvt = prop.propertyValueType;
    var valueDims = 0;
    if (pvt === PropertyValueType.OneD) valueDims = 1;
    else if (pvt === PropertyValueType.TwoD || pvt === PropertyValueType.TwoD_SPATIAL) valueDims = 2;
    else if (pvt === PropertyValueType.ThreeD || pvt === PropertyValueType.ThreeD_SPATIAL) valueDims = 3;
    else if (pvt === PropertyValueType.COLOR) valueDims = 4;
    // AE can expose 2D transforms as ThreeD; COLOR accepts RGB or RGBA.
    // Pass legal input through unchanged and let the host supply native defaults.
    var minValueDims = valueDims > 2 ? valueDims - 1 : valueDims;
    // Validate the entire input before the default replace removes any keys.
    // JSON inputs cannot preserve rich text, marker payloads or opaque plug-in values.
    if (!valueDims && pvt !== undefined && (pvt === PropertyValueType.TEXT_DOCUMENT ||
        pvt === PropertyValueType.CUSTOM_VALUE || pvt === PropertyValueType.MARKER || pvt === PropertyValueType.SHAPE)) {
        throw new Error("Use the dedicated text, marker or path operation for native object values. No keys changed.");
    }
    if (!valueDims && numericOnly) throw new Error("Envelope needs a numeric property: " + prop.name);
    for (i = 0; i < sorted.length; i++) {
        item = sorted[i];
        if (valueDims === 1) {
            if (typeof item.v !== "number" || !isFinite(item.v)) throw new Error("Key value must be a finite number");
            AEMCP_STUDIO.checkKeyRange(prop, item.v);
        } else if (valueDims > 1) {
            if (!AEMCP_STUDIO.isArray(item.v) || item.v.length < minValueDims || item.v.length > valueDims) throw new Error("Key value must have " + minValueDims + " to " + valueDims + " components");
            for (j = 0; j < item.v.length; j++) {
                if (typeof item.v[j] !== "number" || !isFinite(item.v[j])) throw new Error("Key value components must be finite numbers");
                AEMCP_STUDIO.checkKeyRange(prop, item.v[j], j);
            }
        }
        if (item.bezier !== undefined) AEMCP_STUDIO.resolveBezierSpec(item.bezier);
    }
};

AEMCP_STUDIO.allowsInterpolation = function (p, type) {
    return !p.isInterpolationTypeValid || p.isInterpolationTypeValid(type);
};

AEMCP_STUDIO.requireInterpolation = function (p, type) {
    if (!AEMCP_STUDIO.allowsInterpolation(p, type)) throw new Error("Unsupported interpolation for " + p.name + ". Check whether the property requires hold keys.");
};

AEMCP_STUDIO.freezeRoving = function (p) {
    if (!AEMCP_STUDIO.isSpatialProp(p) || !p.keyRoving) return;
    for (var k = 2; k < p.numKeys; k++) if (p.keyRoving(k)) p.setRovingAtKey(k, false);
};

AEMCP_STUDIO.captureTrack = function (p) {
    var canEase = AEMCP_STUDIO.allowsInterpolation(p, KeyframeInterpolationType.BEZIER);
    var s = { keys: [], spatial: AEMCP_STUDIO.isSpatialProp(p) }, k, r;
    // valueAtTime(..., true) avoids replacing a static base value with expression output.
    if (!p.numKeys) {
        s.base = p.valueAtTime ? p.valueAtTime(0, true) : p.value;
        if (s.base === undefined) throw new Error("Cannot read the original static property value");
    }
    for (k = 1; k <= p.numKeys; k++) {
        r = { t: p.keyTime(k), v: p.keyValue(k), inI: p.keyInInterpolationType(k), outI: p.keyOutInterpolationType(k) };
        if (canEase) {
            r.inE = p.keyInTemporalEase(k);
            r.outE = p.keyOutTemporalEase(k);
        }
        if (p.keyLabel) r.label = p.keyLabel(k);
        if (p.keySelected) r.selected = p.keySelected(k);
        if (canEase && p.keyTemporalContinuous) r.tc = p.keyTemporalContinuous(k);
        if (canEase && p.keyTemporalAutoBezier) r.ta = p.keyTemporalAutoBezier(k);
        if (s.spatial && p.keyInSpatialTangent) {
            r.inT = p.keyInSpatialTangent(k);
            r.outT = p.keyOutSpatialTangent(k);
            r.sc = p.keySpatialContinuous(k);
            r.sa = p.keySpatialAutoBezier(k);
            r.roving = p.keyRoving(k);
        }
        s.keys.push(r);
    }
    return s;
};

/* Compare AE-native arrays, Shape geometry and KeyframeEase members explicitly. */
AEMCP_STUDIO.sameKeyData = function (a, b) {
    if (a === b) return true;
    if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) <= 0.000001;
    if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
    var i, fields;
    if (AEMCP_STUDIO.isArray(a)) {
        if (!AEMCP_STUDIO.isArray(b) || a.length !== b.length) return false;
        for (i = 0; i < a.length; i++) if (!AEMCP_STUDIO.sameKeyData(a[i], b[i])) return false;
        return true;
    }
    if (a.speed !== undefined) fields = ["speed", "influence"];
    else if (a.vertices !== undefined) fields = ["vertices", "inTangents", "outTangents", "closed", "featherSegLocs", "featherRelSegLocs", "featherRadii", "featherTypes", "featherTensions", "featherInterps", "featherRelCornerAngles"];
    else return false;
    for (i = 0; i < fields.length; i++) {
        if (!AEMCP_STUDIO.sameKeyData(a[fields[i]], b[fields[i]])) return false;
    }
    return true;
};

// AE rounds new subframe times and recomputes roving times on its native time grid.
AEMCP_STUDIO.KEY_TIME_TOLERANCE = 0.0001;

AEMCP_STUDIO.verifyTrack = function (p, before, retimed) {
    var after = AEMCP_STUDIO.captureTrack(p), i, field;
    if (after.keys.length !== before.keys.length || !AEMCP_STUDIO.sameKeyData(before.base, after.base)) return false;
    for (i = 0; i < before.keys.length; i++) {
        for (field in before.keys[i]) {
            // Slopes on non-Bezier sides are derived by AE from the adjacent keys.
            if (field === "inE" && before.keys[i].inI !== KeyframeInterpolationType.BEZIER) continue;
            if (field === "outE" && before.keys[i].outI !== KeyframeInterpolationType.BEZIER) continue;
            if (retimed && field === "t" && Math.abs(before.keys[i].t - after.keys[i].t) <= AEMCP_STUDIO.KEY_TIME_TOLERANCE) continue;
            if (before.keys[i].hasOwnProperty(field) && !AEMCP_STUDIO.sameKeyData(before.keys[i][field], after.keys[i][field])) {
                if (retimed) throw new Error(p.name + " key " + (i + 1) + " failed retime verification (" + field + ")");
                return false;
            }
        }
    }
    return true;
};

AEMCP_STUDIO.restoreTrack = function (p, before) {
    try { if (AEMCP_STUDIO.verifyTrack(p, before)) return; } catch (eRead) { /* A partial key may be unreadable. */ }
    AEMCP_STUDIO.freezeRoving(p);
    var i, k, r, keep = {}, keys = before.keys;
    for (i = 0; i < keys.length; i++) keep["t" + keys[i].t] = true;
    for (k = p.numKeys; k >= 1; k--) {
        if (!keep["t" + p.keyTime(k)]) p.removeKey(k);
    }
    if (!keys.length) {
        p.setValue(before.base);
    }
    // Restore values before tangents or roving. Avoid touching surviving keys unnecessarily.
    for (i = 0; i < keys.length; i++) {
        r = keys[i];
        k = i + 1;
        if (k > p.numKeys || p.keyTime(k) !== r.t) k = p.addKey(r.t);
        if (!AEMCP_STUDIO.sameKeyData(p.keyValue(k), r.v)) p.setValueAtKey(k, r.v);
    }
    AEMCP_STUDIO.applyKeyAttributes(p, keys);
    if (!AEMCP_STUDIO.verifyTrack(p, before)) throw new Error("Keyframe or easing readback differs");
};

AEMCP_STUDIO.applyKeyAttributes = function (p, keys) {
    var k, r;
    for (k = 1; k <= keys.length; k++) {
        r = keys[k - 1];
        if (r.inE && (!AEMCP_STUDIO.sameKeyData(r.inE, p.keyInTemporalEase(k)) ||
                !AEMCP_STUDIO.sameKeyData(r.outE, p.keyOutTemporalEase(k)))) {
            p.setTemporalEaseAtKey(k, r.inE, r.outE);
        }
        if (r.tc !== undefined && r.tc !== p.keyTemporalContinuous(k)) p.setTemporalContinuousAtKey(k, r.tc);
        if (r.ta !== undefined && r.ta !== p.keyTemporalAutoBezier(k)) p.setTemporalAutoBezierAtKey(k, r.ta);
        if (r.inI !== p.keyInInterpolationType(k) || r.outI !== p.keyOutInterpolationType(k)) {
            p.setInterpolationTypeAtKey(k, r.inI, r.outI);
        }
        if (r.inT) {
            p.setSpatialTangentsAtKey(k, r.inT, r.outT);
            p.setSpatialContinuousAtKey(k, r.sc);
            p.setSpatialAutoBezierAtKey(k, r.sa);
        }
        if (r.label !== undefined && r.label !== p.keyLabel(k)) p.setLabelAtKey(k, r.label);
        if (r.selected !== undefined && r.selected !== p.keySelected(k)) p.setSelectedAtKey(k, r.selected);
    }
    // Roving may move adjacent keys. Re-enable it only after all tangents are in place.
    for (k = 2; k < keys.length; k++) {
        r = keys[k - 1];
        if (r.roving !== undefined && r.roving !== p.keyRoving(k)) p.setRovingAtKey(k, r.roving);
    }
};

AEMCP_STUDIO.protectTracks = function (props, apply, prepare) {
    var snapshots = [], plans = [], i, failures = [], active = -1;
    // Preflight every axis before the first write. A validation failure needs no restoration.
    for (i = 0; i < props.length; i++) {
        snapshots.push(AEMCP_STUDIO.captureTrack(props[i]));
        if (prepare) plans.push(prepare(props[i], snapshots[i]));
    }
    try {
        for (i = 0; i < props.length; i++) {
            active = i;
            apply(props[i], i, plans[i]);
        }
    } catch (failure) {
        for (i = active; i >= 0; i--) {
            try { AEMCP_STUDIO.restoreTrack(props[i], snapshots[i]); }
            catch (problem) { failures.push({ index: i, reason: String((problem && problem.message) || problem) }); }
        }
        var err = new Error(String((failure && failure.message) || failure) + (failures.length ?
            ". Recovery incomplete. Stop and inspect the affected tracks before retrying." : ". Original track data verified."));
        err.details = { recovery: failures.length ? "incomplete" : "restored", failedTrack: active,
            unexecuted: props.length - active - 1, recoveryErrors: failures };
        throw err;
    }
};

AEMCP_STUDIO.writeKeyValues = function (p, keys, replace) {
    // Keep existing keys until the host has accepted all new values.
    var keep = {}, i, k, token, time;
    var existing = p.numKeys, previousCount, coincident = [];
    if (replace && existing) AEMCP_STUDIO.freezeRoving(p);
    for (i = 0; i < keys.length; i++) {
        previousCount = p.numKeys;
        k = p.addKey(keys[i].t);
        time = p.keyTime(k);
        if (replace && p.numKeys === previousCount) coincident.push({ t: time, v: keys[i].v });
        if (!AEMCP_STUDIO.validNumber(time) || Math.abs(time - keys[i].t) > AEMCP_STUDIO.KEY_TIME_TOLERANCE) throw new Error("Unexpected host key time at index " + i);
        token = "t" + time;
        if (keep[token]) throw new Error("Multiple keys resolve to the same host time");
        keep[token] = true;
        p.setValueAtKey(k, keys[i].v);
    }
    if (replace) {
        var stale = [];
        for (k = p.numKeys; k >= 1; k--) if (!keep["t" + p.keyTime(k)]) stale.push(k);
        if (p.numKeys - stale.length !== keys.length) throw new Error("Host moved key times during write");
        for (i = 0; i < stale.length; i++) p.removeKey(stale[i]);
        if (p.numKeys !== keys.length) throw new Error("Unexpected key count after replacement");
        if (!existing) return;
        // LINEAR hides the previous ease, but AE revives it on a later switch
        // to BEZIER. Recreate reused keys only after all values were accepted.
        for (i = coincident.length - 1; i >= 0; i--) {
            k = p.nearestKeyIndex(coincident[i].t);
            if (p.keyTime(k) !== coincident[i].t) throw new Error("Host moved a reused key");
            p.removeKey(k);
        }
        for (i = 0; i < coincident.length; i++) {
            k = p.addKey(coincident[i].t);
            if (p.keyTime(k) !== coincident[i].t) throw new Error("Unexpected replacement time");
            p.setValueAtKey(k, coincident[i].v);
        }
        if (p.numKeys !== keys.length) throw new Error("Unexpected key count after resetting reused keys");
        var type = AEMCP_STUDIO.allowsInterpolation(p, KeyframeInterpolationType.LINEAR) ?
            KeyframeInterpolationType.LINEAR : KeyframeInterpolationType.HOLD;
        var spatial = AEMCP_STUDIO.isSpatialProp(p) && p.setSpatialTangentsAtKey;
        for (k = 1; k <= p.numKeys; k++) {
            if (p.setLabelAtKey && p.keyLabel(k)) p.setLabelAtKey(k, 0);
            if (p.keyInInterpolationType(k) !== type || p.keyOutInterpolationType(k) !== type) p.setInterpolationTypeAtKey(k, type, type);
            if (spatial) {
                var zero = p.keyValue(k).length === 3 ? [0, 0, 0] : [0, 0];
                p.setSpatialAutoBezierAtKey(k, false);
                p.setSpatialContinuousAtKey(k, false);
                p.setSpatialTangentsAtKey(k, zero, zero);
            }
        }
    }
};

AEMCP_STUDIO.registerOp("keyframe_set", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var lyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    var prop = AEMCP_STUDIO.resolveProperty(lyr, args.property);
    if (!prop.canVaryOverTime) {
        throw new Error("Property '" + prop.name + "' cannot be keyframed");
    }
    var sorted = AEMCP_STUDIO.sortedKeys(args.keys, args.clearExisting);
    var baseBez = args.bezier || args.preset || null;
    if (args.bezier !== undefined) AEMCP_STUDIO.resolveBezierSpec(args.bezier);
    if (args.preset !== undefined) AEMCP_STUDIO.resolveBezierSpec(args.preset);
    AEMCP_STUDIO.checkKeyValues(prop, sorted, false);
    var i, item;
    if (args.interpolation !== undefined && args.interpolation !== "linear" && args.interpolation !== "bezier" && args.interpolation !== "hold") {
        throw new Error("Unknown interpolation: " + args.interpolation);
    }
    var easeArr = null;
    if (args.ease !== undefined) {
        var raw = args.ease;
        if (AEMCP_STUDIO.isArray(raw)) {
            if (!raw.length) throw new Error("Expected a non-empty ease list");
            if (typeof raw[0] === "number") {
                if (raw.length > 2 || !AEMCP_STUDIO.validNumber(raw[0]) ||
                    (raw.length === 2 && !AEMCP_STUDIO.validNumber(raw[1]))) throw new Error("Invalid [speed, influence]");
            } else {
                for (i = 0; i < raw.length; i++) {
                    item = raw[i];
                    if (!item || (item.speed === undefined && item.influence === undefined) ||
                        (item.speed !== undefined && !AEMCP_STUDIO.validNumber(item.speed)) ||
                        (item.influence !== undefined && !AEMCP_STUDIO.validNumber(item.influence))) throw new Error("Invalid ease entry");
                }
            }
        } else if (!AEMCP_STUDIO.validNumber(raw)) throw new Error("Invalid ease");
        easeArr = AEMCP_STUDIO.normalizeEaseList(prop, raw);
    }

    if (args.interpolation || easeArr) AEMCP_STUDIO.requireInterpolation(prop, AEMCP_STUDIO.parseInterp(args.interpolation || "bezier"));
    for (i = 0; i < sorted.length - 1; i++) {
        var curve = sorted[i].bezier || baseBez;
        if (curve) AEMCP_STUDIO.requireInterpolation(prop, curve === "linear" ? KeyframeInterpolationType.LINEAR : KeyframeInterpolationType.BEZIER);
    }
    var resultKeys = [];
    AEMCP_STUDIO.protectTracks([prop], function () {
        AEMCP_STUDIO.writeKeyValues(prop, sorted, args.clearExisting !== false);
        var k, itp, segBez;
        if (args.interpolation || easeArr) {
            itp = AEMCP_STUDIO.parseInterp(args.interpolation || "bezier");
            for (i = 0; i < sorted.length; i++) {
                k = prop.nearestKeyIndex(sorted[i].t);
                prop.setInterpolationTypeAtKey(k, itp, itp);
                if (easeArr && itp === KeyframeInterpolationType.BEZIER) prop.setTemporalEaseAtKey(k, easeArr, easeArr);
            }
        }
        for (i = 0; i < sorted.length - 1; i++) {
            segBez = sorted[i].bezier || baseBez;
            if (segBez) {
                AEMCP_STUDIO.applyEasePairBetweenKeys(prop, prop.nearestKeyIndex(sorted[i].t),
                    prop.nearestKeyIndex(sorted[i + 1].t), segBez);
            }
        }
        for (k = 1; k <= prop.numKeys; k++) resultKeys.push(AEMCP_STUDIO.serializeKey(prop, k));
    });
    return { property: prop.name, numKeys: prop.numKeys, keys: resultKeys };
}, false);

AEMCP_STUDIO.registerOp("keyframe_ease", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var lyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    var prop = AEMCP_STUDIO.resolveProperty(lyr, args.property);
    if (prop.numKeys === 0) throw new Error("Property has no keyframes");

    var i;
    var indices = AEMCP_STUDIO.isArray(args.keyIndices) ? args.keyIndices : null;
    var kList = [];
    var selected = {};
    if (indices) {
        for (i = 0; i < indices.length; i++) {
            var index = Number(indices[i]);
            if (!isFinite(index) || index % 1 !== 0 || index < 1 || index > prop.numKeys) throw new Error("Invalid key index: " + indices[i]);
            kList.push(index);
            selected[index] = true;
        }
    } else {
        for (i = 1; i <= prop.numKeys; i++) kList.push(i);
    }
    var spec = args.bezier || args.preset;
    var desired = spec ? (spec === "linear" ? KeyframeInterpolationType.LINEAR : KeyframeInterpolationType.BEZIER) :
        AEMCP_STUDIO.parseInterp(args.interpolation || "bezier");
    AEMCP_STUDIO.requireInterpolation(prop, desired);
    if ((args.inEase || args.outEase) && desired !== KeyframeInterpolationType.BEZIER) throw new Error("Easing requires Bezier interpolation");
    AEMCP_STUDIO.protectTracks([prop], function () {
        if (spec) {
            var bez = AEMCP_STUDIO.resolveBezierSpec(spec);
            for (i = 1; i < prop.numKeys; i++) {
                if (!indices || (selected[i] && selected[i + 1])) {
                    AEMCP_STUDIO.applyEasePairBetweenKeys(prop, i, i + 1, bez);
                }
            }
        } else {
            var itp = args.interpolation ? AEMCP_STUDIO.parseInterp(args.interpolation) : KeyframeInterpolationType.BEZIER;
            var inEase = args.inEase ? AEMCP_STUDIO.normalizeEaseList(prop, args.inEase) : null;
            var outEase = args.outEase ? AEMCP_STUDIO.normalizeEaseList(prop, args.outEase) : null;
            for (i = 0; i < kList.length; i++) {
                var ki = kList[i];
                prop.setInterpolationTypeAtKey(ki, itp, itp);
                if (inEase || outEase) {
                    prop.setTemporalEaseAtKey(
                        ki,
                        inEase || prop.keyInTemporalEase(ki),
                        outEase || prop.keyOutTemporalEase(ki)
                    );
                }
            }
        }
    });
    var out = [];
    for (i = 1; i <= prop.numKeys; i++) out.push(AEMCP_STUDIO.serializeKey(prop, i));
    return { property: prop.name, keys: out };
}, false);

AEMCP_STUDIO.registerOp("keyframe_edit", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var lyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    var prop = AEMCP_STUDIO.resolveProperty(lyr, args.property);
    var mode = String(args.mode || "set_value").toLowerCase();
    var k;
    if (mode === "add") {
        k = prop.addKey(Number(args.time));
        if (args.value !== undefined) prop.setValueAtKey(k, args.value);
        return { keyIndex: k, numKeys: prop.numKeys };
    }
    if (mode === "remove") {
        prop.removeKey(Number(args.keyIndex));
        return { removedKey: Number(args.keyIndex), numKeys: prop.numKeys };
    }
    if (mode === "set_value") {
        k = Number(args.keyIndex);
        prop.setValueAtKey(k, args.value);
        return AEMCP_STUDIO.serializeKey(prop, k);
    }
    if (mode === "set_label") {
        k = Number(args.keyIndex);
        if (typeof prop.setLabelAtKey !== "function") {
            throw new Error("setLabelAtKey requires AE 22.6+");
        }
        prop.setLabelAtKey(k, Number(args.label));
        return { keyIndex: k, label: prop.keyLabel(k) };
    }
    throw new Error("Unsupported keyframe_edit mode: " + mode);
}, false);

AEMCP_STUDIO.registerOp("keyframe_tangent", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var lyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    var prop = AEMCP_STUDIO.resolveProperty(lyr, args.property);
    var k = Number(args.keyIndex);
    if (args.spatialAutoBezier !== undefined) prop.setSpatialAutoBezierAtKey(k, !!args.spatialAutoBezier);
    if (args.spatialContinuous !== undefined) prop.setSpatialContinuousAtKey(k, !!args.spatialContinuous);
    if (args.temporalAutoBezier !== undefined) prop.setTemporalAutoBezierAtKey(k, !!args.temporalAutoBezier);
    if (args.temporalContinuous !== undefined) prop.setTemporalContinuousAtKey(k, !!args.temporalContinuous);
    if (args.inSpatialTangent !== undefined || args.outSpatialTangent !== undefined) {
        prop.setSpatialTangentsAtKey(
            k,
            args.inSpatialTangent || prop.keyInSpatialTangent(k),
            args.outSpatialTangent || prop.keyOutSpatialTangent(k)
        );
    }
    return AEMCP_STUDIO.serializeKey(prop, k);
}, false);

AEMCP_STUDIO.registerOp("keyframe_copy", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var srcLyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    var srcProp = AEMCP_STUDIO.resolveProperty(srcLyr, args.property);
    var dstComp = args.toComp ? AEMCP_STUDIO.findComp(args.toComp) : comp;
    var dstLyr = args.toLayer ? AEMCP_STUDIO.findLayer(dstComp, args.toLayer) : srcLyr;
    var dstProp = AEMCP_STUDIO.resolveProperty(dstLyr, args.toProperty || args.property);

    if (srcProp.numKeys === 0) throw new Error("Source property has no keyframes");
    var baseT = srcProp.keyTime(1);
    var shift = (args.offset !== undefined && args.offset !== null) ? (Number(args.offset) - baseT) : 0;
    if (!isFinite(shift)) throw new Error("Copy offset must be finite");
    // ExtendScript may return distinct wrappers for the same native Property.
    if (srcProp == dstProp && shift === 0) return { copiedKeys: srcProp.numKeys, targetNumKeys: dstProp.numKeys };
    var snap = [];
    var k, nk, rec;
    // Snapshot before either clearing or inserting: source and target may alias.
    for (k = 1; k <= srcProp.numKeys; k++) {
        rec = { t: srcProp.keyTime(k) + shift, v: srcProp.keyValue(k) };
        try {
            rec.inI = srcProp.keyInInterpolationType(k);
            rec.outI = srcProp.keyOutInterpolationType(k);
            rec.inE = srcProp.keyInTemporalEase(k);
            rec.outE = srcProp.keyOutTemporalEase(k);
        } catch (eReadEase) {}
        snap.push(rec);
    }
    if (args.clearExisting !== false) {
        while (dstProp.numKeys > 0) dstProp.removeKey(1);
    }
    for (k = 0; k < snap.length; k++) {
        rec = snap[k];
        nk = dstProp.addKey(rec.t);
        dstProp.setValueAtKey(nk, rec.v);
        try {
            dstProp.setInterpolationTypeAtKey(nk, rec.inI, rec.outI);
            dstProp.setTemporalEaseAtKey(nk, rec.inE, rec.outE);
        } catch (eCopyEase) {}
    }
    return { copiedKeys: snap.length, targetNumKeys: dstProp.numKeys };
}, false);

/* Retime the original native keys, including each component of temporal ease.
 * The recovery snapshot must stay untouched if a later write fails. */
AEMCP_STUDIO.retimeTracks = function (args, scale) {
    var factor = scale && args.factor !== undefined ? args.factor : 1;
    var delta = !scale && args.delta !== undefined ? args.delta : 0;
    var pivot = scale ? args.pivotTime : undefined;
    if (!AEMCP_STUDIO.validNumber(factor) || factor <= 0) throw new Error("Time factor must be finite and positive");
    if (!AEMCP_STUDIO.validNumber(delta)) throw new Error("Keyframe delta must be finite");
    if (pivot !== undefined && !AEMCP_STUDIO.validNumber(pivot)) throw new Error("Pivot time must be finite");
    var comp = AEMCP_STUDIO.findComp(args.comp);
    var lyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    var prop = AEMCP_STUDIO.resolveProperty(lyr, args.property);
    var tracks = [], count = 0, i, p, dims, earliest;
    if (prop.matchName === "ADBE Position" && prop.dimensionsSeparated) {
        dims = AEMCP_STUDIO.positionDimensions(lyr, prop);
        for (i = 0; i < dims; i++) {
            p = AEMCP_STUDIO.positionFollower(prop, i);
            if (p.numKeys) tracks.push(p);
        }
    } else {
        AEMCP_STUDIO.activePositionAxis(lyr, prop);
        if (prop.numKeys) tracks.push(prop);
    }
    for (i = 0; i < tracks.length; i++) {
        p = tracks[i];
        count += p.numKeys;
        if (i === 0 || p.keyTime(1) < earliest) earliest = p.keyTime(1);
    }
    if (pivot === undefined) pivot = earliest;
    if (!count || (factor === 1 && delta === 0)) {
        return scale ? { scaled: 0, factor: factor, pivotTime: pivot } : { shiftedKeys: 0, delta: delta };
    }

    function scaledEase(list) {
        var out = [], j, speed;
        for (j = 0; j < list.length; j++) {
            speed = list[j].speed / factor;
            if (!isFinite(speed)) throw new Error("Invalid scaled key speed");
            out.push(new KeyframeEase(speed, list[j].influence));
        }
        return out;
    }

    function prepareTrack(track, before) {
        var keys = [], j, src, r, field;
        for (j = 0; j < before.keys.length; j++) {
            src = before.keys[j];
            if (src.v === null || src.v === undefined ||
                (typeof src.v === "object" && !AEMCP_STUDIO.isArray(src.v) && src.v.vertices === undefined)) {
                throw new Error("Cannot verify native object values for " + track.name);
            }
            r = {};
            for (field in src) if (src.hasOwnProperty(field)) r[field] = src[field];
            r.t = scale ? pivot + (src.t - pivot) * factor : src.t + delta;
            if (!isFinite(r.t) || (j && r.t <= keys[j - 1].t)) throw new Error("Invalid or colliding target times");
            if (factor !== 1 && r.inE) {
                r.inE = scaledEase(src.inE);
                r.outE = scaledEase(src.outE);
            }
            keys.push(r);
        }
        return keys;
    }
    AEMCP_STUDIO.protectTracks(tracks, function (track, index, keys) {
        AEMCP_STUDIO.writeKeyValues(track, keys, true);
        AEMCP_STUDIO.applyKeyAttributes(track, keys);
        if (!AEMCP_STUDIO.verifyTrack(track, { keys: keys }, true)) {
            throw new Error("Retimed key data differs on " + track.name);
        }
    }, prepareTrack);
    return scale ? { scaled: count, factor: factor, pivotTime: pivot } : { shiftedKeys: count, delta: delta };
};

AEMCP_STUDIO.registerOp("keyframe_offset", function (args) {
    return AEMCP_STUDIO.retimeTracks(args, false);
}, false);

AEMCP_STUDIO.registerOp("keyframe_reverse", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var lyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    var prop = AEMCP_STUDIO.resolveProperty(lyr, args.property);
    var n = prop.numKeys;
    if (n < 2) return { reversed: 0 };
    var vals = [];
    var k;
    for (k = 1; k <= n; k++) vals.push(prop.keyValue(k));
    for (k = 1; k <= n; k++) prop.setValueAtKey(k, vals[n - k]);
    return { reversed: n };
}, false);

AEMCP_STUDIO.registerOp("keyframe_scale_timing", function (args) {
    return AEMCP_STUDIO.retimeTracks(args, true);
}, false);

AEMCP_STUDIO.registerOp("keyframe_clear", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var lyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    var prop = AEMCP_STUDIO.resolveProperty(lyr, args.property);
    var n = prop.numKeys;
    while (prop.numKeys > 0) prop.removeKey(1);
    return { cleared: n };
}, false);

/* ---------------- Expression Operations ---------------- */

/* AE expressions bind by name or index, never by scripting ID. */
AEMCP_STUDIO.linkUsesId = function (ref) {
    if (typeof ref !== "string" || ref.indexOf("@id:") !== 0) return false;
    if (!/^@id:[0-9]+$/.test(ref)) throw new Error("Invalid expression link ID: " + ref);
    return true;
};

AEMCP_STUDIO.linkComp = function (ref, owner) {
    if (owner && !ref) return owner;
    var byId = AEMCP_STUDIO.linkUsesId(ref) || typeof ref === "number";
    var comp = AEMCP_STUDIO.findComp(ref);
    var i, other;
    // The destination can use IDs. A cross-comp source must also have a unique name.
    if ((!byId && ref) || (owner && owner.id !== comp.id)) {
        for (i = 1; i <= app.project.numItems; i++) {
            other = app.project.item(i);
            if (other instanceof CompItem && other.name === comp.name && other.id !== comp.id) {
                throw new Error("Ambiguous expression link composition '" + comp.name + "'. Use a unique name for a cross-comp source.");
            }
        }
    }
    return comp;
};

AEMCP_STUDIO.linkLayer = function (comp, ref, source) {
    var id = AEMCP_STUDIO.linkUsesId(ref);
    var i, layer, other;
    if (typeof ref === "number") {
        if (ref !== Math.floor(ref)) throw new Error("Invalid expression link layer index: " + ref);
        return AEMCP_STUDIO.findLayer(comp, ref);
    }
    // A quoted numeric expression layer reference is a literal name, not an index.
    if (source && typeof ref === "string" && /^[0-9]+$/.test(ref)) {
        for (i = 1; i <= comp.numLayers; i++) {
            other = comp.layer(i);
            if (other.name === ref) { layer = other; break; }
        }
        if (!layer) throw new Error("Layer named '" + ref + "' not found. Supply a number for a layer index.");
    } else {
        layer = AEMCP_STUDIO.findLayer(comp, ref);
    }
    if (source || !id) {
        for (i = 1; i <= comp.numLayers; i++) {
            other = comp.layer(i);
            if (other.name === layer.name && other.index !== layer.index) {
                throw new Error("Ambiguous expression link layer '" + layer.name + "' in '" + comp.name + "'. Use a unique name or a numeric index.");
            }
        }
    }
    return layer;
};

AEMCP_STUDIO.linkLiteral = function (value) {
    return JSON.stringify(value).replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
};

AEMCP_STUDIO.linkPath = function (layer, ref) {
    var aliases = AEMCP_STUDIO.PROP_ALIASES, steps, parent = layer, suffix = "";
    var i, seg, index, child, j, sibling, effect, literal;
    if (AEMCP_STUDIO.isArray(ref)) steps = ref;
    else if (typeof ref === "string" && ref.length) {
        steps = aliases.hasOwnProperty(ref) ? aliases[ref] : ref.split(".");
        if (steps[0] === "Effects" && steps.length > 1) steps[0] = "ADBE Effect Parade";
    } else throw new Error("Expression link property is required");

    for (i = 0; i < steps.length; i++) {
        seg = steps[i];
        child = AEMCP_STUDIO.resolveProperty(parent, [seg]);
        index = typeof seg === "number" || /^#[0-9]+$/.test(seg);
        effect = parent.matchName === "ADBE Effect Parade";
        literal = index ? child.propertyIndex : (effect ? child.name : seg);
        if (!index) {
            // Reject ambiguous paths before writing, including a renamed effect found by matchName.
            for (j = 1; j <= parent.numProperties; j++) {
                sibling = parent.property(j);
                if (!sibling || sibling.propertyIndex === child.propertyIndex) continue;
                if (sibling.name === seg || sibling.matchName === seg || (effect && sibling.name === literal)) {
                    throw new Error("Ambiguous expression link property '" + seg + "' on '" + layer.name + "'. Use a #index segment.");
                }
            }
        }
        if (child.matchName !== "ADBE Effect Parade") {
            suffix += (effect ? ".effect" : "") + "(" + AEMCP_STUDIO.linkLiteral(literal) + ")";
        }
        parent = child;
    }
    if (parent.propertyType !== PropertyType.PROPERTY) throw new Error("Expression link requires a property, not a group");
    AEMCP_STUDIO.activePositionAxis(layer, parent);
    return { property: parent, suffix: suffix };
};

AEMCP_STUDIO.buildLinkExpression = function (link, owner) {
    var comp = AEMCP_STUDIO.linkComp(link.comp, owner);
    var layer = AEMCP_STUDIO.linkLayer(comp, link.layer, true);
    var prefix = comp.id === owner.id ? "thisComp" : "comp(" + AEMCP_STUDIO.linkLiteral(comp.name) + ")";
    var layerKey = typeof link.layer === "number" ? link.layer : layer.name;
    return prefix + ".layer(" + AEMCP_STUDIO.linkLiteral(layerKey) + ")" + AEMCP_STUDIO.linkPath(layer, link.property).suffix;
};

AEMCP_STUDIO.registerOp("expression_set", function (args) {
    var linked = args && !args.expression && args.link;
    var comp = linked ? AEMCP_STUDIO.linkComp(args.comp) : AEMCP_STUDIO.findComp(args ? args.comp : null);
    var lyr = linked ? AEMCP_STUDIO.linkLayer(comp, args.layer, false) : AEMCP_STUDIO.findLayer(comp, args.layer);
    var prop = linked ? AEMCP_STUDIO.linkPath(lyr, args.property).property : AEMCP_STUDIO.resolveProperty(lyr, args.property);
    if (!prop.canSetExpression) {
        throw new Error("Property '" + prop.name + "' does not support expressions");
    }
    var exprText = args.expression;
    if (linked) {
        exprText = AEMCP_STUDIO.buildLinkExpression(args.link, comp);
    }
    if (exprText === undefined || exprText === null) {
        throw new Error("expression_set requires 'expression' or 'link'");
    }
    prop.expression = String(exprText);
    if (args.enabled !== undefined) {
        prop.expressionEnabled = !!args.enabled;
    }
    return {
        property: prop.name,
        matchName: prop.matchName,
        expression: prop.expression,
        expressionEnabled: !!prop.expressionEnabled,
        expressionError: prop.expressionError || "",
        value: AEMCP_STUDIO.safeValue(prop.value)
    };
}, false);

AEMCP_STUDIO.registerOp("expression_clear", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var lyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    var prop = AEMCP_STUDIO.resolveProperty(lyr, args.property);
    prop.expression = "";
    return { property: prop.name, cleared: true };
}, false);

AEMCP_STUDIO.registerOp("expression_validate", function (args) {
    var errors = [];
    var i, item, j, lyr, compErrors;
    if (args && args.comp) {
        var c = AEMCP_STUDIO.findComp(args.comp);
        for (j = 1; j <= c.numLayers; j++) {
            lyr = c.layer(j);
            compErrors = [];
            AEMCP_STUDIO.checkGroupExpressions(lyr, lyr, compErrors);
            for (i = 0; i < compErrors.length; i++) {
                compErrors[i].compName = c.name;
                errors.push(compErrors[i]);
            }
        }
    } else {
        for (i = 1; i <= app.project.numItems; i++) {
            item = app.project.item(i);
            if (item instanceof CompItem) {
                for (j = 1; j <= item.numLayers; j++) {
                    lyr = item.layer(j);
                    compErrors = [];
                    AEMCP_STUDIO.checkGroupExpressions(lyr, lyr, compErrors);
                    var k;
                    for (k = 0; k < compErrors.length; k++) {
                        compErrors[k].compName = item.name;
                        errors.push(compErrors[k]);
                    }
                }
            }
        }
    }
    return { valid: errors.length === 0, errorCount: errors.length, errors: errors };
}, true);

AEMCP_STUDIO.registerOp("expression_autofix", function (args) {
    if (!args || !args.from || !args.to) {
        throw new Error("expression_autofix requires 'from' and 'to'");
    }
    app.project.autoFixExpressions(String(args.from), String(args.to));
    return { from: String(args.from), to: String(args.to), done: true };
}, false);
