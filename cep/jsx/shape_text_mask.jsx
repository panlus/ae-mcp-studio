/* AE MCP Studio - shape_text_mask.jsx (Strict ES3: Explode Shape + 10 Modifiers, 3 Text Selectors, Masks) */

/* ---------------- Shape Helpers & Ops ---------------- */

AEMCP_STUDIO.SHAPE_ELEMENTS = {
    "rect": "ADBE Vector Shape - Rect",
    "ellipse": "ADBE Vector Shape - Ellipse",
    "polystar": "ADBE Vector Shape - Star",
    "path": "ADBE Vector Shape - Group",
    "fill": "ADBE Vector Graphic - Fill",
    "gradient_fill": "ADBE Vector Graphic - G-Fill",
    "stroke": "ADBE Vector Graphic - Stroke",
    "gradient_stroke": "ADBE Vector Graphic - G-Stroke"
};

AEMCP_STUDIO.SHAPE_OPERATORS = {
    "merge": "ADBE Vector Filter - Merge",
    "offset": "ADBE Vector Filter - Offset",
    "pucker_bloat": "ADBE Vector Filter - PB",
    "repeater": "ADBE Vector Filter - Repeater",
    "round_corners": "ADBE Vector Filter - RC",
    "trim": "ADBE Vector Filter - Trim",
    "twist": "ADBE Vector Filter - Twist",
    "wiggle_paths": "ADBE Vector Filter - Roughen",
    "wiggle_transform": "ADBE Vector Filter - Wiggler",
    "zig_zag": "ADBE Vector Filter - Zigzag"
};

AEMCP_STUDIO.resolveShapeContainer = function (layer, groupRef) {
    var root = layer.property("ADBE Root Vectors Group");
    if (!root) throw new Error("Layer '" + layer.name + "' is not a ShapeLayer");
    if (groupRef === undefined || groupRef === null || groupRef === "") {
        return root;
    }
    var cur = root;
    var segs = AEMCP_STUDIO.isArray(groupRef) ? groupRef : String(groupRef).split(".");
    var i, nx, vecs;
    for (i = 0; i < segs.length; i++) {
        vecs = (cur.matchName === "ADBE Vector Group") ? cur.property("ADBE Vectors Group") : cur;
        nx = AEMCP_STUDIO.stepProperty(vecs, segs[i]);
        if (!nx) throw new Error("Shape group not found at '" + segs[i] + "'");
        cur = nx;
    }
    if (cur.matchName === "ADBE Vector Group") {
        return cur.property("ADBE Vectors Group");
    }
    return cur;
};

AEMCP_STUDIO.applyParamMap = function (group, params) {
    var applied = [];
    if (!params || typeof params !== "object") return applied;
    var keys = AEMCP_STUDIO.objKeys(params);
    var i, k, val, pr, subKeys, j, sk, subPr;
    for (i = 0; i < keys.length; i++) {
        k = keys[i];
        val = params[k];
        pr = AEMCP_STUDIO.stepProperty(group, k);
        if (!pr) {
            throw new Error("Parameter '" + k + "' not found in '" + group.name + "'");
        }
        if (pr.propertyType !== PropertyType.PROPERTY && val && typeof val === "object" && !AEMCP_STUDIO.isArray(val)) {
            subKeys = AEMCP_STUDIO.objKeys(val);
            for (j = 0; j < subKeys.length; j++) {
                sk = subKeys[j];
                subPr = AEMCP_STUDIO.stepProperty(pr, sk);
                if (!subPr) throw new Error("Sub-parameter '" + sk + "' not found in '" + pr.name + "'");
                subPr.setValue(val[sk]);
                applied.push(pr.name + "." + subPr.name);
            }
        } else {
            pr.setValue(val);
            applied.push(pr.name);
        }
    }
    return applied;
};

AEMCP_STUDIO.dumpShapeGroup = function (container) {
    var items = [];
    var i, it, rec;
    for (i = 1; i <= container.numProperties; i++) {
        it = container.property(i);
        if (!it) continue;
        rec = {
            index: i,
            name: it.name,
            matchName: it.matchName,
            enabled: !!it.enabled
        };
        if (it.matchName === "ADBE Vector Group") {
            rec.children = AEMCP_STUDIO.dumpShapeGroup(it.property("ADBE Vectors Group"));
        }
        items.push(rec);
    }
    return items;
};

AEMCP_STUDIO.registerOp("shape_inspect", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var lyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    var root = lyr.property("ADBE Root Vectors Group");
    if (!root) throw new Error("Layer '" + lyr.name + "' is not a ShapeLayer");
    return {
        layer: { id: lyr.id, name: lyr.name },
        contents: AEMCP_STUDIO.dumpShapeGroup(root)
    };
}, true);

AEMCP_STUDIO.registerOp("shape_add_group", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var lyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    var container = AEMCP_STUDIO.resolveShapeContainer(lyr, args.group);
    var grp = container.addProperty("ADBE Vector Group");
    if (args.name) grp.name = String(args.name);
    if (args.transform && typeof args.transform === "object") {
        AEMCP_STUDIO.applyParamMap(grp.property("ADBE Vector Transform Group"), args.transform);
    }
    return { index: grp.propertyIndex, name: grp.name, matchName: grp.matchName };
}, false);

AEMCP_STUDIO.buildShapeObj = function (spec) {
    var sh = new Shape();
    if (AEMCP_STUDIO.isArray(spec)) {
        sh.vertices = spec;
        sh.closed = true;
        return sh;
    }
    if (spec && typeof spec === "object") {
        if (spec.preset === "rect" || spec.preset === "ellipse") {
            var cx = spec.center ? Number(spec.center[0]) : 0;
            var cy = spec.center ? Number(spec.center[1]) : 0;
            var w = spec.size ? Number(spec.size[0]) : 200;
            var h = spec.size ? Number(spec.size[1]) : 200;
            var hw = w * 0.5;
            var hh = h * 0.5;
            if (spec.preset === "rect") {
                sh.vertices = [[cx - hw, cy - hh], [cx + hw, cy - hh], [cx + hw, cy + hh], [cx - hw, cy + hh]];
                sh.closed = true;
            } else {
                var k = 0.5522847498;
                sh.vertices = [[cx, cy - hh], [cx + hw, cy], [cx, cy + hh], [cx - hw, cy]];
                sh.inTangents = [[-hw * k, 0], [0, -hh * k], [hw * k, 0], [0, hh * k]];
                sh.outTangents = [[hw * k, 0], [0, hh * k], [-hw * k, 0], [0, -hh * k]];
                sh.closed = true;
            }
            return sh;
        }
        sh.vertices = spec.vertices || [];
        if (spec.inTangents) sh.inTangents = spec.inTangents;
        if (spec.outTangents) sh.outTangents = spec.outTangents;
        sh.closed = (spec.closed !== false);
        return sh;
    }
    throw new Error("Invalid shape specification");
};

AEMCP_STUDIO.registerOp("shape_add_element", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var lyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    var container = AEMCP_STUDIO.resolveShapeContainer(lyr, args.group);
    var elemKey = String(args.element || "rect").toLowerCase();
    var matchName = AEMCP_STUDIO.SHAPE_ELEMENTS[elemKey] || args.element;
    if (!container.canAddProperty(matchName)) {
        throw new Error("Cannot add shape element '" + matchName + "' to target container");
    }
    var item = container.addProperty(matchName);
    if (args.name) item.name = String(args.name);
    if (elemKey === "path" && args.shape) {
        item.property("ADBE Vector Shape").setValue(AEMCP_STUDIO.buildShapeObj(args.shape));
    }
    var applied = [];
    if (args.params) {
        applied = AEMCP_STUDIO.applyParamMap(item, args.params);
    }
    if (args.moveTo !== undefined && args.moveTo !== null) {
        item.moveTo(Number(args.moveTo));
    }
    return { index: item.propertyIndex, name: item.name, matchName: item.matchName, appliedParams: applied };
}, false);

AEMCP_STUDIO.findShapePathProp = function (layer, groupRef, pathRef) {
    var container = AEMCP_STUDIO.resolveShapeContainer(layer, groupRef);
    var i, ch, p;
    if (pathRef !== undefined && pathRef !== null && pathRef !== "") {
        ch = AEMCP_STUDIO.stepProperty(container, pathRef);
        if (!ch) throw new Error("Shape path not found: " + pathRef);
        p = (ch.matchName === "ADBE Vector Shape") ? ch : ch.property("ADBE Vector Shape");
        if (!p) throw new Error("Target does not contain ADBE Vector Shape");
        return p;
    }
    for (i = 1; i <= container.numProperties; i++) {
        ch = container.property(i);
        if (ch && ch.matchName === "ADBE Vector Shape - Group") {
            return ch.property("ADBE Vector Shape");
        }
    }
    throw new Error("No freeform path (ADBE Vector Shape - Group) found in container");
};

AEMCP_STUDIO.registerOp("shape_path_get", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var lyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    var prop = AEMCP_STUDIO.findShapePathProp(lyr, args.group, args.path);
    var sh = (args.atTime !== undefined && args.atTime !== null) ? prop.valueAtTime(Number(args.atTime), false) : prop.value;
    return {
        vertices: sh.vertices,
        inTangents: sh.inTangents,
        outTangents: sh.outTangents,
        closed: !!sh.closed
    };
}, true);

AEMCP_STUDIO.registerOp("shape_path_set", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var lyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    var prop = AEMCP_STUDIO.findShapePathProp(lyr, args.group, args.path);
    var sh = AEMCP_STUDIO.buildShapeObj(args.shape || args);
    if (args.atTime !== undefined && args.atTime !== null) {
        prop.setValueAtTime(Number(args.atTime), sh);
    } else {
        prop.setValue(sh);
    }
    return { updated: true, vertexCount: sh.vertices.length, closed: !!sh.closed };
}, false);

AEMCP_STUDIO.registerOp("shape_operator_add", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var lyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    var container = AEMCP_STUDIO.resolveShapeContainer(lyr, args.group);
    var opKey = String(args.operator || "").toLowerCase();
    var matchName = AEMCP_STUDIO.SHAPE_OPERATORS[opKey];
    if (!matchName) {
        throw new Error("Unknown shape operator '" + args.operator + "'. Supported: merge, offset, pucker_bloat, repeater, round_corners, trim, twist, wiggle_paths, wiggle_transform, zig_zag");
    }
    if (!container.canAddProperty(matchName)) {
        throw new Error("Cannot add operator '" + matchName + "' to target container");
    }
    var opProp = container.addProperty(matchName);
    if (args.name) opProp.name = String(args.name);
    var applied = [];
    if (args.params) {
        applied = AEMCP_STUDIO.applyParamMap(opProp, args.params);
    }
    if (args.moveTo !== undefined && args.moveTo !== null) {
        opProp.moveTo(Number(args.moveTo));
    }
    return { index: opProp.propertyIndex, name: opProp.name, matchName: opProp.matchName, appliedParams: applied };
}, false);

AEMCP_STUDIO.registerOp("shape_operator_set", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var lyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    var container = AEMCP_STUDIO.resolveShapeContainer(lyr, args.group);
    var opKey = String(args.operator || "").toLowerCase();
    var targetMatch = AEMCP_STUDIO.SHAPE_OPERATORS[opKey] || args.operator;
    var occIdx = args.operatorIndex ? Number(args.operatorIndex) : 1;
    var seen = 0;
    var found = null;
    var i, ch;
    for (i = 1; i <= container.numProperties; i++) {
        ch = container.property(i);
        if (ch && (ch.matchName === targetMatch || ch.name === args.operator)) {
            seen++;
            if (seen === occIdx) {
                found = ch;
                break;
            }
        }
    }
    if (!found) throw new Error("Shape operator not found: " + args.operator);
    var applied = AEMCP_STUDIO.applyParamMap(found, args.params || {});
    return { index: found.propertyIndex, name: found.name, matchName: found.matchName, appliedParams: applied };
}, false);

AEMCP_STUDIO.registerOp("shape_explode_groups", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var srcLyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    var root = srcLyr.property("ADBE Root Vectors Group");
    if (!root) throw new Error("Layer '" + srcLyr.name + "' is not a ShapeLayer");

    var groupIndices = [];
    var groupNames = [];
    var i, ch;
    for (i = 1; i <= root.numProperties; i++) {
        ch = root.property(i);
        if (ch && ch.matchName === "ADBE Vector Group") {
            groupIndices.push(i);
            groupNames.push(ch.name);
        }
    }
    if (groupIndices.length === 0) {
        throw new Error("Shape layer '" + srcLyr.name + "' has no top-level Vector Groups to explode");
    }

    var prefix = args.namePrefix ? String(args.namePrefix) : "";
    var centerAnchor = (args.centerAnchor !== false);
    var keepOriginal = String(args.keepOriginal || "hide").toLowerCase();
    var created = [];
    var gIdx, targetIdx, dup, dupRoot, j, anchorInfo;

    /* Iterate in reverse so duplicated layers land in natural top-to-bottom visual order */
    for (gIdx = groupIndices.length - 1; gIdx >= 0; gIdx--) {
        targetIdx = groupIndices[gIdx];
        dup = srcLyr.duplicate();
        dup.name = prefix + groupNames[gIdx];
        dupRoot = dup.property("ADBE Root Vectors Group");
        for (j = dupRoot.numProperties; j >= 1; j--) {
            if (j !== targetIdx) {
                dupRoot.property(j).remove();
            }
        }
        anchorInfo = null;
        if (centerAnchor) {
            try {
                anchorInfo = AEMCP_STUDIO.centerLayerAnchor(dup, comp.time);
            } catch (eCenter) {}
        }
        created.unshift({
            id: dup.id,
            index: dup.index,
            name: dup.name,
            anchor: anchorInfo ? anchorInfo.anchor : null,
            position: anchorInfo ? anchorInfo.position : null
        });
    }

    if (keepOriginal === "delete") {
        srcLyr.remove();
    } else if (keepOriginal === "guide") {
        srcLyr.guideLayer = true;
    } else if (keepOriginal === "hide") {
        srcLyr.enabled = false;
    }

    return {
        explodedCount: created.length,
        keepOriginal: keepOriginal,
        layers: created
    };
}, false);

/* ---------------- Text Helpers & Ops ---------------- */

AEMCP_STUDIO.TEXT_ANIM_PROPS = {
    "anchor": "ADBE Text Anchor Point 3D",
    "position": "ADBE Text Position 3D",
    "scale": "ADBE Text Scale 3D",
    "skew": "ADBE Text Skew",
    "skewAxis": "ADBE Text Skew Axis",
    "rotation": "ADBE Text Rotation",
    "xRotation": "ADBE Text Rotation X",
    "yRotation": "ADBE Text Rotation Y",
    "opacity": "ADBE Text Opacity",
    "fillColor": "ADBE Text Fill Color",
    "fillOpacity": "ADBE Text Fill Opacity",
    "strokeColor": "ADBE Text Stroke Color",
    "strokeWidth": "ADBE Text Stroke Width",
    "tracking": "ADBE Text Tracking Amount",
    "blur": "ADBE Text Blur"
};

AEMCP_STUDIO.TEXT_SELECTORS = {
    "range": "ADBE Text Selector",
    "wiggly": "ADBE Text Wiggly Selector",
    "expression": "ADBE Text Expressible Selector"
};

AEMCP_STUDIO.selectorTypeLabel = function (matchName) {
    if (matchName === "ADBE Text Selector") return "range";
    if (matchName === "ADBE Text Wiggly Selector") return "wiggly";
    if (matchName === "ADBE Text Expressible Selector") return "expression";
    return matchName;
};

AEMCP_STUDIO.registerOp("text_get", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var lyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    var tdProp = lyr.property("ADBE Text Properties").property("ADBE Text Document");
    if (!tdProp) throw new Error("Layer '" + lyr.name + "' is not a TextLayer");
    var td = tdProp.value;
    var just = "left";
    if (td.justification === ParagraphJustification.CENTER_JUSTIFY) just = "center";
    else if (td.justification === ParagraphJustification.RIGHT_JUSTIFY) just = "right";
    return {
        id: lyr.id,
        name: lyr.name,
        text: td.text,
        font: td.font,
        fontSize: td.fontSize,
        applyFill: !!td.applyFill,
        fillColor: td.applyFill ? AEMCP_STUDIO.safeValue(td.fillColor) : null,
        applyStroke: !!td.applyStroke,
        strokeColor: td.applyStroke ? AEMCP_STUDIO.safeValue(td.strokeColor) : null,
        strokeWidth: td.strokeWidth,
        tracking: td.tracking,
        leading: td.leading,
        justification: just,
        allCaps: !!td.allCaps,
        smallCaps: !!td.smallCaps
    };
}, true);

AEMCP_STUDIO.registerOp("text_set", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var lyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    var tdProp = lyr.property("ADBE Text Properties").property("ADBE Text Document");
    if (!tdProp) throw new Error("Layer '" + lyr.name + "' is not a TextLayer");
    var td = tdProp.value;

    if (args.text !== undefined) td.text = String(args.text);
    if (args.font !== undefined) td.font = String(args.font);
    if (args.fontSize !== undefined) td.fontSize = Number(args.fontSize);
    if (args.applyFill !== undefined) td.applyFill = !!args.applyFill;
    if (args.fillColor !== undefined) {
        td.applyFill = true;
        td.fillColor = args.fillColor;
    }
    if (args.applyStroke !== undefined) td.applyStroke = !!args.applyStroke;
    if (args.strokeColor !== undefined) {
        td.applyStroke = true;
        td.strokeColor = args.strokeColor;
    }
    if (args.strokeWidth !== undefined) td.strokeWidth = Number(args.strokeWidth);
    if (args.strokeOverFill !== undefined) td.strokeOverFill = !!args.strokeOverFill;
    if (args.tracking !== undefined) td.tracking = Number(args.tracking);
    if (args.leading !== undefined) td.leading = Number(args.leading);
    if (args.baselineShift !== undefined) td.baselineShift = Number(args.baselineShift);
    if (args.allCaps !== undefined) td.allCaps = !!args.allCaps;
    if (args.smallCaps !== undefined) td.smallCaps = !!args.smallCaps;
    if (args.justification !== undefined) {
        var j = String(args.justification).toLowerCase();
        if (j === "center") td.justification = ParagraphJustification.CENTER_JUSTIFY;
        else if (j === "right") td.justification = ParagraphJustification.RIGHT_JUSTIFY;
        else td.justification = ParagraphJustification.LEFT_JUSTIFY;
    }

    tdProp.setValue(td);
    return { id: lyr.id, name: lyr.name, text: td.text, font: td.font, fontSize: td.fontSize };
}, false);

AEMCP_STUDIO.registerOp("text_axis_add", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var lyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    var tp = lyr.property("ADBE Text Properties");
    if (!tp) throw new Error("Layer '" + lyr.name + "' is not a TextLayer");
    var axes = tp.property("ADBE Text Variable Font Axes");
    if (!axes || typeof axes.addVariableFontAxis !== "function") {
        throw new Error("Variable font axes require AE 26.0+ and a variable font");
    }
    var prop = axes.addVariableFontAxis(String(args.tag));
    if (args.value !== undefined) prop.setValue(Number(args.value));
    return AEMCP_STUDIO.serializePropMeta(prop, true);
}, false);

AEMCP_STUDIO.registerOp("text_animator_list", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var lyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    var animsGroup = lyr.property("ADBE Text Properties").property("ADBE Text Animators");
    if (!animsGroup) throw new Error("Layer '" + lyr.name + "' is not a TextLayer");
    var animators = [];
    var i, an, sels, props, selList, propList, k, s, p;
    for (i = 1; i <= animsGroup.numProperties; i++) {
        an = animsGroup.property(i);
        sels = an.property("ADBE Text Selectors");
        props = an.property("ADBE Text Animator Properties");
        selList = [];
        propList = [];
        if (sels) {
            for (k = 1; k <= sels.numProperties; k++) {
                s = sels.property(k);
                selList.push({
                    index: k,
                    name: s.name,
                    matchName: s.matchName,
                    selectorType: AEMCP_STUDIO.selectorTypeLabel(s.matchName),
                    params: AEMCP_STUDIO.collectEffectParams(s, false, true)
                });
            }
        }
        if (props) {
            for (k = 1; k <= props.numProperties; k++) {
                p = props.property(k);
                propList.push(AEMCP_STUDIO.serializePropMeta(p, true));
            }
        }
        animators.push({
            index: i,
            name: an.name,
            selectors: selList,
            properties: propList
        });
    }
    return { layer: { id: lyr.id, name: lyr.name }, count: animators.length, animators: animators };
}, true);

AEMCP_STUDIO.configureSelector = function (selProp, selType, params) {
    if (!params || typeof params !== "object") return;
    if (selType === "expression" && params.expression !== undefined) {
        var amt = selProp.property("ADBE Text Expressible Amount");
        if (!amt) throw new Error("Expression selector missing ADBE Text Expressible Amount");
        amt.expression = String(params.expression);
    }
    var keys = AEMCP_STUDIO.objKeys(params);
    var i, k, pr;
    for (i = 0; i < keys.length; i++) {
        k = keys[i];
        if (k === "expression") continue;
        pr = AEMCP_STUDIO.stepProperty(selProp, k);
        if (!pr) {
            var adv = selProp.property("ADBE Text Range Advanced");
            if (adv) pr = AEMCP_STUDIO.stepProperty(adv, k);
        }
        if (!pr) throw new Error("Selector param not found: " + k);
        pr.setValue(params[k]);
    }
};

AEMCP_STUDIO.registerOp("text_animator_add", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var lyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    var animsGroup = lyr.property("ADBE Text Properties").property("ADBE Text Animators");
    if (!animsGroup) throw new Error("Layer '" + lyr.name + "' is not a TextLayer");

    var an = animsGroup.addProperty("ADBE Text Animator");
    if (args.name) an.name = String(args.name);

    var propsGroup = an.property("ADBE Text Animator Properties");
    var addedProps = [];
    if (args.properties && typeof args.properties === "object") {
        var keys = AEMCP_STUDIO.objKeys(args.properties);
        var i, k, mn, ap;
        for (i = 0; i < keys.length; i++) {
            k = keys[i];
            mn = AEMCP_STUDIO.TEXT_ANIM_PROPS[k] || k;
            ap = propsGroup.addProperty(mn);
            if (args.properties[k] !== undefined && args.properties[k] !== null) {
                ap.setValue(args.properties[k]);
            }
            addedProps.push({ key: k, name: ap.name, matchName: ap.matchName });
        }
    }

    var selType = String(args.selectorType || "range").toLowerCase();
    var selMatch = AEMCP_STUDIO.TEXT_SELECTORS[selType];
    if (!selMatch) {
        throw new Error("Unsupported selectorType '" + selType + "'. Use range, wiggly, or expression");
    }

    var selsGroup = an.property("ADBE Text Selectors");
    var selProp = null;
    if (selType === "range" && selsGroup.numProperties >= 1 && args.replaceDefaultSelector !== false) {
        selProp = selsGroup.property(1);
    } else {
        if (args.replaceDefaultSelector !== false) {
            while (selsGroup.numProperties > 0) selsGroup.property(1).remove();
        }
        selProp = selsGroup.addProperty(selMatch);
    }

    if (args.selectorParams) {
        AEMCP_STUDIO.configureSelector(selProp, selType, args.selectorParams);
    }

    return {
        animatorIndex: an.propertyIndex,
        name: an.name,
        selector: { index: selProp.propertyIndex, name: selProp.name, matchName: selProp.matchName, selectorType: selType },
        properties: addedProps
    };
}, false);

AEMCP_STUDIO.registerOp("text_selector_set", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var lyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    var animsGroup = lyr.property("ADBE Text Properties").property("ADBE Text Animators");
    var an = AEMCP_STUDIO.stepProperty(animsGroup, args.animator || 1);
    if (!an) throw new Error("Text animator not found: " + args.animator);
    var selsGroup = an.property("ADBE Text Selectors");
    var sel = AEMCP_STUDIO.stepProperty(selsGroup, args.selector || 1);
    if (!sel) throw new Error("Selector not found: " + args.selector);
    var selType = AEMCP_STUDIO.selectorTypeLabel(sel.matchName);
    AEMCP_STUDIO.configureSelector(sel, selType, args.params || {});
    return { animator: an.name, selector: sel.name, selectorType: selType };
}, false);

/* ---------------- Mask Helpers & Ops ---------------- */

AEMCP_STUDIO.parseMaskMode = function (name) {
    var s = String(name || "add").toLowerCase();
    if (s === "none") return MaskMode.NONE;
    if (s === "subtract") return MaskMode.SUBTRACT;
    if (s === "intersect") return MaskMode.INTERSECT;
    if (s === "lighten") return MaskMode.LIGHTEN;
    if (s === "darken") return MaskMode.DARKEN;
    if (s === "difference") return MaskMode.DIFFERENCE;
    return MaskMode.ADD;
};

AEMCP_STUDIO.findMaskOnLayer = function (lyr, ref) {
    var masks = lyr.property("ADBE Mask Parade");
    if (!masks) throw new Error("Layer does not support masks");
    var m = AEMCP_STUDIO.stepProperty(masks, ref || 1);
    if (!m) throw new Error("Mask not found: " + ref);
    return m;
};

AEMCP_STUDIO.registerOp("mask_list", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var lyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    var masks = lyr.property("ADBE Mask Parade");
    var list = [];
    var i, m, mp;
    if (masks) {
        for (i = 1; i <= masks.numProperties; i++) {
            m = masks.property(i);
            mp = m.property("ADBE Mask Shape");
            list.push({
                index: i,
                name: m.name,
                inverted: !!m.inverted,
                locked: !!m.locked,
                vertexCount: mp ? mp.value.vertices.length : 0,
                feather: AEMCP_STUDIO.safeValue(m.property("ADBE Mask Feather").value),
                opacity: AEMCP_STUDIO.safeValue(m.property("ADBE Mask Opacity").value),
                expansion: AEMCP_STUDIO.safeValue(m.property("ADBE Mask Offset").value)
            });
        }
    }
    return { layer: { id: lyr.id, name: lyr.name }, count: list.length, masks: list };
}, true);

AEMCP_STUDIO.registerOp("mask_add", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var lyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    var masks = lyr.property("ADBE Mask Parade");
    var m = masks.addProperty("ADBE Mask Atom");
    if (args.name) m.name = String(args.name);
    if (args.mode) m.maskMode = AEMCP_STUDIO.parseMaskMode(args.mode);
    if (args.inverted !== undefined) m.inverted = !!args.inverted;

    var w = (lyr.width && lyr.width > 0) ? lyr.width : comp.width;
    var h = (lyr.height && lyr.height > 0) ? lyr.height : comp.height;
    var shapeSpec = args.shape;
    if (!shapeSpec || shapeSpec === "rect") {
        shapeSpec = { preset: "rect", center: [w * 0.5, h * 0.5], size: [w, h] };
    } else if (shapeSpec === "ellipse") {
        shapeSpec = { preset: "ellipse", center: [w * 0.5, h * 0.5], size: [w, h] };
    }
    m.property("ADBE Mask Shape").setValue(AEMCP_STUDIO.buildShapeObj(shapeSpec));
    if (args.feather !== undefined) {
        var fv = AEMCP_STUDIO.isArray(args.feather) ? args.feather : [Number(args.feather), Number(args.feather)];
        m.property("ADBE Mask Feather").setValue(fv);
    }
    if (args.opacity !== undefined) m.property("ADBE Mask Opacity").setValue(Number(args.opacity));
    if (args.expansion !== undefined) m.property("ADBE Mask Offset").setValue(Number(args.expansion));

    return { index: m.propertyIndex, name: m.name };
}, false);

AEMCP_STUDIO.registerOp("mask_set", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var lyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    var m = AEMCP_STUDIO.findMaskOnLayer(lyr, args.mask);
    if (args.name !== undefined) m.name = String(args.name);
    if (args.mode !== undefined) m.maskMode = AEMCP_STUDIO.parseMaskMode(args.mode);
    if (args.inverted !== undefined) m.inverted = !!args.inverted;
    if (args.locked !== undefined) m.locked = !!args.locked;
    if (args.rotoBezier !== undefined) m.rotoBezier = !!args.rotoBezier;
    if (args.color !== undefined) m.color = args.color;
    if (args.feather !== undefined) {
        var fv = AEMCP_STUDIO.isArray(args.feather) ? args.feather : [Number(args.feather), Number(args.feather)];
        m.property("ADBE Mask Feather").setValue(fv);
    }
    if (args.opacity !== undefined) m.property("ADBE Mask Opacity").setValue(Number(args.opacity));
    if (args.expansion !== undefined) m.property("ADBE Mask Offset").setValue(Number(args.expansion));
    return { index: m.propertyIndex, name: m.name };
}, false);

AEMCP_STUDIO.registerOp("mask_path_get", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var lyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    var m = AEMCP_STUDIO.findMaskOnLayer(lyr, args.mask);
    var mp = m.property("ADBE Mask Shape");
    var sh = (args.atTime !== undefined && args.atTime !== null) ? mp.valueAtTime(Number(args.atTime), false) : mp.value;
    return {
        mask: m.name,
        vertices: sh.vertices,
        inTangents: sh.inTangents,
        outTangents: sh.outTangents,
        closed: !!sh.closed
    };
}, true);

AEMCP_STUDIO.registerOp("mask_path_set", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var lyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    var m = AEMCP_STUDIO.findMaskOnLayer(lyr, args.mask);
    var mp = m.property("ADBE Mask Shape");
    var sh = AEMCP_STUDIO.buildShapeObj(args.shape);
    if (args.atTime !== undefined && args.atTime !== null) {
        mp.setValueAtTime(Number(args.atTime), sh);
    } else {
        mp.setValue(sh);
    }
    return { mask: m.name, vertexCount: sh.vertices.length, closed: !!sh.closed };
}, false);

AEMCP_STUDIO.registerOp("mask_keyframes", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var lyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    var m = AEMCP_STUDIO.findMaskOnLayer(lyr, args.mask);
    var pKey = String(args.property || "path").toLowerCase();
    var prop;
    if (pKey === "path") prop = m.property("ADBE Mask Shape");
    else if (pKey === "feather") prop = m.property("ADBE Mask Feather");
    else if (pKey === "opacity") prop = m.property("ADBE Mask Opacity");
    else if (pKey === "expansion") prop = m.property("ADBE Mask Offset");
    else throw new Error("Unknown mask property: " + pKey);

    if (args.clearExisting !== false) {
        while (prop.numKeys > 0) prop.removeKey(1);
    }
    var i, item, val, k;
    for (i = 0; i < args.keys.length; i++) {
        item = args.keys[i];
        if (pKey === "path") {
            val = AEMCP_STUDIO.buildShapeObj(item.v);
        } else if (pKey === "feather" && !AEMCP_STUDIO.isArray(item.v)) {
            val = [Number(item.v), Number(item.v)];
        } else {
            val = item.v;
        }
        k = prop.addKey(Number(item.t));
        prop.setValueAtKey(k, val);
    }
    return { mask: m.name, property: pKey, numKeys: prop.numKeys };
}, false);

AEMCP_STUDIO.registerOp("mask_remove", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var lyr = AEMCP_STUDIO.findLayer(comp, args.layer);
    var m = AEMCP_STUDIO.findMaskOnLayer(lyr, args.mask);
    var name = m.name;
    m.remove();
    return { removed: name };
}, false);
