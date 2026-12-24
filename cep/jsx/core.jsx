/* AE MCP Studio - core.jsx (Strict ES3 Core Helpers, Addressing & evalUserCode) */

AEMCP_STUDIO.registerOp = function (name, fn, isReadOnly) {
    AEMCP_STUDIO.ops[name] = fn;
    if (isReadOnly) {
        AEMCP_STUDIO.readOnlyOps[name] = true;
    }
};

AEMCP_STUDIO.isArray = function (v) {
    return Object.prototype.toString.call(v) === "[object Array]";
};

AEMCP_STUDIO.trim = function (s) {
    return String(s).replace(/^\s+|\s+$/g, "");
};

AEMCP_STUDIO.objKeys = function (obj) {
    var out = [];
    var k;
    if (!obj || typeof obj !== "object") return out;
    for (k in obj) {
        if (obj.hasOwnProperty(k)) {
            out.push(k);
        }
    }
    return out;
};

AEMCP_STUDIO.normPath = function (p) {
    return String(p).replace(/\\/g, "/");
};

AEMCP_STUDIO.ensureParentFolder = function (fsPath) {
    var f = new File(fsPath);
    var parent = f.parent;
    if (parent && !parent.exists) {
        parent.create();
    }
    return f;
};

AEMCP_STUDIO.parseRefId = function (ref) {
    if (typeof ref === "number") return ref;
    var s = String(ref);
    if (s.indexOf("@id:") === 0) {
        var n = parseInt(s.substring(4), 10);
        return isNaN(n) ? null : n;
    }
    return null;
};

AEMCP_STUDIO.isAVItem = function (item) {
    return !!item && ((item instanceof FootageItem) || (item instanceof CompItem));
};

/*
 * Third-party plugins vs app.beginSuppressDialogs() (field note 2026-12-01):
 * the first GUI render of Deep Glow 2 / Red Giant Universe (and adding BCC / Sapphire)
 * while dialogs are suppressed hung AE's main thread forever; the same calls with
 * suppression lifted returned in ~100-300ms. Wrap such calls in withDialogsUnsuppressed.
 */
AEMCP_STUDIO.dialogsSuppressed = AEMCP_STUDIO.dialogsSuppressed || false;

AEMCP_STUDIO.isBuiltinEffect = function (matchName) {
    var mn = String(matchName);
    return /^(ADBE|CC |APC |Keylight|CINEMA 4D|Mettle|VISINF)/.test(mn);
};

/*
 * GUI hazard plugins (field notes 2026-12-01): every AE hang in the session involved
 * Red Giant Universe being loaded; the user reproduced the hang by adding Universe manually.
 * Deep Glow 2, BCC and Sapphire add/render fine in the GUI (script + manual).
 * Universe logs "asio async_connect error 10061" (local licensing service refused) on load.
 * Patterns cover matchNames and display names. Extend if another plugin proves hazardous.
 */
AEMCP_STUDIO.guiHazardPatterns = [/^Universe_/, /^RG_UNI_/, /^MX_UNI_/, /^uni\./i];

/*
 * Optional per-user override: <userData>/ae-mcp-studio/config.json
 *   Windows: %APPDATA%\ae-mcp-studio\config.json   macOS: ~/Library/Application Support/ae-mcp-studio/config.json
 *   { "guiHazardPatterns": ["^Universe_", "^RG_UNI_"] }   // [] disables the guard
 */
AEMCP_STUDIO.loadUserConfig = function () {
    var cfg = {};
    try {
        var f = new File(Folder.userData.fsName + "/ae-mcp-studio/config.json");
        if (f.exists) {
            f.encoding = "UTF-8";
            f.open("r");
            var txt = f.read();
            f.close();
            cfg = JSON.parse(txt) || {};
            cfg._path = f.fsName;
        }
    } catch (eCfg) {
        cfg = { _error: String(eCfg) };
    }
    return cfg;
};

(function () {
    var cfg = AEMCP_STUDIO.loadUserConfig();
    AEMCP_STUDIO.userConfig = cfg;
    if (cfg && AEMCP_STUDIO.isArray(cfg.guiHazardPatterns)) {
        var arr = [];
        for (var i = 0; i < cfg.guiHazardPatterns.length; i++) {
            try { arr.push(new RegExp(String(cfg.guiHazardPatterns[i]), "i")); } catch (eRe) {}
        }
        AEMCP_STUDIO.guiHazardPatterns = arr;
    }
})();

AEMCP_STUDIO.isGuiHazardEffect = function (nameOrMatch) {
    var s = String(nameOrMatch);
    for (var i = 0; i < AEMCP_STUDIO.guiHazardPatterns.length; i++) {
        if (AEMCP_STUDIO.guiHazardPatterns[i].test(s)) return true;
    }
    return false;
};

AEMCP_STUDIO.withDialogsUnsuppressed = function (fn) {
    var lifted = false;
    if (AEMCP_STUDIO.dialogsSuppressed) {
        try {
            app.endSuppressDialogs(false);
            lifted = true;
            AEMCP_STUDIO.dialogsSuppressed = false;
        } catch (eEnd) {}
    }
    try {
        return fn();
    } finally {
        if (lifted) {
            try {
                app.beginSuppressDialogs();
                AEMCP_STUDIO.dialogsSuppressed = true;
            } catch (eBegin) {}
        }
    }
};

/* Never look up a failed addition by name or index: both can identify an
 * older sibling. Only the handle returned by this add is eligible for removal. */
AEMCP_STUDIO.withNewItem = function (add, configure, count, afterRemove) {
    var item, info, err, before;
    if (count) {
        try { before = count(); } catch (eCount) {}
    }
    try {
        item = add();
        if (!item) throw new Error("AE returned no reference for the new item");
        return configure(item);
    } catch (cause) {
        info = { recovery: "incomplete" };
        if (item) {
            try { info.name = item.name; } catch (eName) {}
            try { info.index = item.propertyIndex || item.index; } catch (eIndex) {}
            try {
                item.remove();
                if (afterRemove) afterRemove();
                info.recovery = "restored";
            } catch (eRemove) { info.cleanupError = String(eRemove); }
        } else if (before !== undefined) {
            try { if (count() === before) info.recovery = "unchanged"; } catch (eCheck) {}
        }
        var msg = cause && cause.message ? cause.message : String(cause);
        var separator = /[.!?]$/.test(msg) ? " " : ". ";
        if (info.recovery === "restored") msg += separator + "Removed the new item.";
        if (info.recovery === "incomplete") msg += separator + "Addition uncertain. Inspect the target before retrying.";
        err = new Error(msg);
        err.details = info;
        throw err;
    }
};

AEMCP_STUDIO.findComp = function (ref) {
    var i, item;
    if (ref === undefined || ref === null || ref === "") {
        var act = app.project.activeItem;
        if (act && (act instanceof CompItem)) {
            return act;
        }
        throw new Error("No active composition and no 'comp' specified");
    }
    var refId = AEMCP_STUDIO.parseRefId(ref);
    if (refId !== null) {
        if (typeof app.project.itemByID === "function") {
            item = app.project.itemByID(refId);
            if (item && (item instanceof CompItem)) return item;
        }
        for (i = 1; i <= app.project.numItems; i++) {
            item = app.project.item(i);
            if ((item instanceof CompItem) && item.id === refId) return item;
        }
        throw new Error("Composition not found with id: " + refId);
    }
    var nameStr = String(ref);
    for (i = 1; i <= app.project.numItems; i++) {
        item = app.project.item(i);
        if ((item instanceof CompItem) && item.name === nameStr) {
            return item;
        }
    }
    throw new Error("Composition not found: " + nameStr);
};

AEMCP_STUDIO.findLayer = function (comp, ref) {
    var i, lyr;
    if (ref === undefined || ref === null || ref === "") {
        throw new Error("Layer reference is required");
    }
    if (typeof ref === "number") {
        if (ref >= 1 && ref <= comp.numLayers) {
            return comp.layer(ref);
        }
        throw new Error("Layer index out of range: " + ref + " (numLayers=" + comp.numLayers + ")");
    }
    var s = String(ref);
    if (s.indexOf("@id:") === 0) {
        var lid = parseInt(s.substring(4), 10);
        if (!isNaN(lid)) {
            if (typeof app.project.layerByID === "function") {
                lyr = app.project.layerByID(lid);
                if (lyr && lyr.containingComp === comp) return lyr;
            }
            for (i = 1; i <= comp.numLayers; i++) {
                lyr = comp.layer(i);
                if (lyr.id === lid) return lyr;
            }
        }
        throw new Error("Layer not found in comp '" + comp.name + "' with id: " + s);
    }
    if (/^\d+$/.test(s)) {
        var idx = parseInt(s, 10);
        if (idx >= 1 && idx <= comp.numLayers) {
            return comp.layer(idx);
        }
    }
    for (i = 1; i <= comp.numLayers; i++) {
        lyr = comp.layer(i);
        if (lyr.name === s) return lyr;
    }
    throw new Error("Layer not found in comp '" + comp.name + "': " + s);
};

AEMCP_STUDIO.PROP_ALIASES = {
    "anchor": ["ADBE Transform Group", "ADBE Anchor Point"],
    "anchorPoint": ["ADBE Transform Group", "ADBE Anchor Point"],
    "position": ["ADBE Transform Group", "ADBE Position"],
    "xPosition": ["ADBE Transform Group", "ADBE Position_0"],
    "yPosition": ["ADBE Transform Group", "ADBE Position_1"],
    "zPosition": ["ADBE Transform Group", "ADBE Position_2"],
    "scale": ["ADBE Transform Group", "ADBE Scale"],
    "orientation": ["ADBE Transform Group", "ADBE Orientation"],
    "xRotation": ["ADBE Transform Group", "ADBE Rotate X"],
    "yRotation": ["ADBE Transform Group", "ADBE Rotate Y"],
    "zRotation": ["ADBE Transform Group", "ADBE Rotate Z"],
    "rotation": ["ADBE Transform Group", "ADBE Rotate Z"],
    "opacity": ["ADBE Transform Group", "ADBE Opacity"],
    "sourceText": ["ADBE Text Properties", "ADBE Text Document"],
    "timeRemap": ["ADBE Time Remapping"],
    "audioLevels": ["ADBE Audio Group", "ADBE Audio Levels"],
    "cameraZoom": ["ADBE Camera Options Group", "ADBE Camera Zoom"],
    "focusDistance": ["ADBE Camera Options Group", "ADBE Camera Focus Distance"],
    "aperture": ["ADBE Camera Options Group", "ADBE Camera Aperture"],
    "blurLevel": ["ADBE Camera Options Group", "ADBE Camera Blur Level"],
    "lightIntensity": ["ADBE Light Options Group", "ADBE Light Intensity"],
    "lightColor": ["ADBE Light Options Group", "ADBE Light Color"]
};

/* Property addressing contract: see docs/PROPERTY-PATHS.md. ES3 only. */
AEMCP_STUDIO.stepProperty = function (group, seg) {
    var key = seg;
    var candidate, count, index;
    if (!group) return null;
    if (typeof key === "string" && /^#[0-9]+$/.test(key)) key = Number(key.substring(1));
    if (typeof key === "number") {
        if (!isFinite(key) || key < 1 || Math.floor(key) !== key) return null;
    } else if (typeof key !== "string" || key.length === 0) {
        return null;
    }
    // Native lookup includes layer groups not exposed by numProperties.
    try {
        candidate = group.property(key);
    } catch (directError) {
        candidate = null;
    }
    if (candidate) return candidate;
    if (typeof key === "number") return null;
    try {
        count = group.numProperties;
        // Preserve first indexed exact match when native name lookup returns null.
        for (index = 1; index <= count; index++) {
            candidate = group.property(index);
            if (candidate && (candidate.matchName === key || candidate.name === key)) return candidate;
        }
    } catch (hostError) {
        throw new Error("Property lookup failed for '" + seg + "': " + hostError.toString());
    }
    return null;
};

// Suggestions describe verified children only. Never redirect a failed write.
AEMCP_STUDIO.propertyHint = function (parent, key, atLayer) {
    try {
        if (atLayer && key === "ADBE Opacity") {
            var transform = AEMCP_STUDIO.stepProperty(parent, "ADBE Transform Group");
            if (AEMCP_STUDIO.stepProperty(transform, key)) {
                return "Use 'opacity' or 'ADBE Transform Group.ADBE Opacity'.";
            }
        }
        if ((key === "width" || key === "strokeWidth") &&
                (parent.matchName === "ADBE Vector Graphic - Stroke" || parent.matchName === "ADBE Vector Graphic - G-Stroke") &&
                AEMCP_STUDIO.stepProperty(parent, "ADBE Vector Stroke Width")) {
            return "Use 'ADBE Vector Stroke Width' under this stroke.";
        }
    } catch (ignored) {}
    return "Use ae_property(tree) to find the child's exact matchName or index under this parent.";
};

AEMCP_STUDIO.resolveProperty = function (layer, ref) {
    if (!layer) throw new Error("resolveProperty requires a layer");
    var steps, aliasName, cursor, offset;
    if (AEMCP_STUDIO.isArray(ref)) {
        steps = ref.slice(0);
    } else {
        if (typeof ref !== "string" || ref.length === 0) throw new Error("Property reference is required");
        steps = null;
        // Enumerate own aliases to avoid Object.prototype names becoming paths.
        for (aliasName in AEMCP_STUDIO.PROP_ALIASES) {
            if (AEMCP_STUDIO.PROP_ALIASES.hasOwnProperty(aliasName) && aliasName === ref) {
                steps = AEMCP_STUDIO.PROP_ALIASES[aliasName].slice(0);
                break;
            }
        }
        if (!steps) {
            steps = ref.split(".");
            if (steps.length > 1 && steps[0] === "Effects") steps[0] = "ADBE Effect Parade";
        }
    }
    // An empty array retains the existing root-selection behavior.
    cursor = layer;
    for (offset = 0; offset < steps.length; offset++) {
        var child = AEMCP_STUDIO.stepProperty(cursor, steps[offset]);
        if (!child) {
            throw new Error("Property path broke at segment " + (offset + 1) + " ('" + steps[offset] + "')" +
                " on layer '" + layer.name + "', path " + JSON.stringify(ref) + ", parent '" + cursor.name +
                "' (" + cursor.matchName + "). " + AEMCP_STUDIO.propertyHint(cursor, steps[offset], offset === 0));
        }
        cursor = child;
    }
    return cursor;
};

AEMCP_STUDIO.propValueTypeName = function (pvt) {
    if (typeof PropertyValueType === "undefined") return String(pvt);
    if (pvt === PropertyValueType.NO_VALUE) return "NO_VALUE";
    if (pvt === PropertyValueType.ThreeD_SPATIAL) return "ThreeD_SPATIAL";
    if (pvt === PropertyValueType.ThreeD) return "ThreeD";
    if (pvt === PropertyValueType.TwoD_SPATIAL) return "TwoD_SPATIAL";
    if (pvt === PropertyValueType.TwoD) return "TwoD";
    if (pvt === PropertyValueType.OneD) return "OneD";
    if (pvt === PropertyValueType.COLOR) return "COLOR";
    if (pvt === PropertyValueType.CUSTOM_VALUE) return "CUSTOM_VALUE";
    if (pvt === PropertyValueType.MARKER) return "MARKER";
    if (pvt === PropertyValueType.LAYER_INDEX) return "LAYER_INDEX";
    if (pvt === PropertyValueType.MASK_INDEX) return "MASK_INDEX";
    if (pvt === PropertyValueType.SHAPE) return "SHAPE";
    if (pvt === PropertyValueType.TEXT_DOCUMENT) return "TEXT_DOCUMENT";
    return String(pvt);
};

AEMCP_STUDIO.safeValue = function (val, depth) {
    if (val === null || val === undefined) return null;
    var d = depth || 0;
    var t = typeof val;
    if (t === "number" || t === "boolean" || t === "string") return val;
    if (d > 6) return "[MaxDepth]";
    if (AEMCP_STUDIO.isArray(val)) {
        var out = [];
        var i;
        for (i = 0; i < val.length; i++) {
            out.push(AEMCP_STUDIO.safeValue(val[i], d + 1));
        }
        return out;
    }
    if (typeof TextDocument !== "undefined" && (val instanceof TextDocument)) {
        return {
            text: val.text,
            font: val.font,
            fontSize: val.fontSize
        };
    }
    if (t === "object") {
        /* Plain JS objects (hasOwnProperty enumerable keys) serialize recursively; host objects fall back to String */
        try {
            var ks = AEMCP_STUDIO.objKeys(val);
            if (ks.length > 0 && val.constructor === Object) {
                var objOut = {};
                var j;
                for (j = 0; j < ks.length; j++) {
                    objOut[ks[j]] = AEMCP_STUDIO.safeValue(val[ks[j]], d + 1);
                }
                return objOut;
            }
            if (ks.length === 0 && val.constructor === Object) {
                return {};
            }
        } catch (eObj) {}
    }
    try {
        return String(val);
    } catch (e) {
        return "[Unserializable]";
    }
};

AEMCP_STUDIO.propTypeName = function (pt) {
    if (pt === PropertyType.PROPERTY) return "PROPERTY";
    if (pt === PropertyType.INDEXED_GROUP) return "INDEXED_GROUP";
    return "NAMED_GROUP";
};

AEMCP_STUDIO.isWritableProp = function (prop) {
    return !!(
        prop &&
        prop.propertyType === PropertyType.PROPERTY &&
        prop.propertyValueType !== PropertyValueType.NO_VALUE &&
        prop.propertyValueType !== PropertyValueType.CUSTOM_VALUE
    );
};

AEMCP_STUDIO.serializePropMeta = function (prop, includeValue, basicOnly) {
    var type = prop.propertyType;
    var out = {
        index: prop.propertyIndex,
        name: prop.name,
        matchName: prop.matchName,
        propertyType: AEMCP_STUDIO.propTypeName(type)
    };
    /* Some plug-ins expose a control but throw on individual metadata getters. */
    try { out.enabled = !!prop.enabled; } catch (eEnabled) { out.enabled = null; }
    if (type !== PropertyType.PROPERTY) {
        try { out.numProperties = prop.numProperties; } catch (eCount) {}
        return out;
    }

    try {
        out.valueType = AEMCP_STUDIO.propValueTypeName(prop.propertyValueType);
        out.canSetValue = AEMCP_STUDIO.isWritableProp(prop);
    } catch (eType) {
        out.metadataError = String((eType && eType.message) || eType);
    }
    try { out.canVaryOverTime = !!prop.canVaryOverTime; } catch (eVary) {}
    try { out.isTimeVarying = !!prop.isTimeVarying; } catch (eTime) {}
    try { out.numKeys = prop.numKeys || 0; } catch (eKeys) {}
    try { out.canSetExpression = !!prop.canSetExpression; } catch (eCanExpr) {}

    try { if (prop.hasMin) out.minValue = prop.minValue; } catch (eMin) {}
    try { if (prop.hasMax) out.maxValue = prop.maxValue; } catch (eMax) {}

    /* A failed write needs the target and constraints, not expression source or a fresh value read. */
    if (basicOnly) return out;
    if (out.canSetExpression) {
        try {
            out.expressionEnabled = !!prop.expressionEnabled;
            out.expression = prop.expression || "";
            if (prop.expressionError) out.expressionError = prop.expressionError;
        } catch (eExpr) {}
    }

    /* AE 26.0+ dropdown parameters & display text */
    try {
        if (typeof prop.propertyParameters !== "undefined" && prop.propertyParameters !== null) {
            out.propertyParameters = AEMCP_STUDIO.safeValue(prop.propertyParameters);
        }
    } catch (eParams) {}
    try {
        if (typeof prop.valueText !== "undefined" && prop.valueText !== null) {
            out.valueText = String(prop.valueText);
        }
    } catch (eVt) {}

    if (includeValue !== false && out.valueType && out.valueType !== "NO_VALUE") {
        try {
            out.value = AEMCP_STUDIO.safeValue(prop.value);
        } catch (eVal) {
            out.valueError = String((eVal && eVal.message) || eVal);
        }
    }
    return out;
};

AEMCP_STUDIO.layerTypeName = function (lyr) {
    if (lyr instanceof CameraLayer) return "Camera";
    if (lyr instanceof LightLayer) return "Light";
    if (lyr instanceof TextLayer) return "Text";
    if (lyr instanceof ShapeLayer) return "Shape";
    if (lyr.nullLayer) return "Null";
    if (lyr.adjustmentLayer) return "Adjustment";
    if (lyr instanceof AVLayer) {
        if (lyr.source && (lyr.source instanceof CompItem)) return "Precomp";
        if (lyr.source && (lyr.source instanceof FootageItem) && (lyr.source.mainSource instanceof SolidSource)) return "Solid";
        return "AV";
    }
    return "Layer";
};

AEMCP_STUDIO.evalUserCode = function (code) {
    if (!code || !AEMCP_STUDIO.trim(code)) {
        throw new Error("evalUserCode requires non-empty ExtendScript code");
    }
    var logs = [];
    var ctx = {
        project: app.project,
        findComp: AEMCP_STUDIO.findComp,
        findLayer: AEMCP_STUDIO.findLayer,
        resolveProp: AEMCP_STUDIO.resolveProperty,
        safeValue: AEMCP_STUDIO.safeValue,
        log: function () {
            var parts = [];
            var i;
            for (i = 0; i < arguments.length; i++) {
                parts.push(typeof arguments[i] === "string" ? arguments[i] : JSON.stringify(AEMCP_STUDIO.safeValue(arguments[i])));
            }
            logs.push(parts.join(" "));
        }
    };
    try {
        ctx.comp = (app.project && app.project.activeItem instanceof CompItem) ? app.project.activeItem : null;
    } catch (eComp) {
        ctx.comp = null;
    }

    var header = "var project=ctx.project,comp=ctx.comp,findComp=ctx.findComp,findLayer=ctx.findLayer,resolveProp=ctx.resolveProp,log=ctx.log;\n";
    function evalFailure(err, phase) {
        // AE can report the invoking .jsx file even for an error in the dynamic body.
        // A helper's own source must never be indexed into the caller's code.
        var source = err && err.source ? String(err.source) : "";
        var file = err && err.fileName ? String(err.fileName) : "";
        var ownSource = source ? /^function anonymous\(ctx\)/.test(source) &&
            source.indexOf(header.substring(0, header.length - 1)) !== -1 : (!file || /^[0-9]+$/.test(file));
        var lines = String(code).split(/\r\n|\r|\n/);
        var line = Number(err && err.line) - 2; // anonymous function declaration + injected header
        var mapped = ownSource && line >= 1 && line <= lines.length && line === Math.floor(line);
        return {
            name: err && err.name ? String(err.name) : "Error",
            message: err && err.message ? String(err.message) : String(err),
            phase: phase,
            hint: phase === "syntax" ? "Body did not run. Check ES3 syntax (var and function)." :
                "Changes may already exist. Inspect the affected objects before retrying.",
            line: mapped ? line : null,
            _sourceLine: mapped ? lines[line - 1] : null,
            fileName: ownSource ? null : file
        };
    }
    var fn;
    try {
        fn = new Function("ctx", header + String(code));
    } catch (syntaxErr) {
        throw evalFailure(syntaxErr, "syntax");
    }

    try {
        var result = fn(ctx);
        return {
            result: AEMCP_STUDIO.safeValue(result),
            logs: logs
        };
    } catch (runErr) {
        throw evalFailure(runErr, "runtime");
    }
};
