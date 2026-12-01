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
        pr = fx.property(i);
        if (!pr) continue;
        if (onlyEnabled && !pr.enabled) continue;
        meta = AEMCP_STUDIO.serializePropMeta(pr, includeValues !== false);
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

AEMCP_STUDIO.registerOp("effect_add", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var layer = AEMCP_STUDIO.findLayer(comp, args.layer);
    if (!args || !args.effect) {
        throw new Error("effect_add requires 'effect' (matchName or display name)");
    }
    var parade = layer.property("ADBE Effect Parade");
    if (!parade) throw new Error("Layer does not have an Effect Parade");
    if (!parade.canAddProperty(String(args.effect))) {
        throw new Error("Cannot add effect '" + args.effect + "' to layer '" + layer.name + "'");
    }
    var effRef = String(args.effect);
    if (AEMCP_STUDIO.isGuiHazardEffect(effRef) && args.allowHazard !== true) {
        throw new Error("GUI_HAZARD_EFFECT: '" + effRef + "' (Red Giant Universe) hung After Effects when added or rendered in the GUI on this machine. " +
            "Apply it headless instead (close AE, run AfterFX.com -noui -r <script.jsx>, see docs/handoff/2026-12-01-third-party-render-hang.md), or pass allowHazard:true at your own risk.");
    }
    var fx;
    if (AEMCP_STUDIO.isBuiltinEffect(effRef)) {
        fx = parade.addProperty(effRef);
    } else {
        /* third-party (or display-name) effects may run licensing UI on add: never under suppressed dialogs */
        fx = AEMCP_STUDIO.withDialogsUnsuppressed(function () { return parade.addProperty(effRef); });
    }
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
}, false);

AEMCP_STUDIO.registerOp("effect_set", function (args) {
    var comp = AEMCP_STUDIO.findComp(args ? args.comp : null);
    var layer = AEMCP_STUDIO.findLayer(comp, args.layer);
    var fx = AEMCP_STUDIO.findEffectOnLayer(layer, args.effect);
    if (args.enabled !== undefined) {
        fx.enabled = !!args.enabled;
    }
    if (args.name !== undefined) {
        fx.name = String(args.name);
    }
    var results = [];
    if (args.params && typeof args.params === "object") {
        var keys = AEMCP_STUDIO.objKeys(args.params);
        var i, k, val, pr;
        for (i = 0; i < keys.length; i++) {
            k = keys[i];
            val = args.params[k];
            try {
                pr = AEMCP_STUDIO.stepProperty(fx, k);
                if (!pr) {
                    throw new Error("Parameter not found in effect '" + fx.name + "'");
                }
                if (!AEMCP_STUDIO.isWritableProp(pr)) {
                    throw new Error("Parameter '" + pr.name + "' cannot be set directly");
                }
                pr.setValue(val);
                results.push({
                    key: k,
                    name: pr.name,
                    matchName: pr.matchName,
                    ok: true,
                    value: AEMCP_STUDIO.safeValue(pr.value)
                });
            } catch (eParam) {
                results.push({
                    key: k,
                    ok: false,
                    error: String(eParam.message || eParam)
                });
            }
        }
    }
    return {
        effect: { index: fx.propertyIndex, name: fx.name, matchName: fx.matchName, enabled: !!fx.enabled },
        results: results
    };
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
    var dstParade = toLayer.property("ADBE Effect Parade");
    if (!dstParade || !dstParade.canAddProperty(srcFx.matchName)) {
        throw new Error("Target layer cannot accept effect: " + srcFx.matchName);
    }
    var dstFx = dstParade.addProperty(srcFx.matchName);
    dstFx.name = srcFx.name;
    dstFx.enabled = srcFx.enabled;

    var copied = 0;
    var i, sp, dp;
    for (i = 1; i <= srcFx.numProperties; i++) {
        sp = srcFx.property(i);
        dp = dstFx.property(i);
        if (!sp || !dp || sp.propertyType !== PropertyType.PROPERTY) continue;
        if (AEMCP_STUDIO.isWritableProp(sp) && AEMCP_STUDIO.isWritableProp(dp)) {
            try {
                if (sp.numKeys === 0) {
                    dp.setValue(sp.value);
                    copied++;
                }
            } catch (eCopy) {}
        }
    }
    return {
        fromLayer: { id: fromLayer.id, name: fromLayer.name },
        toLayer: { id: toLayer.id, name: toLayer.name },
        effect: { index: dstFx.propertyIndex, name: dstFx.name, matchName: dstFx.matchName },
        copiedStaticParams: copied
    };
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
