/* AE MCP Studio - effect.jsx (Strict ES3: Effect Metadata, Batch Set & Plugin Enum Probe) */

AEMCP_STUDIO.findEffectOnLayer = function (layer, ref) {
    var parade = layer.property("ADBE Effect Parade");
    if (!parade) throw new Error("Layer does not support effects");
    if (ref === undefined || ref === null || ref === "") {
        throw new Error("Effect reference is required");
    }
    var fx = AEMCP_STUDIO.stepProperty(parade, ref);
    if (!fx) throw new Error("Effect not found on layer '" + layer.name + "': " + ref);
    return fx;
};

AEMCP_STUDIO.collectEffectParams = function (fx, onlyEnabled, includeValues) {
    var params = [];
    var i, pr, meta;
    for (i = 1; i <= fx.numProperties; i++) {
        try {
            pr = fx.property(i);
            if (!pr) continue;
            if (onlyEnabled && !pr.enabled) continue;
            meta = AEMCP_STUDIO.serializePropMeta(pr, includeValues !== false);
        } catch (eMeta) {
            if (onlyEnabled) continue;
            meta = { index: i, metadataError: String((eMeta && eMeta.message) || eMeta) };
        }
        params.push(meta);
    }
    return params;
};

AEMCP_STUDIO.registerOp("effect_list", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var layer = AEMCP_STUDIO.findLayer(comp, args.layer);
    var parade = layer.property("ADBE Effect Parade");
    var includeParams = (args.includeParams !== false);
    var onlyEnabled = !!args.onlyEnabled;
    var includeValues = (args.includeValues !== false);

    var effects = [];
    var i, fx, item;
    if (parade) {
        for (i = 1; i <= parade.numProperties; i++) {
            fx = parade.property(i);
            item = {
                index: i,
                name: fx.name,
                matchName: fx.matchName,
                enabled: !!fx.enabled,
                numProperties: fx.numProperties
            };
            if (includeParams) {
                item.params = AEMCP_STUDIO.collectEffectParams(fx, onlyEnabled, includeValues);
            }
            effects.push(item);
        }
    }
    return {
        comp: { id: comp.id, name: comp.name },
        layer: { id: layer.id, index: layer.index, name: layer.name },
        count: effects.length,
        effects: effects
    };
}, true);

AEMCP_STUDIO.guardEffectCreation = function (match, allow) {
    if (AEMCP_STUDIO.isGuiHazardEffect(match) && allow !== true) {
        throw new Error("GUI_HAZARD_EFFECT: '" + match + "' may hang After Effects in the GUI. " +
            "Use a headless workflow. See docs/GUIDE.zh-CN.md.");
    }
};

AEMCP_STUDIO.addConfiguredEffect = function (parade, match, configure) {
    return AEMCP_STUDIO.withNewItem(function () {
        if (AEMCP_STUDIO.isBuiltinEffect(match)) return parade.addProperty(match);
        /* Third-party effects may need to show licensing UI when added. */
        return AEMCP_STUDIO.withDialogsUnsuppressed(function () { return parade.addProperty(match); });
    }, configure, function () { return parade.numProperties; });
};

AEMCP_STUDIO.registerOp("effect_add", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var layer = AEMCP_STUDIO.findLayer(comp, args.layer);
    if (!args || !args.effect) {
        throw new Error("effect_add requires 'effect' (matchName or display name)");
    }
    var parade = layer.property("ADBE Effect Parade");
    if (!parade) throw new Error("Layer does not have an Effect Parade");
    var effRef = String(args.effect);
    AEMCP_STUDIO.guardEffectCreation(effRef, args.allowHazard);
    if (!parade.canAddProperty(effRef)) {
        throw new Error("Cannot add effect '" + args.effect + "' to layer '" + layer.name + "'");
    }
    return AEMCP_STUDIO.addConfiguredEffect(parade, effRef, function (fx) {
        if (args.name) fx.name = String(args.name);
        var res = {
            index: fx.propertyIndex,
            name: fx.name,
            matchName: fx.matchName,
            enabled: !!fx.enabled,
            numProperties: fx.numProperties
        };
        if (args.includeParams) {
            res.params = AEMCP_STUDIO.collectEffectParams(fx, false, true);
        }
        return res;
    });
}, false);

/* Only suggest a correction after a failed literal lookup. Never retry a write. */
AEMCP_STUDIO.effectParamFailure = function (fx, key, pr, err, written) {
    var row = { key: key, ok: false, error: String((err && err.message) || err) };
    var quote = key.charAt(0), candidate, found, meta;
    if (!pr) {
        row.hint = "Use ae_effect(list) on this layer and copy the parameter matchName or #index.";
        if (pr === null && key.length > 2 && (quote === '"' || quote === "'") && key.charAt(key.length - 1) === quote) {
            candidate = key.substring(1, key.length - 1);
            try {
                found = AEMCP_STUDIO.stepProperty(fx, candidate);
                if (found && (found.matchName === candidate || found.name === candidate)) {
                    row.suggestedKey = candidate;
                    row.hint = "Remove the extra quotes inside the key. The parameter is '" + candidate + "'.";
                }
            } catch (eLookup) {}
        }
        return row;
    }
    row.hint = "Check the parameter type, range and enabled state with ae_effect(list).";
    try {
        meta = AEMCP_STUDIO.serializePropMeta(pr, false, true);
        row.parameter = meta;
        if (meta.propertyType !== "PROPERTY" || meta.valueType === "NO_VALUE" || meta.valueType === "CUSTOM_VALUE") {
            row.hint = "This control cannot be set directly. Inspect scriptable parameters with ae_effect(list).";
        } else if (meta.valueType === "SHAPE" || meta.valueType === "TEXT_DOCUMENT" || meta.valueType === "MARKER") {
            row.hint = "This type requires a native AE object. A plain JSON value cannot represent it directly.";
        } else if (meta.numKeys > 0) {
            row.hint = "This parameter has keys. Use ae_keyframe(edit) or ae_keyframe(set) with clearExisting=false.";
        } else if (meta.enabled === false) {
            row.hint = "This parameter is disabled. Check the effect mode and its dependent controls.";
        } else if (meta.valueType === "TwoD" || meta.valueType === "TwoD_SPATIAL") {
            row.hint = "Supply two numbers as [x, y] and check the effect's allowed range.";
        } else if (meta.valueType === "ThreeD" || meta.valueType === "ThreeD_SPATIAL") {
            row.hint = "Supply three numbers as [x, y, z] and check the effect's allowed range.";
        } else if (meta.valueType === "COLOR") {
            row.hint = "Supply an RGBA array of four numbers, e.g. [1, 0, 0, 1].";
        } else if (meta.valueType === "OneD") {
            row.hint = "Supply a number within the reported bounds. Check dropdown options with ae_effect(list).";
        }
    } catch (eMeta) {}
    if (written) row.hint = "setValue completed but readback failed. Inspect the effect before retrying.";
    return row;
};

AEMCP_STUDIO.registerOp("effect_set", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var layer = AEMCP_STUDIO.findLayer(comp, args.layer);
    var fx = AEMCP_STUDIO.findEffectOnLayer(layer, args.effect);
    if (args.params !== undefined && (!args.params || typeof args.params !== "object" || AEMCP_STUDIO.isArray(args.params))) {
        throw new Error("effect_set requires a parameter map");
    }
    var written = [], failed = 0;
    var field;
    try {
        if (args.enabled !== undefined) {
            field = "enabled";
            fx.enabled = !!args.enabled;
            written.push(field);
        }
        if (args.name !== undefined) {
            field = "name";
            fx.name = String(args.name);
            written.push(field);
        }
    } catch (eField) {
        var failure = new Error("effect_set " + field + " failed: " + String(eField) + ". Inspect the effect before retrying.");
        failure.details = { status: "unknown", failedField: field, written: written, paramsAttempted: false };
        throw failure;
    }
    var results = [], firstFailure, uncertain = false;
    if (args.params && typeof args.params === "object") {
        var keys = AEMCP_STUDIO.objKeys(args.params);
        var i, k, val, pr, row, phase;
        for (i = 0; i < keys.length; i++) {
            k = keys[i];
            val = args.params[k];
            /* A thrown lookup leaves undefined; only a completed miss (null) can suggest a spelling. */
            pr = undefined;
            phase = "lookup";
            try {
                pr = AEMCP_STUDIO.stepProperty(fx, k);
                if (!pr) {
                    throw new Error("Parameter not found in effect '" + fx.name + "'");
                }
                if (!AEMCP_STUDIO.isWritableProp(pr)) {
                    throw new Error("Parameter '" + pr.name + "' cannot be set directly");
                }
                phase = "write";
                pr.setValue(val);
                phase = "readback";
                written.push("params." + k);
                results.push({
                    key: k,
                    name: pr.name,
                    matchName: pr.matchName,
                    ok: true,
                    value: AEMCP_STUDIO.safeValue(pr.value)
                });
            } catch (eParam) {
                failed++;
                row = AEMCP_STUDIO.effectParamFailure(fx, k, pr, eParam, phase === "readback");
                row.phase = phase;
                if (phase === "write") uncertain = true;
                if (!firstFailure) firstFailure = row;
                results.push(row);
            }
        }
    }
    var report = {
        effect: { index: fx.propertyIndex, name: fx.name, matchName: fx.matchName, enabled: !!fx.enabled },
        results: results
    };
    if (failed) {
        report.ok = false;
        report.comp = { id: comp.id, name: comp.name };
        report.layer = { id: layer.id, index: layer.index, name: layer.name };
        report.status = uncertain ? "unknown" : (written.length ? "partial" : "failed");
        report.code = "EFFECT_SET_FAILED";
        report.message = "Effect '" + fx.name + "', key '" + firstFailure.key + "': " + firstFailure.error +
            (/[.!?]$/.test(firstFailure.error) ? " " : ". ") + firstFailure.hint;
        if (uncertain) report.message += " Write outcome uncertain. Read back affected parameters before retrying.";
        report.written = written;
        report.failed = failed;
    }
    return report;
}, false);

AEMCP_STUDIO.registerOp("effect_remove", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var layer = AEMCP_STUDIO.findLayer(comp, args.layer);
    var fx = AEMCP_STUDIO.findEffectOnLayer(layer, args.effect);
    var removed = { index: fx.propertyIndex, name: fx.name, matchName: fx.matchName };
    fx.remove();
    return { removed: removed };
}, false);

AEMCP_STUDIO.registerOp("effect_reorder", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var layer = AEMCP_STUDIO.findLayer(comp, args.layer);
    var fx = AEMCP_STUDIO.findEffectOnLayer(layer, args.effect);
    if (args.toIndex === undefined || args.toIndex === null) {
        throw new Error("effect_reorder requires 'toIndex' (1-based)");
    }
    fx.moveTo(Number(args.toIndex));
    return { index: fx.propertyIndex, name: fx.name, matchName: fx.matchName };
}, false);

AEMCP_STUDIO.registerOp("effect_copy", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var fromLayer = AEMCP_STUDIO.findLayer(comp, args.layer);
    var toLayer = args.toLayer ? AEMCP_STUDIO.findLayer(comp, args.toLayer) : fromLayer;
    var srcFx = AEMCP_STUDIO.findEffectOnLayer(fromLayer, args.effect);
    var match = srcFx.matchName;
    AEMCP_STUDIO.guardEffectCreation(match, args.allowHazard);
    var dstParade = toLayer.property("ADBE Effect Parade");
    if (!dstParade || !dstParade.canAddProperty(match)) {
        throw new Error("Target layer cannot accept effect: " + match);
    }
    // Adding to an indexed group can invalidate all previous child handles.
    var name = srcFx.name, enabled = srcFx.enabled, params = [];
    var i, sp;
    for (i = 1; i <= srcFx.numProperties; i++) {
        sp = srcFx.property(i);
        if (!AEMCP_STUDIO.isWritableProp(sp) || sp.numKeys !== 0) continue;
        params.push({ index: i, match: sp.matchName, value: sp.value });
    }
    return AEMCP_STUDIO.addConfiguredEffect(dstParade, match, function (dstFx) {
        dstFx.name = name;
        var j, param, dp, value;
        for (j = 0; j < params.length; j++) {
            param = params[j];
            dp = dstFx.property(param.index);
            if (!AEMCP_STUDIO.isWritableProp(dp) || dp.matchName !== param.match) {
                throw new Error("Cannot match effect parameter at index " + param.index);
            }
            // Skip unchanged native defaults, including controls disabled by the current mode.
            value = param.value;
            if (value === dp.value || (AEMCP_STUDIO.isArray(value) && JSON.stringify(value) === JSON.stringify(dp.value))) continue;
            try { dp.setValue(value); }
            catch (eCopy) {
                throw new Error("Cannot copy effect parameter " + param.index + " (" + param.match + "): " + String(eCopy.message || eCopy));
            }
        }
        dstFx.enabled = enabled;
        return {
            fromLayer: { id: fromLayer.id, name: fromLayer.name },
            toLayer: { id: toLayer.id, name: toLayer.name },
            effect: { index: dstFx.propertyIndex, name: dstFx.name, matchName: dstFx.matchName },
            copiedStaticParams: params.length
        };
    });
}, false);

AEMCP_STUDIO.registerOp("effect_probe_enum", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var layer = AEMCP_STUDIO.findLayer(comp, args.layer);
    var fx = AEMCP_STUDIO.findEffectOnLayer(layer, args.effect);
    var enumProp = AEMCP_STUDIO.stepProperty(fx, args.enumParam);
    if (!enumProp) {
        throw new Error("enumParam not found: " + args.enumParam);
    }

    var minV = (args.min !== undefined) ? Number(args.min) : (enumProp.hasMin ? enumProp.minValue : 1);
    var maxV = (args.max !== undefined) ? Number(args.max) : (enumProp.hasMax ? enumProp.maxValue : 10);
    if (maxV - minV > 30) {
        maxV = minV + 30;
    }

    var watchRefs = AEMCP_STUDIO.isArray(args.watchParams) ? args.watchParams : null;
    var watchProps = [];
    var i, wp;
    if (watchRefs) {
        for (i = 0; i < watchRefs.length; i++) {
            wp = AEMCP_STUDIO.stepProperty(fx, watchRefs[i]);
            if (wp) watchProps.push(wp);
        }
    } else {
        for (i = 1; i <= fx.numProperties; i++) {
            wp = fx.property(i);
            if (wp && wp !== enumProp && wp.propertyType === PropertyType.PROPERTY) {
                watchProps.push(wp);
            }
        }
    }

    var origVal = enumProp.value;
    var baselineEnabled = [];
    for (i = 0; i < watchProps.length; i++) {
        baselineEnabled.push(!!watchProps[i].enabled);
    }

    var probed = [];
    var v, rec, j, changedEnabled, vt;
    try {
        for (v = minV; v <= maxV; v++) {
            try {
                enumProp.setValue(v);
                changedEnabled = [];
                for (j = 0; j < watchProps.length; j++) {
                    if (!!watchProps[j].enabled !== baselineEnabled[j]) {
                        changedEnabled.push({
                            name: watchProps[j].name,
                            matchName: watchProps[j].matchName,
                            enabled: !!watchProps[j].enabled
                        });
                    }
                }
                vt = null;
                try {
                    if (typeof enumProp.valueText !== "undefined" && enumProp.valueText !== null) {
                        vt = String(enumProp.valueText);
                    }
                } catch (eVt) {}
                rec = {
                    tried: v,
                    actual: AEMCP_STUDIO.safeValue(enumProp.value),
                    valueText: vt,
                    enabledChanges: changedEnabled
                };
                probed.push(rec);
            } catch (eStep) {
                probed.push({
                    tried: v,
                    error: String(eStep.message || eStep)
                });
            }
        }
    } finally {
        try { enumProp.setValue(origVal); } catch (eRestore) {}
    }

    var propParams = null;
    try {
        if (typeof enumProp.propertyParameters !== "undefined" && enumProp.propertyParameters !== null) {
            propParams = AEMCP_STUDIO.safeValue(enumProp.propertyParameters);
        }
    } catch (ePp) {}

    return {
        effect: { index: fx.propertyIndex, name: fx.name, matchName: fx.matchName },
        enumParam: { name: enumProp.name, matchName: enumProp.matchName, originalValue: origVal, propertyParameters: propParams },
        probed: probed
    };
}, false);
