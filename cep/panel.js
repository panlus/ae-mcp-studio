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

  function normalizeSystemPath(raw) {
    if (typeof raw !== "string") return "";
    var p = raw.replace(/^file:\/\/localhost/i, "").replace(/^file:\/\//i, "");
    if (p !== raw) {
      try { p = decodeURIComponent(p); } catch (_) {
        try { p = decodeURI(p); } catch (_2) {}
      }
    }
    if (/^\/[A-Za-z]:\//.test(p)) {
      p = p.slice(1);
    }
    return p;
  }

  function createCepBridge() {
    if (window.__adobe_cep__ && typeof window.__adobe_cep__.evalScript === "function") {
      return {
        getExtensionPath: function () {
          return normalizeSystemPath(window.__adobe_cep__.getSystemPath("extension"));
        },
        evalScript: function (script, cb) {
          window.__adobe_cep__.evalScript(script, cb || function () {});
        }
      };
    }
    if (typeof CSInterface === "function") {
      var legacy = new CSInterface();
      return {
        getExtensionPath: function () {
          var key = (typeof SystemPath !== "undefined" && SystemPath.EXTENSION !== undefined)
            ? SystemPath.EXTENSION
            : "extension";
          return normalizeSystemPath(legacy.getSystemPath(key));
        },
        evalScript: function (script, cb) {
          legacy.evalScript(script, cb);
        }
      };
    }
    return {
      getExtensionPath: function () {
        return typeof __dirname === "string" ? __dirname : "";
      },
      evalScript: function (_, cb) {
        if (cb) cb("EvalScript error.");
      }
    };
  }

  var cs = createCepBridge();
  var extRoot = cs.getExtensionPath();
  var realExtRoot = extRoot;
  try {
    realExtRoot = fs.realpathSync(extRoot);
  } catch (_) {}
  var hostJsxPath = path.join(realExtRoot, "jsx", "host.jsx").replace(/\\/g, "/");
  var toastTimer = null;

  var I18N = {
    en: {
      tab_bridge: "Bridge",
      tab_library: "Library",
      tab_comp: "In Comp",
      kv_bridge: "HTTP Bridge",
      kv_host: "AE Host",
      kv_perm: "Script Access",
      kv_jsx: "JSX Modules",
      kv_queue: "Queue",
      kv_dialog: "Dialog Mode",
      opt_notify: "Report and pause",
      opt_whitelist: "Dismiss safe dialogs",
      btn_reload: "Reload JSX",
      btn_reset: "Reset Queue",
      btn_copy_info: "Copy AI setup prompt",
      btn_config: "Copy MCP config",
      btn_copied_prompt: "✓ Prompt copied",
      btn_copied_json: "✓ JSON copied",
      json_hint: "JSON config fits mcpServers clients; copy the AI setup prompt for other formats.",
      advanced: "Advanced diagnostics",
      check_update: "Check for updates",
      update_details: "Release notes",
      update_later: "Remind me later",
      update_skip: "Skip this version",
      close: "Close",
      btn_clear_log: "Clear Log",
      log_title: "Execution Log",
      lib_search_ph: "Search expressions / JSX...",
      btn_capture: "+ Capture",
      btn_capture_title: "Capture selected AE property expression",
      btn_refresh_title: "Reload library files",
      filter_all: "All",
      filter_expr: "Expr",
      filter_jsx: "JSX",
      btn_copy: "Copy",
      btn_delete: "Delete",
      btn_save: "Save",
      btn_fork: "Fork to User",
      btn_apply: "Apply Selected",
      btn_run_ae: "Run in AE",
      cap_title: "Save to User Library",
      cap_name: "Name",
      cap_name_ph: "e.g. Soft Overshoot",
      cap_kind: "Kind",
      cap_kind_expr: "expression",
      cap_kind_jsx: "jsx (ES3 script)",
      cap_tags: "Tags",
      cap_tags_ph: "bounce, transform",
      cap_desc: "Note",
      cap_desc_ph: "Short description (optional)",
      cap_code_ph: "Paste code here. Tip: use {{amp=0.06}} for editable parameters.",
      btn_cap_save: "Save Snippet",
      btn_cancel: "Cancel",
      btn_scan_comp: "Scan Active Comp",
      comp_search_ph: "Filter layer / code...",
      status_no_port: "NO PORT",
      status_busy: "BUSY",
      status_jsx_err: "JSX ERR",
      status_ready: "READY",
      pending: "CHECK PROJECT",
      pending_host: "Panel connected, project unconfirmed. Wait for operations to finish and retry ae_status.",
      changed_project: "Check the new project, then reload JSX or rescan the composition before editing.",
      untitled: "Untitled",
      jsxSyntax: "JSX syntax error",
      jsxRuntime: "JSX runtime error",
      jsxLine: "line {n}",
      jsxFix: "Body did not run. Check ES3 syntax (var / function).",
      inspectChanges: "Read back changes before retrying.",
      fxParam: "Effect parameter failed",
      fxPartial: "Some changes were written. Check written/results first.",
      open_comp: "Open a composition",
      permission_off: "PERMISSION OFF",
      last_read: "Last read",
      endpoint_failed: "failed",
      host_connecting: "connecting…",
      jsx_loaded: "{n} loaded",
      jsx_err_suffix: " ({e} err)",
      queue_idle: "idle (q={q})",
      calls_count: "{n} calls",
      perm_on: "Enabled",
      perm_off: "Disabled (Action Required)",
      perm_unknown: "checking…",
      perm_banner: "⚠ Script file/network access is OFF. Enable Preferences → Scripting & Expressions → \"Allow Scripts to Write Files and Access Network\", then click Reload JSX.",
      toast_ready: "",
      no_desc: "No description",
      no_snippets: "No snippets match.",
      lib_toast: "Library: {n} snippets",
      copied: "{label} copied",
      copy_failed: "Clipboard copy failed",
      copy_unavail: "Clipboard unavailable",
      comp_active_prefix: "Active Comp: ",
      comp_expr_count: "{f}/{t} exprs",
      comp_empty: "Click 'Scan Active Comp' to inspect expressions.",
      comp_no_match: "No matching expressions.",
      btn_on: "ON",
      btn_off: "OFF",
      btn_save_short: "Save",
      comp_scanning: "Scanning active comp...",
      comp_found: "Found {n} expressions",
      cap_ok: "Captured from {layer} · {prop}",
      cap_none: "No active expr selected; paste code manually",
      applied_ok: "Applied to {n} property(s)",
      applied_err: "Applied with expr error: {err}",
      saved_user: "Saved to user library: {id}",
      deleted_user: "Deleted: {id}",
      delete_failed: "Delete failed: {err}",
      req_name_code: "Name and Code are required",
      saved_short: "Saved: {id}",
      enabled_prefix: "Enabled: ",
      disabled_prefix: "Disabled: "
    },
    zh: {
      tab_bridge: "桥接",
      tab_library: "片段库",
      tab_comp: "当前合成",
      kv_bridge: "本地桥接",
      kv_host: "AE 宿主",
      kv_perm: "脚本权限",
      kv_jsx: "JSX 模块",
      kv_queue: "执行队列",
      kv_dialog: "弹窗策略",
      opt_notify: "上报并暂停",
      opt_whitelist: "仅关闭白名单弹窗",
      btn_reload: "重载 JSX",
      btn_reset: "重置队列",
      btn_copy_info: "复制 AI 接入指令",
      btn_config: "复制 MCP 配置",
      btn_copied_prompt: "✓ 已复制指令",
      btn_copied_json: "✓ 已复制 JSON",
      json_hint: "JSON 配置适用于 mcpServers 客户端；其他格式请复制 AI 接入指令。",
      advanced: "高级诊断",
      check_update: "检查更新",
      update_details: "查看详情",
      update_later: "稍后提醒",
      update_skip: "跳过此版本",
      close: "关闭",
      btn_clear_log: "清空日志",
      log_title: "执行日志",
      lib_search_ph: "搜索表达式 / JSX 脚本...",
      btn_capture: "+ 采集",
      btn_capture_title: "采集当前选中的 AE 属性表达式",
      btn_refresh_title: "刷新片段库",
      filter_all: "全部",
      filter_expr: "表达式",
      filter_jsx: "JSX",
      btn_copy: "复制",
      btn_delete: "删除",
      btn_save: "保存",
      btn_fork: "存为用户副本",
      btn_apply: "应用到选中项",
      btn_run_ae: "在 AE 运行",
      cap_title: "保存到用户片段库",
      cap_name: "名称",
      cap_name_ph: "例如：柔和回弹",
      cap_kind: "类型",
      cap_kind_expr: "表达式 (expression)",
      cap_kind_jsx: "ES3 脚本 (jsx)",
      cap_tags: "标签",
      cap_tags_ph: "bounce, 变换",
      cap_desc: "备注",
      cap_desc_ph: "简短说明（可选）",
      cap_code_ph: "粘贴代码。提示：可用 {{amp=0.06}} 定义可调参数。",
      btn_cap_save: "保存片段",
      btn_cancel: "取消",
      btn_scan_comp: "扫描当前合成",
      comp_search_ph: "筛选图层 / 表达式代码...",
      status_no_port: "端口未连接",
      status_busy: "执行中",
      status_jsx_err: "JSX 异常",
      status_ready: "就绪",
      pending: "工程待确认",
      pending_host: "面板已连接，工程待确认。请等待操作结束后重试 ae_status。",
      changed_project: "工程已切换或待确认。请核对工程，重载 JSX 或重新扫描合成后再操作。",
      untitled: "未保存工程",
      jsxSyntax: "JSX 语法错误",
      jsxRuntime: "JSX 运行时错误",
      jsxLine: "第 {n} 行",
      jsxFix: "脚本尚未执行，请检查 ES3 语法（var / function）。",
      inspectChanges: "请先回读现场，再决定是否重试。",
      fxParam: "效果参数写入失败",
      fxPartial: "已部分写入，请先核对 written 和 results。",
      open_comp: "请打开合成",
      permission_off: "权限关闭",
      last_read: "上次读取",
      endpoint_failed: "启动失败",
      host_connecting: "连接中…",
      jsx_loaded: "已加载 {n} 个",
      jsx_err_suffix: "（{e} 错）",
      queue_idle: "空闲 (排队={q})",
      calls_count: "{n} 次调用",
      perm_on: "已开启",
      perm_off: "未开启（请先勾选）",
      perm_unknown: "检测中…",
      perm_banner: "⚠ 尚未开启 AE 脚本写入权限：请前往「首选项 → 脚本和表达式」勾选「允许脚本写入文件和访问网络」，然后点击下方「重载 JSX」。",
      toast_ready: "",
      no_desc: "暂无说明",
      no_snippets: "没有匹配的片段。",
      lib_toast: "片段库：共 {n} 个片段",
      copied: "已复制 {label}",
      copy_failed: "复制到剪贴板失败",
      copy_unavail: "剪贴板不可用",
      comp_active_prefix: "当前合成：",
      comp_expr_count: "{f}/{t} 条表达式",
      comp_empty: "点击「扫描当前合成」查看所有表达式。",
      comp_no_match: "没有匹配的表达式。",
      btn_on: "开",
      btn_off: "关",
      btn_save_short: "收藏",
      comp_scanning: "正在扫描当前合成…",
      comp_found: "共找到 {n} 条表达式",
      cap_ok: "已采集 {layer} · {prop}",
      cap_none: "未选中带表达式的属性，请手动粘贴",
      applied_ok: "已应用到 {n} 个属性",
      applied_err: "已应用，但表达式报错：{err}",
      saved_user: "已保存到用户库：{id}",
      deleted_user: "已删除：{id}",
      delete_failed: "删除失败：{err}",
      req_name_code: "请填写名称和代码",
      saved_short: "已保存：{id}",
      enabled_prefix: "已启用：",
      disabled_prefix: "已禁用："
    }
  };

  function detectInitialLang() {
    try {
      if (typeof localStorage !== "undefined" && localStorage.getItem) {
        var saved = localStorage.getItem("aemcp_lang");
        if (saved === "zh" || saved === "en") return saved;
      }
    } catch (_) {}
    var navLang = (typeof navigator !== "undefined" && navigator && navigator.language) ? String(navigator.language).toLowerCase() : "";
    return navLang.indexOf("zh") === 0 ? "zh" : "en";
  }

  var currentLang = detectInitialLang();

  function t(key, vars) {
    var dict = I18N[currentLang] || I18N.en;
    var s = (dict && dict[key] !== undefined) ? dict[key] : ((I18N.en && I18N.en[key] !== undefined) ? I18N.en[key] : key);
    if (vars) {
      for (var k in vars) {
        if (Object.prototype.hasOwnProperty.call(vars, k)) {
          s = s.split("{" + k + "}").join(String(vars[k]));
        }
      }
    }
    return s;
  }

  function applyStaticI18n() {
    var nodes, i, key;
    if (document.querySelectorAll) {
      nodes = document.querySelectorAll("[data-i18n]");
      for (i = 0; i < nodes.length; i++) {
        key = nodes[i].getAttribute && nodes[i].getAttribute("data-i18n");
        if (key) nodes[i].textContent = t(key);
      }
      nodes = document.querySelectorAll("[data-i18n-placeholder]");
      for (i = 0; i < nodes.length; i++) {
        key = nodes[i].getAttribute && nodes[i].getAttribute("data-i18n-placeholder");
        if (key) nodes[i].placeholder = t(key);
      }
      nodes = document.querySelectorAll("[data-i18n-title]");
      for (i = 0; i < nodes.length; i++) {
        key = nodes[i].getAttribute && nodes[i].getAttribute("data-i18n-title");
        if (key) nodes[i].title = t(key);
      }
    }
    if ($("btnLang")) {
      $("btnLang").textContent = currentLang === "zh" ? "EN" : "中";
    }
    if ($("footerToast") && ($("footerToast").textContent === "ready" || $("footerToast").textContent === "就绪")) {
      $("footerToast").textContent = t("toast_ready");
    }
  }

  function setLang(lang) {
    currentLang = (lang === "zh") ? "zh" : "en";
    try {
      if (typeof localStorage !== "undefined" && localStorage.setItem) {
        localStorage.setItem("aemcp_lang", currentLang);
      }
    } catch (_) {}
    applyStaticI18n();
    updateUI();
    try {
      window.dispatchEvent(new CustomEvent("aemcp:lang", { detail: { lang: currentLang } }));
    } catch (_) {}
  }

  var token = crypto.randomBytes(16).toString("hex");
  var server = null;
  var activePort = null;
  var dialogPolicy = "notify";
  var totalCalls = 0;

  var hostInfo = { aeVersion: null, modules: [], loadErrors: [], scriptingFileNetworkEnabled: null };
  var lastProject = null;
  var panelTarget = null;
  var jsxLoaded = false;

  var queue = [];
  var activeCall = null;
  var bypassOwner = null;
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
        statusText.textContent = t("status_no_port");
      } else if (activeCall) {
        pill.className = "pill busy";
        statusText.textContent = t("status_busy");
      } else if (hostInfo.loadErrors && hostInfo.loadErrors.length > 0) {
        pill.className = "pill err";
        statusText.textContent = t("status_jsx_err");
      } else if (hostInfo.scriptingFileNetworkEnabled === false || !lastProject) {
        pill.className = "pill err";
        statusText.textContent = t(hostInfo.scriptingFileNetworkEnabled === false ? "permission_off" : "pending");
      } else {
        pill.className = "pill ok";
        statusText.textContent = t("status_ready");
      }
    }

    if ($("vEndpoint")) {
      $("vEndpoint").textContent = activePort ? ("127.0.0.1:" + activePort) : t("endpoint_failed");
    }
    if ($("vHost")) {
      $("vHost").textContent = !activePort ? t("host_connecting") : !lastProject || activeCall
        ? t("pending_host")
        : t("last_read") + " · AE " + hostInfo.aeVersion + " · " +
          (lastProject.projectFile ? lastProject.projectFile.split(/[\\/]/).pop() : t("untitled")) +
          " · " + (lastProject.activeComp ? lastProject.activeComp.name : t("open_comp"));
    }
    if ($("vPerm")) {
      var permEl = $("vPerm");
      if (hostInfo.scriptingFileNetworkEnabled === true) {
        permEl.textContent = t("perm_on");
        permEl.className = "v ok";
      } else if (hostInfo.scriptingFileNetworkEnabled === false) {
        permEl.textContent = t("perm_off");
        permEl.className = "v err";
      } else {
        permEl.textContent = t("perm_unknown");
        permEl.className = "v";
      }
    }
    if ($("permBanner")) {
      var banner = $("permBanner");
      if (hostInfo.scriptingFileNetworkEnabled === false) {
        banner.textContent = t("perm_banner");
        banner.className = "perm-banner show";
      } else {
        banner.textContent = "";
        banner.className = "perm-banner";
      }
    }
    if ($("vJsx")) {
      var modCount = hostInfo.modules ? hostInfo.modules.length : 0;
      var errCount = hostInfo.loadErrors ? hostInfo.loadErrors.length : 0;
      $("vJsx").textContent = t("jsx_loaded", { n: modCount }) + (errCount ? t("jsx_err_suffix", { e: errCount }) + " " + hostInfo.loadErrors.map(function (e) { return e.module || "?"; }).join(", ") : "");
    }
    if ($("vQueue")) {
      if (activeCall) {
        var elapsed = Date.now() - activeCall.startedAt;
        $("vQueue").textContent = activeCall.op + " (" + elapsed + "ms, q=" + queue.length + ")";
      } else {
        $("vQueue").textContent = t("queue_idle", { q: queue.length });
      }
    }
    if ($("vCalls")) {
      $("vCalls").textContent = t("calls_count", { n: totalCalls });
    }
    if ($("dialogPolicy")) {
      $("dialogPolicy").value = dialogPolicy;
    }
    try {
      window.dispatchEvent(new CustomEvent("aemcp:status"));
    } catch (_) {}
  }

  function writeBridgeFile() {
    if (!activePort) return;
    var payload = {
      plugin: PLUGIN_ID,
      version: VERSION,
      port: activePort,
      host: "127.0.0.1",
      token: token,
      projectGuard: 1,
      taskProtocol: 1,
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

  function bootstrapHostJsx(cb, isTimedOut) {
    var loader = "$.evalFile(" + JSON.stringify(hostJsxPath) + ");";
    evalRaw(loader, function (err, res) {
      if (err) return cb(err);
      if (res === "EvalScript error.") {
        return cb(new Error("EvalScript error loading host.jsx"));
      }
      if (isTimedOut()) return cb(new Error("Host load timed out"));
      // The status operation itself may be in a failed module.
      try {
        var report = JSON.parse(res);
        if (report && Array.isArray(report.loadErrors)) {
          hostInfo.modules = report.modules || [];
          hostInfo.loadErrors = report.loadErrors;
        }
      } catch (_) { /* Older loaders may not return a report. */ }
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
      var callExpr = "typeof AEMCP_STUDIO_projectTarget === 'function' && typeof AEMCP_STUDIO_runFile === 'function' ? AEMCP_STUDIO_runFile(" + JSON.stringify(reqForward) + ") : '__NO_HOST__'";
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
            }, isTimedOut);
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

  function describeFailure(op, failure) {
    var msg = failure && failure.message || "Host operation failed";
    if (!failure) return msg;
    if (op === "__eval" && (failure.phase === "syntax" || failure.phase === "runtime")) {
      var syntax = failure.phase === "syntax";
      var line = failure.line ? " " + t("jsxLine", { n: failure.line }) : "";
      return t(syntax ? "jsxSyntax" : "jsxRuntime") + line + " · " + msg +
        " · " + t(syntax ? "jsxFix" : "inspectChanges");
    }
    if (failure.code === "EFFECT_SET_FAILED") {
      return t("fxParam") + " · " + msg + " · " +
        t(failure.status === "partial" ? "fxPartial" : "inspectChanges");
    }
    return msg;
  }

  // Opaque, per-host-call tickets never appear on /health. The original
  // evalScript callback is authoritative even after HTTP timeout or reset.
  var tickets = new Map();
  function trimTickets() {
    var now = Date.now(), count = 0, bytes = 0;
    Array.from(tickets.keys()).reverse().forEach(function (id) {
      var entry = tickets.get(id);
      if (entry.finished === undefined) return;
      bytes += entry.size || 0;
      if (++count > 64 || now - entry.finished > 180000 || (count > 1 && bytes > 16777216)) tickets.delete(id);
    });
  }

  function finishTicket(job, state, result) {
    if (!job.ticket || job.ticket.finished) return;
    var ticket = job.ticket;
    ticket.state = state;
    ticket.finished = Date.now();
    ticket.result = result;
    ticket.size = result ? JSON.stringify(result).length * 2 : 0;
    delete ticket.job;
    tickets.delete(job.id);
    tickets.set(job.id, ticket);
    if (job.cancelFile) {
      try { if (fs.existsSync(job.cancelFile)) fs.unlinkSync(job.cancelFile); } catch (_) {}
    }
    trimTickets();
  }

  function taskRequest(body) {
    trimTickets();
    var ticket = tickets.get(body.ticket);
    if (!ticket && body.cancel === true && /^[a-f0-9-]{36}$/.test(body.ticket)) {
      // Cancellation can win the race against a slower request body.
      tickets.set(body.ticket, { state: "cancelled", finished: Date.now() });
      return { state: "cancelled" };
    }
    if (!ticket) return { state: "missing" };
    var job = ticket.job;
    if (body.cancel === true && job) {
      var index = queue.indexOf(job);
      if (index >= 0) {
        queue.splice(index, 1);
        job.detachClient();
        finishTicket(job, "cancelled");
        job.resolve({ ok: false, error: { code: "TASK_CANCELLED", message: "Cancelled before dispatch." } });
        updateUI();
      } else {
        job.cancelled = true;
        if (job.cancelFile) fs.writeFileSync(job.cancelFile, "cancel", "utf8");
      }
    }
    return { state: ticket.state, result: body.result === true ? ticket.result : undefined };
  }

  function pumpQueue() {
    if (activeCall || queue.length === 0) {
      updateUI();
      return;
    }
    // Effects in a shared precomp stay disabled until the PNG has flushed.
    // Give the matching restore priority over edits/saves from any client.
    var index = 0;
    if (bypassOwner) {
      index = queue.findIndex(function (item) {
        return item.reqObj.op === "render_bypass_restore" && item.reqObj.args.requestId === bypassOwner;
      });
      if (index < 0) return;
    }
    var job = queue.splice(index, 1)[0];
    if (job.detachClient) job.detachClient();
    if (job.ticket) job.ticket.state = "running";
    var jobId = crypto.randomBytes(4).toString("hex");
    activeCall = {
      id: jobId,
      op: job.reqObj.op,
      startedAt: Date.now(),
      timedOut: false
    };
    var readingStatus = job.kind === "reload" || job.reqObj.op === "status";
    if (readingStatus) {
      lastProject = null;
      panelTarget = null;
      if (job.kind === "reload" || !job.reqObj.expectedProject) hostInfo.scriptingFileNetworkEnabled = null;
    }
    if (job.kind === "reload") {
      jsxLoaded = false;
      hostInfo.modules = [];
      hostInfo.loadErrors = [];
    }
    totalCalls++;
    updateUI();

    var finished = false;
    var timedOut = false;
    function describeJob(result) {
      var target = job.reqObj.expectedProject || (result && result.projectTarget);
      var file = target && (target.file ? String(target.file).split(/[\\/]/).pop() : t("untitled"));
      var clientName = (job.clientName || "").replace(/[\r\n]/g, " ").slice(0, 128);
      return [job.reqObj.op, clientName, file, (Date.now() - activeStart) + "ms"].filter(Boolean).join(" · ");
    }
    var timer = setTimeout(function () {
      timedOut = true;
      lastProject = null;
      panelTarget = null;
      if (activeCall && activeCall.id === jobId) activeCall.timedOut = true;
      var err = new Error("ExtendScript timeout after " + job.timeoutMs + "ms (op=" + job.reqObj.op + "). AE may still be running; the queue waits for its callback.");
      addLog("TIMEOUT " + describeJob() + " · " + t("inspectChanges"), "warn");
      err.code = "TIMEOUT";
      job.reject(err);
      // Neither timeout nor reset can stop an evalScript already sent to AE.
    }, job.timeoutMs);
    activeCall.release = function () {
      timedOut = true; // Also prevent any pending bootstrap callback from replaying.
      lastProject = null;
      panelTarget = null;
      clearTimeout(timer);
      job.reject(new Error("Active call manually released; the old host operation may still be running"));
    };
    var isTimedOut = function () { return timedOut || job.cancelled; };
    var finishJob = function (err, data) {
      if (finished) return;
      finished = true;
      finishTicket(job, err ? "unknown" : "finished", data);
      if (job.reqObj.op === "render_frame" && data && data.ok && data.data && data.data.pendingBypassRestore > 0) {
        var owner = job.reqObj.args.requestId;
        bypassOwner = owner;
        // A disconnected preview cannot permanently block reads. The host
        // still checks for unresolved effects before writes.
        setTimeout(function () {
          if (bypassOwner === owner) { bypassOwner = null; pumpQueue(); }
        }, 15000);
      }
      if (job.reqObj.op === "render_bypass_restore" && job.reqObj.args.requestId === bypassOwner) bypassOwner = null;
      clearTimeout(timer);
      if (activeCall && activeCall.id === jobId) {
        activeCall = null;
      }
      if (!timedOut && !err && data && data.ok && (readingStatus || data.projectStatus)) {
        var st = data.projectStatus || data.data || {};
        hostInfo = { aeVersion: st.aeVersion, modules: st.modules || [], loadErrors: st.loadErrors || [],
          scriptingFileNetworkEnabled: st.scriptingFileNetworkEnabled };
        if (st.aeVersion && st.projectAvailable === true && data.projectTarget &&
            data.projectTarget.id && data.projectTarget.file === st.projectFile &&
            (st.projectFile === null || typeof st.projectFile === "string")) {
          lastProject = st;
          panelTarget = data.projectTarget || null;
        }
      }
      var guardFailure = function (row) {
        return row && (row.code === "PROJECT_CHANGED" || row.code === "PROJECT_UNCONFIRMED");
      };
      if (!timedOut && data && (guardFailure(data.error) ||
          (job.reqObj.op === "batch_run" && data.data && Array.isArray(data.data.results) && data.data.results.some(guardFailure)) ||
          (data.ok && (job.reqObj.op === "project_open" ||
           (job.reqObj.op === "project_save" && job.reqObj.args.saveAsPath))))) {
        lastProject = null;
        panelTarget = null;
      }
      if (err) {
        addLog("ERR " + describeJob(data) + " · " + err.message + " · " + t("inspectChanges"), "err");
        job.reject(err);
      } else if (data && (data.ok === false || (data.data && data.data.ok === false))) {
        var failure = data.ok === false ? data.error : data.data;
        if (failure && failure.code === "PROJECT_UNCONFIRMED" && job.reqObj.expectedProject === undefined) {
          failure.message = "Update the MCP server and restart your AI client, then run ae_status. 请更新服务并重启 AI 客户端，再核对工程。";
        }
        var msg = describeFailure(job.reqObj.op, failure);
        addLog("FAIL " + describeJob(data) + " · " + msg, "warn");
        job.resolve(data);
      } else {
        addLog("OK " + describeJob(data), "ok");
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
          finishJob(stErr, stRes);
        }, isTimedOut);
      }, isTimedOut);
      return;
    }

    runRequestViaTempFile(job.reqObj, finishJob, isTimedOut);
  }

  function enqueueOp(kind, reqObj, timeoutMs, client) {
    return new Promise(function (resolve, reject) {
      var job = {
        kind: kind,
        clientName: client ? String(client.name || "MCP") : "CEP",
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
        if (reqObj.op === "batch_run") delete reqObj.args.__cancelFile;
        if (client.ticket) {
          trimTickets();
          var prior = tickets.get(client.ticket);
          if (prior && prior.state === "cancelled") {
            resolve({ ok: false, error: { code: "TASK_CANCELLED", message: "Cancelled before dispatch." } });
            return;
          }
          if (!/^[a-f0-9-]{36}$/.test(client.ticket) || prior) {
            reject(new Error("Invalid or repeated operation ticket"));
            return;
          }
          job.id = client.ticket;
          job.ticket = { state: "queued", job: job };
          tickets.set(client.ticket, job.ticket);
          if (reqObj.op === "batch_run") {
            job.cancelFile = path.join(os.tmpdir(), "ae-studio-stop-" + crypto.randomBytes(16).toString("hex"));
            reqObj.args.__cancelFile = job.cancelFile;
          }
        }
        var cancel = function () {
          var index = queue.indexOf(job);
          if (index < 0) return; // Already dispatched: wait for the real callback.
          queue.splice(index, 1);
          job.detachClient();
          finishTicket(job, "cancelled");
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
      finishTicket(job, "cancelled");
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

    if (req.method === "POST" && urlPath === "/task") {
      return readJsonBody(req).then(function (body) {
        sendJson(res, 200, taskRequest(body));
      }).catch(function (e) {
        sendJson(res, 400, { ok: false, error: { message: e.message } });
      });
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
        sendJson(res, 500, { ok: false, error: { code: e.code, message: e.message } });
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
          expectedProject: body.expectedProject,
          args: body.args || {},
          undoName: body.undoName || ("AE MCP Studio: " + body.op),
          suppressDialogs: body.suppressDialogs !== false
        }, timeoutMs, { req: req, res: res, name: body.client, ticket: body.ticket }).then(function (out) {
          sendJson(res, 200, out);
        });
      }).catch(function (e) {
        sendJson(res, 500, { ok: false, error: { code: e.code, message: e.message } });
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
          expectedProject: body.expectedProject,
          args: { code: body.code },
          undoName: body.undoName || "AE MCP Studio: eval_jsx",
          suppressDialogs: body.suppressDialogs !== false
        }, timeoutMs, { req: req, res: res, name: body.client, ticket: body.ticket }).then(function (out) {
          sendJson(res, 200, out);
        });
      }).catch(function (e) {
        sendJson(res, 500, { ok: false, error: { code: e.code, message: e.message } });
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
        el.textContent = t("toast_ready");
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
    if ($("btnLang")) {
      $("btnLang").addEventListener("click", function () {
        setLang(currentLang === "zh" ? "en" : "zh");
      });
    }

    $("btnReload").addEventListener("click", function () {
      enqueueOp("reload", { op: "__reload", args: {} }, 15000).catch(function () {});
    });
    $("btnReset").addEventListener("click", function () {
      resetQueue("Queue reset from panel UI");
      if (activeCall && activeCall.timedOut) releaseActiveCall();
      addLog("Queue manually reset from panel", "warn");
      updateUI();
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
    projectTarget: function () { return panelTarget; },
    addLog: addLog,
    showToast: showToast,
    switchTab: switchTab,
    t: t,
    getLang: function () { return currentLang; },
    setLang: setLang
  };

  bindUI();
  applyStaticI18n();
  updateUI();
  tryListen(0);
})();
