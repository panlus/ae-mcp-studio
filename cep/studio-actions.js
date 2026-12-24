/* Optional panel actions. Bridge startup and local editing never wait for the network. */
(function () {
  "use strict";
  var panel = window.AEMCP_PANEL;
  if (!panel) return;
  var path = require("path");
  var childProcess;
  try { childProcess = require("child_process"); } catch (_) {}
  var connection, updates, release, action;
  var busy = false, stale = false;
  var cachedInstall = null;
  var copyTimers = { btnCopy: null, btnConfig: null };
  var copySeq = 0;
  var releasesRoot = "https://github.com/panlus/ae-mcp-studio/releases";

  function el(id) { return document.getElementById(id); }
  function tr(zh, en) { return panel.getLang() === "en" ? en : zh; }
  function notify(text, level) {
    panel.showToast(text, level);
    panel.addLog(text, level);
  }
  function getModule(file) { return require(path.join(panel.realExtRoot, file)); }
  function options() { return { lang: panel.getLang() }; }
  function problem(error) {
    notify(error.message || tr("请修复安装后重试", "Repair the installation and retry."), "err");
  }

  function resetCopyFeedback() {
    var pairs = [["btnCopy", "btn_copy_info"], ["btnConfig", "btn_config"]];
    for (var i = 0; i < pairs.length; i++) {
      var id = pairs[i][0], key = pairs[i][1];
      if (copyTimers[id]) {
        clearTimeout(copyTimers[id]);
        copyTimers[id] = null;
      }
      var btn = el(id);
      if (btn) {
        btn.textContent = panel.t(key);
        if (btn.classList && btn.classList.remove) btn.classList.remove("copied");
      }
    }
  }

  function flashButton(btnId, copiedKey, defaultKey) {
    var btn = el(btnId);
    if (!btn) return;
    if (copyTimers[btnId]) clearTimeout(copyTimers[btnId]);
    btn.textContent = panel.t(copiedKey);
    if (btn.classList && btn.classList.add) btn.classList.add("copied");
    copyTimers[btnId] = setTimeout(function () {
      copyTimers[btnId] = null;
      btn.textContent = panel.t(defaultKey);
      if (btn.classList && btn.classList.remove) btn.classList.remove("copied");
    }, 2000);
  }

  function sameClipboardText(actual, expected) {
    if (typeof actual !== "string") return false;
    var norm = function (s) { return String(s).replace(/\r\n/g, "\n"); };
    return norm(actual) === norm(expected);
  }

  function verifyViaDomPaste(expected) {
    if (!document.createElement || !document.body || typeof document.execCommand !== "function") return null;
    var probe = document.createElement("textarea");
    var previous = document.activeElement;
    probe.value = "";
    probe.style.cssText = "position:fixed;left:-9999px;top:0";
    document.body.appendChild(probe);
    try {
      if (probe.focus) probe.focus();
      if (probe.select) probe.select();
      if (!document.execCommand("paste")) return null;
      return sameClipboardText(probe.value, expected);
    } catch (_) {
      return null;
    } finally {
      document.body.removeChild(probe);
      if (previous && previous.focus) previous.focus();
    }
  }

  function verifyViaSystemClipboard(expected, cb) {
    if (!childProcess || typeof childProcess.execFile !== "function" || typeof process === "undefined") {
      cb("unverified");
      return;
    }
    if (process.platform === "win32") {
      var sysRoot = (process.env && process.env.SystemRoot) || "C:\\Windows";
      var ps = path.join(sysRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
      childProcess.execFile(ps, [
        "-NoLogo", "-NoProfile", "-NonInteractive", "-STA", "-Command",
        "[Console]::OutputEncoding=[Text.Encoding]::UTF8; $v=Get-Clipboard -Raw; if($null -ne $v){[Console]::Write($v)}"
      ], { windowsHide: true, timeout: 4000, encoding: "utf8" }, function (err, stdout) {
        if (err) { cb("unverified"); return; }
        cb(sameClipboardText(stdout, expected) ? "matched" : "mismatch");
      });
      return;
    }
    if (process.platform === "darwin") {
      childProcess.execFile("/usr/bin/pbpaste", [], { timeout: 3000, encoding: "utf8" }, function (err, stdout) {
        if (err) { cb("unverified"); return; }
        cb(sameClipboardText(stdout, expected) ? "matched" : "mismatch");
      });
      return;
    }
    cb("unverified");
  }

  function verifyClipboardContent(expected, isStale, cb) {
    if (isStale()) return;
    if (navigator.clipboard && typeof navigator.clipboard.readText === "function") {
      try {
        navigator.clipboard.readText().then(function (actual) {
          if (isStale()) return;
          cb(sameClipboardText(actual, expected) ? "matched" : "mismatch");
        }, function () {
          if (isStale()) return;
          var domMatch = verifyViaDomPaste(expected);
          if (domMatch !== null) cb(domMatch ? "matched" : "mismatch");
          else verifyViaSystemClipboard(expected, cb);
        });
        return;
      } catch (_) {}
    }
    if (isStale()) return;
    var domMatch = verifyViaDomPaste(expected);
    if (domMatch !== null) {
      cb(domMatch ? "matched" : "mismatch");
      return;
    }
    verifyViaSystemClipboard(expected, cb);
  }

  // Some CEP versions have no clipboard API or deny its promise for local pages.
  function copy(text, label, onSuccess) {
    var seq = ++copySeq;
    var isStale = function () { return seq !== copySeq; };
    resetCopyFeedback();
    if (typeof text !== "string" || !text.length) {
      notify(panel.t("copy_failed"), "err");
      return;
    }
    function fail() {
      if (isStale()) return;
      resetCopyFeedback();
      notify(panel.t("copy_failed"), "err");
    }
    function unverified() {
      if (isStale()) return;
      resetCopyFeedback();
      notify(tr(
        "已写入" + label + "，但当前环境无法核验剪贴板内容，请粘贴确认",
        "Wrote " + label + ", but clipboard readback is unavailable. Paste to verify."
      ), "warn");
    }
    function done() {
      if (isStale()) return;
      notify(panel.t("copied", { label: label }), "ok");
      if (onSuccess) onSuccess();
    }
    function handleVerify(status) {
      if (isStale()) return;
      if (status === "matched") done();
      else if (status === "unverified") unverified();
      else fail();
    }
    function fallback() {
      if (isStale()) return;
      if (!document.createElement || !document.body || typeof document.execCommand !== "function") {
        fail();
        return;
      }
      var input = document.createElement("textarea");
      var previous = document.activeElement;
      input.value = text;
      input.readOnly = true;
      input.style.cssText = "position:fixed;left:-9999px;top:0";
      document.body.appendChild(input);
      var copied = false;
      try {
        input.select();
        copied = !!document.execCommand("copy");
      } catch (_) {
        copied = false;
      } finally {
        document.body.removeChild(input);
        if (previous && previous.focus) previous.focus();
      }
      if (!copied) { fail(); return; }
      verifyClipboardContent(text, isStale, handleVerify);
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () {
          if (isStale()) return;
          // Never rewrite via fallback after writeText succeeds; a mismatch may mean
          // the user copied newer text while async readback was in flight.
          verifyClipboardContent(text, isStale, handleVerify);
        }, fallback);
        return;
      }
    } catch (_) {}
    fallback();
  }

  function copySetup(key) {
    copySeq++;
    resetCopyFeedback();
    try {
      var result = connection.createConnection(panel.realExtRoot, options());
      var isJson = key === "json";
      var label = isJson
        ? tr("MCP 配置（JSON，适用于 mcpServers 客户端）", "MCP config (JSON for mcpServers)")
        : tr("AI 接入指令", "AI setup prompt");
      copy(result[key], label, function () {
        if (isJson) flashButton("btnConfig", "btn_copied_json", "btn_config");
        else flashButton("btnCopy", "btn_copied_prompt", "btn_copy_info");
      });
    } catch (error) { problem(error); }
  }

  el("btnCopy").onclick = function () { copySetup("prompt"); };
  el("btnConfig").onclick = function () { copySetup("json"); };

  function sourceLabel(kind) {
    if (kind === "bundled") return tr("独立安装包", "Standalone installer");
    if (kind === "git") return tr("Git 源码部署", "Git checkout");
    if (kind === "zip") return tr("源码归档部署", "Source archive");
    return tr("未识别来源", "Unrecognized");
  }

  // Cache fixed installation metadata so live queue/status ticks never re-read
  // manifest/package files or scan PATH on every refresh.
  function getInstallMeta() {
    if (cachedInstall) return cachedInstall;
    if (!connection) return {};
    try {
      var resolved = connection.resolveInstallation(panel.realExtRoot, options());
      cachedInstall = { root: resolved.root, kind: resolved.kind };
      return cachedInstall;
    } catch (_) {
      return {};
    }
  }

  function refreshDiagnostics() {
    var adv = el("advanced"), out = el("safeInfo");
    if (!adv || !out || !adv.open) return;
    var meta = getInstallMeta();
    // Explicit allowlist: never read or copy the session credential.
    var lines = [
      "AE MCP Studio v" + panel.version + (meta.kind ? " (" + sourceLabel(meta.kind) + ")" : ""),
      tr("宿主：", "Host: ") + (el("vHost") ? el("vHost").textContent : "—"),
      tr("桥接：", "Bridge: ") + (el("vEndpoint") ? el("vEndpoint").textContent : "—"),
      tr("权限：", "Access: ") + (el("vPerm") ? el("vPerm").textContent : "—"),
      "JSX: " + (el("vJsx") ? el("vJsx").textContent : "—")
    ];
    if (el("vQueue")) lines.push(tr("队列：", "Queue: ") + el("vQueue").textContent);
    lines.push("CEP: " + panel.realExtRoot);
    out.textContent = lines.join("\n");
  }

  el("advanced").ontoggle = refreshDiagnostics;
  window.addEventListener("aemcp:status", refreshDiagnostics);

  try { connection = getModule("connection.cjs"); }
  catch (_) { notify(tr("缺少接入模块，请修复安装", "Missing connection module. Repair the installation."), "err"); return; }
  try { updates = getModule("updates.cjs"); }
  catch (_) { notify(tr("缺少更新模块，请修复安装", "Missing update module. Repair the installation."), "err"); return; }

  var banner = el("updateBanner"), box = el("updateBox"), primary = el("doUpdate");
  var whatsNewBar = el("whatsNewBar"), whatsNewOpen = el("whatsNewOpen"), whatsNewClose = el("whatsNewClose");
  var prefKey = "aemcp_release_notice";
  var installedKey = "aemcp_installed_version";
  var upgradedNotice = false;

  function preference() {
    try { return JSON.parse(localStorage.getItem(prefKey)) || {}; } catch (_) { return {}; }
  }
  function remember(choice) {
    if (!release) return;
    var record = { version: release.version, choice: choice };
    if (choice === "later") record.until = Date.now() + 24 * 3600 * 1000;
    try { localStorage.setItem(prefKey, JSON.stringify(record)); } catch (_) {}
  }

  function initWhatsNew() {
    if (!whatsNewBar || !whatsNewOpen) return;
    var prev = "";
    try { prev = localStorage.getItem(installedKey) || ""; } catch (_) {}
    if (!prev) {
      try { localStorage.setItem(installedKey, panel.version); } catch (_) {}
      return;
    }
    if (updates && typeof updates.newer === "function" && updates.newer(panel.version, prev)) {
      upgradedNotice = true;
      try { localStorage.setItem(installedKey, panel.version); } catch (_) {}
      renderWhatsNew();
      return;
    }
    if (prev !== panel.version) {
      try { localStorage.setItem(installedKey, panel.version); } catch (_) {}
    }
  }
  function dismissWhatsNew() {
    upgradedNotice = false;
    if (whatsNewBar) whatsNewBar.hidden = true;
    try { localStorage.setItem(installedKey, panel.version); } catch (_) {}
  }
  function renderWhatsNew() {
    if (!whatsNewBar || !whatsNewOpen) return;
    whatsNewBar.hidden = !upgradedNotice;
    if (!upgradedNotice) return;
    whatsNewOpen.textContent = tr(
      "已更新至 v" + panel.version + " · 查看本版变化 ›",
      "Updated to v" + panel.version + " · What's new ›"
    );
  }
  if (whatsNewOpen) {
    whatsNewOpen.onclick = function () {
      var tag = /^0|[1-9]/.test(panel.version) ? ("v" + panel.version) : "";
      openRelease(tag ? (releasesRoot + "/tag/" + tag) : releasesRoot);
      dismissWhatsNew();
    };
  }
  if (whatsNewClose) whatsNewClose.onclick = dismissWhatsNew;
  initWhatsNew();

  function close(choice) {
    box.hidden = true;
    if (choice) remember(choice);
    banner.hidden = !release || choice === "skip" ||
      (preference().version === release.version && preference().choice === "skip");
  }

  function render() {
    renderWhatsNew();
    refreshDiagnostics();
    if (copyTimers.btnCopy && el("btnCopy")) el("btnCopy").textContent = panel.t("btn_copied_prompt");
    if (copyTimers.btnConfig && el("btnConfig")) el("btnConfig").textContent = panel.t("btn_copied_json");
    if (!release) return;
    var info = getInstallMeta();
    action = updates.actionFor(release, { root: info.root, kind: info.kind, lang: panel.getLang() });
    banner.textContent = tr("发现新版本 v", "Update available v") + release.version + tr(" · 查看更新 ›", " · View ›");
    el("newVersion").textContent = tr("发现新版本 v", "New version v") + release.version;
    var meta = [];
    if (release.date) meta.push(release.date);
    if (info.kind) meta.push(sourceLabel(info.kind));
    if (stale) meta.push(tr("离线缓存", "offline copy"));
    el("updateDate").textContent = meta.join(" · ");
    el("updateNotes").textContent = release.summary || tr("请查看完整发行说明。", "Read the full release notes.");
    var prompts = action.type === "git" || action.type === "zip";
    primary.textContent = prompts
      ? tr("立即更新（复制 AI 更新指令）", "Update now (Copy AI prompt)")
      : action.type === "download"
        ? tr("立即更新（下载安装包）", "Update now (Download installer)")
        : tr("立即更新（前往发行页）", "Update now (Open release page)");
    el("updateDetails").hidden = action.type === "details";
    el("updateHint").textContent = prompts
      ? tr("升级前请先保存 AE 工程，再将复制的更新指令发给本地 AI 助手。", "Save your AE project first, then paste the update prompt into your AI client.")
      : action.type === "download"
        ? tr("点击将在浏览器下载安装包。安装前请保存工程并退出 AE 与 AI 客户端。", "Downloads the installer in your browser. Save your project and quit AE and AI clients before running it.")
        : tr("请在 GitHub 发行页核对并下载适合当前系统的版本。", "Check the GitHub release page for a package matching your platform.");
  }

  function openRelease(url) {
    // One external handler only. Never start a second download inside the panel.
    try {
      var result = window.cep.util.openURLInDefaultBrowser(url);
      if (result && (typeof result === "number" || result.err)) throw new Error();
      return true;
    } catch (_) {
      copy(url, tr("下载或发行链接，请在浏览器打开", "release link for your browser"));
      return false;
    }
  }

  primary.onclick = function () {
    if (!action || this.disabled) return;
    if (action.prompt) { copy(action.prompt, tr("AI 更新指令", "AI update prompt")); return; }
    if (openRelease(action.url)) {
      primary.disabled = true;
      setTimeout(function () { primary.disabled = false; }, 3000);
    }
  };
  el("updateDetails").onclick = function () { if (release) openRelease(release.url); };
  el("updateLater").onclick = function () { close("later"); };
  el("updateSkip").onclick = function () { close("skip"); };
  el("closeUpdate").onclick = function () { close(); };
  banner.onclick = function () { render(); box.hidden = false; };
  window.addEventListener("aemcp:lang", render);
  window.addEventListener("keydown", function (ev) {
    if (ev && ev.key === "Escape" && !box.hidden) close();
  });

  async function check(manual) {
    if (busy) return;
    busy = true;
    if (manual) panel.showToast(tr("正在检查更新…", "Checking for updates…"));
    try {
      var result = await updates.check({ version: panel.version, manual: manual });
      if (result.status === "current") {
        release = action = null;
        box.hidden = banner.hidden = true;
        if (manual) notify(tr("已是最新版本", "Up to date"), "ok");
        return;
      }
      if (result.status !== "available") {
        if (manual) {
          if (result.status === "missing" || result.status === "skipped") {
            notify(tr("未找到可用的正式发行版", "No stable release found."), "warn");
          } else {
            notify(tr("暂时无法检查更新，请稍后重试", "Cannot check for updates. Try again later."), "warn");
          }
        }
        return;
      }
      release = result.release;
      stale = !!result.stale;
      var pref = preference(), same = pref.version === release.version;
      var skipped = same && pref.choice === "skip";
      var due = same && pref.choice === "later" && Date.now() >= pref.until;
      banner.hidden = skipped;
      render();
      if (manual || (!stale && (!same || due))) {
        box.hidden = false;
        if (!skipped) remember("seen");
      }
    } catch (_) {
      if (manual) notify(tr("检查更新失败，请稍后重试", "Update check failed. Try again later."), "warn");
    } finally { busy = false; }
  }
  el("appVer").onclick = function () { check(true); };
  setTimeout(function () { check(false); }, 1500);
})();
