/* AE MCP Studio - host.jsx (Strict ES3 Module Loader & Request Dispatcher) */

if (typeof AEMCP_STUDIO === "undefined") {
    var AEMCP_STUDIO = {};
}

AEMCP_STUDIO.version = "0.3.2";
AEMCP_STUDIO.ops = {};
AEMCP_STUDIO.readOnlyOps = {};
AEMCP_STUDIO.modules = [];
AEMCP_STUDIO.loadErrors = [];
AEMCP_STUDIO.jsxDir = File($.fileName).parent.fsName;

function AEMCP_STUDIO_loadModule(relPath) {
    var f = new File(AEMCP_STUDIO.jsxDir + "/" + relPath);
    if (!f.exists) {
        AEMCP_STUDIO.loadErrors.push({ module: relPath, message: "File not found: " + f.fsName });
        return false;
    }
    try {
        $.evalFile(f);
        AEMCP_STUDIO.modules.push(relPath);
        return true;
    } catch (e) {
        AEMCP_STUDIO.loadErrors.push({
            module: relPath,
            message: String(e && e.message ? e.message : e),
            line: e && e.line ? Number(e.line) : null
        });
        return false;
    }
}

function AEMCP_STUDIO_reload() {
    AEMCP_STUDIO.ops = {};
    AEMCP_STUDIO.readOnlyOps = {};
    AEMCP_STUDIO.modules = [];
    AEMCP_STUDIO.loadErrors = [];

    var list = [
        "vendor/json2.js",
        "core.jsx",
        "project_comp.jsx",
        "effect.jsx",
        "render_io.jsx",
        "layer_prop.jsx",
        "shape_text_mask.jsx",
        "scene3d_io.jsx",
        "phase3_io.jsx"
    ];
    var i;
    for (i = 0; i < list.length; i++) {
        AEMCP_STUDIO_loadModule(list[i]);
    }
    return JSON.stringify({
        ok: AEMCP_STUDIO.loadErrors.length === 0,
        modules: AEMCP_STUDIO.modules,
        loadErrors: AEMCP_STUDIO.loadErrors
    });
}

function AEMCP_STUDIO_readTextFile(fsPath) {
    var f = new File(fsPath);
    if (!f.exists) {
        throw new Error("Request file does not exist: " + fsPath);
    }
    f.encoding = "UTF-8";
    if (!f.open("r")) {
        throw new Error("Failed to open request file: " + fsPath);
    }
    try {
        return f.read();
    } finally {
        try { f.close(); } catch (e) {}
    }
}

function AEMCP_STUDIO_runFile(reqPath) {
    var t0 = new Date().getTime();
    var req = null;
    var suppressActive = false;
    var undoActive = false;

    try {
        var raw = AEMCP_STUDIO_readTextFile(reqPath);
        req = JSON.parse(raw);
        if (!req || typeof req.op !== "string") {
            throw new Error("Invalid request payload: missing op");
        }

        if (req.suppressDialogs !== false) {
            try {
                app.beginSuppressDialogs();
                suppressActive = true;
                AEMCP_STUDIO.dialogsSuppressed = true;
            } catch (eSup) {}
        }

        var isReadOnly = !!AEMCP_STUDIO.readOnlyOps[req.op];
        // Saving is not undoable. Opening a file changes the active project's undo stack.
        var fileOp = req.op === "project_open" || req.op === "project_save" || req.op === "project_snapshot_prep";
        if (!fileOp && !isReadOnly && req.undo !== false) {
            var undoLabel = req.undoName ? String(req.undoName) : ("AE MCP Studio: " + req.op);
            app.beginUndoGroup(undoLabel);
            undoActive = true;
        }

        var data;
        if (req.op === "__eval") {
            data = AEMCP_STUDIO.evalUserCode(req.args ? req.args.code : "");
        } else {
            var fn = AEMCP_STUDIO.ops[req.op];
            if (typeof fn !== "function") {
                throw new Error("Unknown host operation: " + req.op);
            }
            data = fn(req.args || {});
        }

        return JSON.stringify({
            ok: true,
            data: data,
            ms: new Date().getTime() - t0
        });
    } catch (err) {
        var errObj = {
            name: err && err.name ? String(err.name) : "Error",
            message: err && err.message ? String(err.message) : String(err),
            line: (err && err.line !== undefined && err.line !== null) ? Number(err.line) : null,
            file: (err && err.fileName) ? String(err.fileName) : null,
            sourceLine: (err && err._sourceLine) ? String(err._sourceLine) : null
        };
        if (req && req.op !== "__eval" && err && err.details) errObj.details = err.details;
        return JSON.stringify({
            ok: false,
            error: errObj,
            ms: new Date().getTime() - t0
        });
    } finally {
        if (undoActive) {
            try { app.endUndoGroup(); } catch (eEndUndo) {}
        }
        if (suppressActive) {
            try { app.endSuppressDialogs(false); } catch (eEndSup) {}
        }
        AEMCP_STUDIO.dialogsSuppressed = false;
    }
}

AEMCP_STUDIO_reload();
