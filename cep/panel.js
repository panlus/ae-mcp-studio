/* AE MCP Studio — CEP Panel HTTP Bridge & Serial Queue (CommonJS, zero npm deps) */
(function () {
  "use strict";

  var http = require("http");
  var fs = require("fs");
  var os = require("os");
  var path = require("path");
  var crypto = require("crypto");

  var VERSION = "0.3.2";
  var PLUGIN_ID = "ae-mcp-studio";
  var PORTS = [47921, 47922, 47923, 47924, 47925];
  var BRIDGE_FILE = path.join(os.tmpdir(), "ae-mcp-studio-bridge.json");
  var DEFAULT_TIMEOUT_MS = 30000;
  var MAX_LOGS = 80;

  var cs = new CSInterface();
  var extRoot = cs.getSystemPath(SystemPath.EXTENSION);
  var realExtRoot = extRoot;
  try {
    realExtRoot = fs.realpathSync(extRoot);
  } catch (_) {}
  var hostJsxPath = path.join(realExtRoot, "jsx", "host.jsx").replace(/\\/g, "/");
  var toastTimer = null;

  var token = crypto.randomBytes(16).toString("hex");
  var server = null;
  var activePort = null;
  var dialogPolicy = "notify";
  var totalCalls = 0;

  var hostInfo = { aeVersion: null, modules: [], loadErrors: [] };
  var jsxLoaded = false;

  var queue = [];
  var activeCall = null;
  var logBuffer = [];

  function $(id) {
    return document.getElementById(id);
  }

  function nowStamp() {
    var d = new Date();
    function pad(n) { return n < 10 ? "0" + n : String(n); }
    return pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds());
  }

  function addLog(msg, level) {
    level = level || "info";
    logBuffer.push({ ts: nowStamp(), msg: String(msg), level: level });
    if (logBuffer.length > MAX_LOGS) {
      logBuffer.shift();
    }
    renderLogs();
  }

  function renderLogs() {
    var box = $("logList");
    if (!box) return;
    box.innerHTML = "";
    for (var i = 0; i < logBuffer.length; i++) {
      var item = logBuffer[i];
      var row = document.createElement("div");
      row.className = "log-row " + item.level;
      var ts = document.createElement("span");
      ts.className = "ts";
      ts.textContent = item.ts;
      var txt = document.createElement("span");
      txt.textContent = item.msg;
      row.appendChild(ts);
      row.appendChild(txt);
      box.appendChild(row);
    }
    box.scrollTop = box.scrollHeight;
  }

  function updateUI() {
    var pill = $("statusPill");
    var statusText = $("statusText");
    if (pill && statusText) {
      if (!activePort) {
        pill.className = "pill err";
        statusText.textContent = "NO PORT";
      } else if (activeCall) {
        pill.className = "pill busy";
        statusText.textContent = "BUSY";
      } else if (hostInfo.loadErrors && hostInfo.loadErrors.length > 0) {
        pill.className = "pill err";
        statusText.textContent = "JSX ERR";
      } else {
        pill.className = "pill ok";
        statusText.textContent = "READY";
      }
    }

    if ($("vEndpoint")) {
      $("vEndpoint").textContent = activePort ? ("127.0.0.1:" + activePort) : "failed";
    }
    if ($("vHost")) {
      $("vHost").textContent = hostInfo.aeVersion ? ("AE " + hostInfo.aeVersion) : "connecting…";
    }
    if ($("vJsx")) {
      var modCount = hostInfo.modules ? hostInfo.modules.length : 0;
      var errCount = hostInfo.loadErrors ? hostInfo.loadErrors.length : 0;
      $("vJsx").textContent = modCount + " loaded" + (errCount ? (" (" + errCount + " err)") : "");
    }
    if ($("vQueue")) {
      if (activeCall) {
        var elapsed = Date.now() - activeCall.startedAt;
        $("vQueue").textContent = activeCall.op + " (" + elapsed + "ms, q=" + queue.length + ")";
      } else {
        $("vQueue").textContent = "idle (q=" + queue.length + ")";
      }
    }
    if ($("vCalls")) {
      $("vCalls").textContent = totalCalls + " calls";
    }
    if ($("dialogPolicy")) {
      $("dialogPolicy").value = dialogPolicy;
    }
  }

  function writeBridgeFile() {
    if (!activePort) return;
    var payload = {
      plugin: PLUGIN_ID,
      version: VERSION,
      port: activePort,
      host: "127.0.0.1",
      token: token,
      pid: process.pid,
      extRoot: extRoot,
      dialogPolicy: dialogPolicy,
      updatedAt: new Date().toISOString()
    };
    try {
      fs.writeFileSync(BRIDGE_FILE, JSON.stringify(payload, null, 2), "utf8");
    } catch (e) {
      addLog("Failed to write bridge file: " + e.message, "err");
    }
  }

  function removeBridgeFile() {
    try {
      if (fs.existsSync(BRIDGE_FILE)) {
        var raw = fs.readFileSync(BRIDGE_FILE, "utf8");
        var data = JSON.parse(raw);
        if (data && data.token === token) {
          fs.unlinkSync(BRIDGE_FILE);
        }
      }
    } catch (_) {}
  }

  function evalRaw(script, cb) {
    var returned = false;
    function done(err, res) {
      if (returned) return;
      returned = true;
      cb(err, res);
    }
    try {
      cs.evalScript(script, function (res) {
        done(null, res);
      });
    } catch (e) {
      done(e);
    }
  }

  function bootstrapHostJsx(cb) {
    var loader = "$.evalFile(" + JSON.stringify(hostJsxPath) + ");";
    evalRaw(loader, function (err, res) {
      if (err) return cb(err);
      if (res === "EvalScript error.") {
        return cb(new Error("EvalScript error loading host.jsx"));
      }
      jsxLoaded = true;
      cb(null, res);
    });
  }

  function runRequestViaTempFile(reqObj, cb, isTimedOut) {
    var id = crypto.randomBytes(8).toString("hex");
    var reqFile = path.join(os.tmpdir(), "ae-studio-req-" + id + ".json");
    var reqForward = reqFile.replace(/\\/g, "/");
    var settled = false;

    function finish(err, result) {
      if (settled) return;
      settled = true;
      try {
        if (fs.existsSync(reqFile)) fs.unlinkSync(reqFile);
      } catch (_) {}
      cb(err, result);
    }

    try {
      fs.writeFileSync(reqFile, JSON.stringify(reqObj), "utf8");
    } catch (e) {
      return finish(new Error("Failed to write temp request file: " + e.message));
    }

    var invoke = function (allowRetry) {
      var callExpr = "typeof AEMCP_STUDIO_runFile === 'function' ? AEMCP_STUDIO_runFile(" + JSON.stringify(reqForward) + ") : '__NO_HOST__'";
      evalRaw(callExpr, function (err, raw) {
        if (settled) return;
        if (err) return finish(err);
        if (raw === "__NO_HOST__" || raw === "EvalScript error.") {
          // Only __NO_HOST__ proves the request never entered ExtendScript.
          if (raw === "__NO_HOST__" && allowRetry && !isTimedOut()) {
            addLog("Bootstrapping host.jsx...", "warn");
            return bootstrapHostJsx(function (bootErr) {
              if (bootErr) return finish(bootErr);
              if (isTimedOut()) return finish(new Error("Request timed out while loading host.jsx"));
              invoke(false);
            });
          }
          return finish(new Error("ExtendScript host error (" + raw + ")"));
        }
        try {
          var parsed = JSON.parse(raw);
          finish(null, parsed);
        } catch (parseErr) {
          finish(new Error("Invalid JSON from host: " + String(raw).slice(0, 200)));
        }
      });
    };

    invoke(true);
  }

  function pumpQueue() {
    if (activeCall || queue.length === 0) {
      updateUI();
      return;
    }
    var job = queue.shift();
    if (job.detachClient) job.detachClient();
    var jobId = crypto.randomBytes(4).toString("hex");
    activeCall = {
      id: jobId,
      op: job.reqObj.op,
      startedAt: Date.now(),
      timedOut: false
    };
    totalCalls++;
    updateUI();

    var finished = false;
    var timedOut = false;
    var timer = setTimeout(function () {
      timedOut = true;
      if (activeCall && activeCall.id === jobId) activeCall.timedOut = true;
      var err = new Error("ExtendScript timeout after " + job.timeoutMs + "ms (op=" + job.reqObj.op + "). AE may still be running; the queue waits for its callback.");
      addLog(err.message, "warn");
      job.reject(err);
      // Neither timeout nor reset can stop an evalScript already sent to AE.
    }, job.timeoutMs);
    activeCall.release = function () {
      timedOut = true; // Also prevent any pending bootstrap callback from replaying.
      clearTimeout(timer);
      job.reject(new Error("Active call manually released; the old host operation may still be running"));
    };
    var isTimedOut = function () { return timedOut; };
    var finishJob = function (err, data) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (activeCall && activeCall.id === jobId) {
        activeCall = null;
      }
      if (err) {
        addLog("ERR " + job.reqObj.op + ": " + err.message, "err");
        job.reject(err);
      } else if (data && data.ok === false) {
        var msg = (data.error && data.error.message) ? data.error.message : "Host operation failed";
        addLog("FAIL " + job.reqObj.op + ": " + msg, "warn");
        job.resolve(data);
      } else {
        addLog("OK " + job.reqObj.op + " (" + (data && data.ms != null ? data.ms : (Date.now() - activeStart)) + "ms)", "ok");
        job.resolve(data);
      }
      updateUI();
      pumpQueue();
    };
    var activeStart = activeCall.startedAt;

    if (job.kind === "reload") {
      bootstrapHostJsx(function (bootErr) {
        if (bootErr) return finishJob(bootErr);
        if (timedOut) return finishJob(new Error("Reload timed out while loading host.jsx"));
        runRequestViaTempFile({ op: "status", args: {} }, function (stErr, stRes) {
          if (!stErr && stRes && stRes.ok && stRes.data) {
            hostInfo.aeVersion = stRes.data.aeVersion || hostInfo.aeVersion;
            hostInfo.modules = stRes.data.modules || [];
            hostInfo.loadErrors = stRes.data.loadErrors || [];
          }
          finishJob(stErr, stRes);
        }, isTimedOut);
      });
      return;
    }

    runRequestViaTempFile(job.reqObj, finishJob, isTimedOut);
  }

  function enqueueOp(kind, reqObj, timeoutMs, client) {
    return new Promise(function (resolve, reject) {
      var job = {
        kind: kind,
        reqObj: reqObj,
        timeoutMs: timeoutMs || DEFAULT_TIMEOUT_MS,
        resolve: resolve,
        reject: reject
      };
      if (client) {
        if (client.req.aborted || client.res.destroyed) {
          reject(new Error("Client disconnected before dispatch"));
          return;
        }
        var cancel = function () {
          var index = queue.indexOf(job);
          if (index < 0) return; // Already dispatched: wait for the real callback.
          queue.splice(index, 1);
          job.detachClient();
          reject(new Error("Client disconnected before dispatch"));
          updateUI();
        };
        job.detachClient = function () {
          client.req.removeListener("aborted", cancel);
          client.res.removeListener("close", cancel);
        };
        client.req.on("aborted", cancel);
        // IncomingMessage.close can mean a normally completed request body.
        client.res.on("close", cancel);
      }
      queue.push(job);
      pumpQueue();
    });
  }

  function resetQueue(message) {
    var dropped = queue.length;
    while (queue.length > 0) {
      var job = queue.shift();
      if (job.detachClient) job.detachClient();
      job.reject(new Error(message));
    }
    updateUI();
    return dropped;
  }

  function releaseActiveCall() {
    if (!activeCall) return null;
    var op = activeCall.op;
    activeCall.release();
    activeCall = null;
    addLog("Manually released active call " + op + "; the old host operation may still be running. No request was replayed.", "warn");
    return op;
  }

  function readJsonBody(req) {
    return new Promise(function (resolve, reject) {
      var chunks = [];
      var size = 0;
      req.on("data", function (chunk) {
        size += chunk.length;
        if (size > 16 * 1024 * 1024) {
          reject(new Error("Request body too large (>16MB)"));
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      req.on("end", function () {
        var raw = Buffer.concat(chunks).toString("utf8").trim();
        if (!raw) return resolve({});
        try {
          resolve(JSON.parse(raw));
        } catch (e) {
          reject(new Error("Invalid JSON body: " + e.message));
        }
      });
      req.on("error", reject);
    });
  }

  function sendJson(res, status, obj) {
    if (res.destroyed || res.writableEnded) return;
    var body = JSON.stringify(obj);
    res.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Length": Buffer.byteLength(body, "utf8")
    });
    res.end(body);
  }

  function isAuthorized(req) {
    var hdr = req.headers["x-ae-studio-token"];
    return typeof hdr === "string" && hdr === token;
  }

  function handleHttp(req, res) {
    var urlPath = (req.url || "/").split("?")[0];

    if (req.method === "GET" && urlPath === "/health") {
      return sendJson(res, 200, {
        ok: true,
        plugin: PLUGIN_ID,
        version: VERSION,
        port: activePort,
        busy: !!activeCall,
        activeOp: activeCall ? activeCall.op : null,
        activeElapsedMs: activeCall ? (Date.now() - activeCall.startedAt) : 0,
        queueLength: queue.length,
        jsxLoaded: jsxLoaded,
        jsxStatus: hostInfo,
        dialogPolicy: dialogPolicy
      });
    }

    if (!isAuthorized(req)) {
      return sendJson(res, 401, { ok: false, error: { code: "UNAUTHORIZED", message: "Missing or invalid X-AE-Studio-Token" } });
    }

    if (req.method === "POST" && urlPath === "/reset-queue") {
      return readJsonBody(req).then(function (body) {
        var dropped = resetQueue("Queue reset by user/client");
        var clearedActive = body.force === true ? releaseActiveCall() : null;
        addLog("Queue reset (active=" + (activeCall ? activeCall.op : "none") + ", dropped=" + dropped + ")", "warn");
        updateUI();
        sendJson(res, 200, { ok: true, dropped: dropped, clearedActive: clearedActive });
      }).catch(function (e) {
        sendJson(res, 400, { ok: false, error: { message: e.message } });
      });
    }

    if (req.method === "POST" && urlPath === "/policy") {
      return readJsonBody(req).then(function (body) {
        if (body.dialogPolicy === "notify" || body.dialogPolicy === "whitelist") {
          dialogPolicy = body.dialogPolicy;
          writeBridgeFile();
          updateUI();
          addLog("Dialog policy set to " + dialogPolicy, "info");
        }
        sendJson(res, 200, { ok: true, dialogPolicy: dialogPolicy });
      }).catch(function (e) {
        sendJson(res, 400, { ok: false, error: { message: e.message } });
      });
    }

    if (req.method === "POST" && urlPath === "/reload") {
      return enqueueOp("reload", { op: "__reload", args: {} }, 15000, { req: req, res: res }).then(function (out) {
        sendJson(res, 200, out);
      }).catch(function (e) {
        sendJson(res, 500, { ok: false, error: { message: e.message } });
      });
    }

    if (req.method === "POST" && urlPath === "/op") {
      return readJsonBody(req).then(function (body) {
        if (!body || typeof body.op !== "string" || !body.op) {
          return sendJson(res, 400, { ok: false, error: { message: "Missing 'op' string" } });
        }
        var timeoutMs = Number(body.timeoutMs) > 0 ? Number(body.timeoutMs) : DEFAULT_TIMEOUT_MS;
        return enqueueOp("op", {
          op: body.op,
          args: body.args || {},
          undoName: body.undoName || ("AE MCP Studio: " + body.op),
          suppressDialogs: body.suppressDialogs !== false
        }, timeoutMs, { req: req, res: res }).then(function (out) {
          sendJson(res, 200, out);
        });
      }).catch(function (e) {
        sendJson(res, 500, { ok: false, error: { message: e.message } });
      });
    }

    if (req.method === "POST" && urlPath === "/eval") {
      return readJsonBody(req).then(function (body) {
        if (!body || typeof body.code !== "string") {
          return sendJson(res, 400, { ok: false, error: { message: "Missing 'code' string" } });
        }
        var timeoutMs = Number(body.timeoutMs) > 0 ? Number(body.timeoutMs) : DEFAULT_TIMEOUT_MS;
        return enqueueOp("op", {
          op: "__eval",
          args: { code: body.code },
          undoName: body.undoName || "AE MCP Studio: eval_jsx",
          suppressDialogs: body.suppressDialogs !== false
        }, timeoutMs, { req: req, res: res }).then(function (out) {
          sendJson(res, 200, out);
        });
      }).catch(function (e) {
        sendJson(res, 500, { ok: false, error: { message: e.message } });
      });
    }

    sendJson(res, 404, { ok: false, error: { message: "Not found: " + urlPath } });
  }

  function tryListen(idx) {
    if (idx >= PORTS.length) {
      addLog("All bridge ports (47921-47925) are occupied", "err");
      updateUI();
      return;
    }
    var port = PORTS[idx];
    var srv = http.createServer(handleHttp);
    srv.once("error", function (err) {
      if (err && err.code === "EADDRINUSE") {
        tryListen(idx + 1);
      } else {
        addLog("HTTP server error on " + port + ": " + err.message, "err");
        updateUI();
      }
    });
    srv.listen(port, "127.0.0.1", function () {
      server = srv;
      activePort = port;
      writeBridgeFile();
      addLog("Bridge listening on 127.0.0.1:" + port, "ok");
      updateUI();
      enqueueOp("reload", { op: "__reload", args: {} }, 15000).catch(function (e) {
        addLog("Initial JSX load error: " + e.message, "err");
      });
    });
  }

  function showToast(msg, level) {
    var el = $("footerToast");
    if (!el) return;
    el.textContent = String(msg || "");
    el.className = "footer-toast" + (level ? (" " + level) : "");
    if (toastTimer) clearTimeout(toastTimer);
    if (msg) {
      toastTimer = setTimeout(function () {
        el.textContent = "ready";
        el.className = "footer-toast";
      }, 4500);
    }
  }

  function switchTab(tabName) {
    var btns = document.querySelectorAll(".tab-btn");
    var panes = document.querySelectorAll(".tab-pane");
    var i;
    for (i = 0; i < btns.length; i++) {
      var b = btns[i];
      if (b.getAttribute("data-tab") === tabName) {
        b.classList.add("active");
      } else {
        b.classList.remove("active");
      }
    }
    for (i = 0; i < panes.length; i++) {
      var p = panes[i];
      if (p.id === "tab-" + tabName) {
        p.classList.add("active");
      } else {
        p.classList.remove("active");
      }
    }
    try {
      window.dispatchEvent(new CustomEvent("aemcp:tab", { detail: { tab: tabName } }));
    } catch (_) {}
  }

  function bindUI() {
    var tabBtns = document.querySelectorAll(".tab-btn");
    for (var i = 0; i < tabBtns.length; i++) {
      tabBtns[i].addEventListener("click", function () {
        switchTab(this.getAttribute("data-tab"));
      });
    }
    if ($("appVer")) $("appVer").textContent = "v" + VERSION;

    $("btnReload").addEventListener("click", function () {
      enqueueOp("reload", { op: "__reload", args: {} }, 15000).catch(function () {});
    });
    $("btnReset").addEventListener("click", function () {
      resetQueue("Queue reset from panel UI");
      if (activeCall && activeCall.timedOut) releaseActiveCall();
      addLog("Queue manually reset from panel", "warn");
      updateUI();
    });
    $("btnCopy").addEventListener("click", function () {
      var info = JSON.stringify({
        endpoint: activePort ? ("http://127.0.0.1:" + activePort) : null,
        bridgeFile: BRIDGE_FILE,
        token: token
      }, null, 2);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(info).then(function () {
          addLog("Bridge info copied to clipboard", "ok");
        }).catch(function () {
          addLog("Bridge file: " + BRIDGE_FILE, "info");
        });
      } else {
        addLog("Bridge file: " + BRIDGE_FILE, "info");
      }
    });
    $("btnClear").addEventListener("click", function () {
      logBuffer = [];
      renderLogs();
    });
    $("dialogPolicy").addEventListener("change", function (e) {
      dialogPolicy = e.target.value === "whitelist" ? "whitelist" : "notify";
      writeBridgeFile();
      addLog("Dialog policy -> " + dialogPolicy, "info");
    });

    setInterval(function () {
      if (activeCall) updateUI();
    }, 500);
  }

  window.addEventListener("beforeunload", function () {
    removeBridgeFile();
    try { if (server) server.close(); } catch (_) {}
  });

  window.AEMCP_PANEL = {
    version: VERSION,
    extRoot: extRoot,
    realExtRoot: realExtRoot,
    enqueueOp: enqueueOp,
    addLog: addLog,
    showToast: showToast,
    switchTab: switchTab
  };

  bindUI();
  updateUI();
  tryListen(0);
})();
