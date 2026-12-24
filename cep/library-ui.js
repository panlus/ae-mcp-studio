/* AE MCP Studio — Shared Expression/JSX Library & In-Comp Inspector (CommonJS, zero npm deps) */
(function () {
  "use strict";

  var fs = require("fs");
  var path = require("path");

  var panel = window.AEMCP_PANEL;
  if (!panel) return;
  var t = typeof panel.t === "function" ? panel.t : function (k) { return k; };

  var data = require(path.join(panel.realExtRoot, "user-data.cjs"));
  var BUNDLED_DIR = data.bundledDir(panel.realExtRoot);
  var SKIP_FILES = { "asset-roots.json": true, "asset-index.json": true };
  var dirLabel = document.getElementById("snippetFolder");
  if (dirLabel) dirLabel.title = data.paths().snippets;

  var allSnippets = [];
  var kindFilter = "all";
  var searchQuery = "";
  var selectedId = null;
  var captureMode = false;
  var compExprItems = [];
  var compScanCompName = "";
  var compSearchQuery = "";
  var hasLoadedLibOnce = false;

  function $(id) {
    return document.getElementById(id);
  }

  function readDirSnippets(dir, source) {
    var out = [];
    if (!fs.existsSync(dir)) return out;
    var files = [];
    try { files = fs.readdirSync(dir); } catch (_) { return out; }
    for (var i = 0; i < files.length; i++) {
      var f = files[i];
      if (!/\.json$/i.test(f) || SKIP_FILES[f.toLowerCase()]) continue;
      try {
        var parsed = data.readSnippet(path.join(dir, f));
        if (parsed && parsed.id && typeof parsed.code === "string") {
          parsed.source = source;
          out.push(parsed);
        }
      } catch (_) {}
    }
    return out;
  }

  function loadAllSnippets() {
    var loaded = true;
    var bundled = readDirSnippets(BUNDLED_DIR, "bundled");
    var user = [];
    try {
      var profile = data.current();
      user = readDirSnippets(profile.snippets, "user");
      if (profile.migrationWarning) {
        if (dirLabel) dirLabel.title = profile.snippets + "\n" + profile.migrationWarning;
        if (!hasLoadedLibOnce) panel.showToast(profile.migrationWarning, "warn");
      }
    }
    catch (err) { loaded = false; panel.showToast(err.message, "err"); }
    var map = Object.create(null);
    var i;
    for (i = 0; i < bundled.length; i++) map[bundled[i].id] = bundled[i];
    for (i = 0; i < user.length; i++) map[user[i].id] = user[i];
    var list = [];
    var k;
    for (k in map) {
      if (Object.prototype.hasOwnProperty.call(map, k)) {
        list.push(map[k]);
      }
    }
    list.sort(function (a, b) {
      if (a.source !== b.source) return a.source === "user" ? -1 : 1;
      return String(a.name || a.id).localeCompare(String(b.name || b.id));
    });
    allSnippets = list;
    return loaded;
  }

  function renderCodeWithParams(item, valuesObj) {
    var code = String(item.code || "");
    var params = item.params || {};
    var k;
    for (k in params) {
      if (!Object.prototype.hasOwnProperty.call(params, k)) continue;
      var val = (valuesObj && valuesObj[k] !== undefined) ? valuesObj[k] : (params[k] ? params[k].default : "");
      if (val === undefined || val === null) val = "";
      code = code.split("{{" + k + "}}").join(String(val));
    }
    return code;
  }

  /* Parses {{param=default}} shorthand into schema + clean {{param}} template */
  function extractParamsFromTemplate(rawCode, prevParams) {
    var params = {};
    var prev = prevParams || {};
    var re = /\{\{([a-zA-Z0-9_.-]+)(?:=([^}]+))?\}\}/g;
    var cleanCode = String(rawCode || "").replace(re, function (_, name, defRaw) {
      var prevMeta = prev[name] || {};
      var defVal = defRaw !== undefined ? defRaw.trim() : (prevMeta.default !== undefined ? prevMeta.default : "");
      var num = Number(defVal);
      if (defRaw !== undefined && defVal !== "" && !isNaN(num) && String(num) === defVal) {
        defVal = num;
      }
      params[name] = {
        default: defVal,
        description: prevMeta.description || ""
      };
      return "{{" + name + "}}";
    });
    return { code: cleanCode, params: params };
  }

  function hostResult(env) {
    if (env && env.ok === false) {
      var error = env.error || {};
      if (error.code === "PROJECT_CHANGED" || error.code === "PROJECT_UNCONFIRMED") {
        throw new Error(t("changed_project"));
      }
      throw new Error(error.message || "ExtendScript error");
    }
    return env ? env.data : null;
  }

  function runHostOp(op, args, timeoutMs, scanTarget) {
    return panel.enqueueOp("op", {
      op: op,
      expectedProject: op === "panel_toggle_comp_expr" ? scanTarget :
        op === "panel_apply_expr_selected" ? panel.projectTarget() : null,
      args: args || {},
      undoName: "AE MCP Studio: " + op,
      suppressDialogs: true
    }, timeoutMs || 15000).then(function (env) {
      var result = hostResult(env);
      if (op === "panel_scan_comp_expressions" && result && result.items) {
        result.items.forEach(function (item) {
          item.projectTarget = env.projectTarget;
          item.compId = result.comp.id;
        });
      }
      return result;
    });
  }

  function runRawEval(code, undoName) {
    return panel.enqueueOp("op", {
      op: "__eval",
      expectedProject: panel.projectTarget(),
      args: { code: code },
      undoName: undoName || "AE MCP Studio: Library JSX",
      suppressDialogs: true
    }, 30000).then(hostResult);
  }

  function getFilteredSnippets() {
    var tokens = searchQuery.toLowerCase().trim().split(/\s+/).filter(Boolean);
    var out = [];
    for (var i = 0; i < allSnippets.length; i++) {
      var it = allSnippets[i];
      if (kindFilter !== "all" && it.kind !== kindFilter) continue;
      if (tokens.length > 0) {
        var hay = (
          String(it.id || "") + " " +
          String(it.name || "") + " " +
          String(it.description || "") + " " +
          (it.tags || []).join(" ")
        ).toLowerCase();
        var ok = true;
        for (var j = 0; j < tokens.length; j++) {
          if (hay.indexOf(tokens[j]) === -1) { ok = false; break; }
        }
        if (!ok) continue;
      }
      out.push(it);
    }
    return out;
  }

  function findSnippetById(id) {
    for (var i = 0; i < allSnippets.length; i++) {
      if (allSnippets[i].id === id) return allSnippets[i];
    }
    return null;
  }

  function collectParamInputs(item) {
    var box = $("libParamRows");
    var out = {};
    if (!box) return out;
    var inputs = box.querySelectorAll("input[data-param]");
    for (var i = 0; i < inputs.length; i++) {
      out[inputs[i].getAttribute("data-param")] = inputs[i].value;
    }
    return out;
  }

  function renderInspector() {
    var insp = $("libInspector");
    var capBox = $("libCaptureForm");
    if (!insp || !capBox) return;

    if (captureMode) {
      insp.style.display = "none";
      capBox.style.display = "flex";
      return;
    }
    capBox.style.display = "none";

    var item = selectedId ? findSnippetById(selectedId) : null;
    if (!item) {
      insp.style.display = "none";
      return;
    }
    insp.style.display = "flex";

    $("inspTitle").textContent = item.name || item.id;
    $("inspBadge").textContent = (item.kind === "jsx" ? "JSX" : "EXPR") + " · " + item.source;
    $("inspBadge").className = "tag-pill " + (item.source === "user" ? "user" : "bundled");
    $("inspDesc").textContent = item.description || t("no_desc");

    var pBox = $("libParamRows");
    pBox.innerHTML = "";
    var params = item.params || {};
    var keys = [];
    for (var k in params) {
      if (Object.prototype.hasOwnProperty.call(params, k)) keys.push(k);
    }
    if (keys.length === 0) {
      pBox.style.display = "none";
    } else {
      pBox.style.display = "grid";
      for (var i = 0; i < keys.length; i++) {
        var pk = keys[i];
        var meta = params[pk] || {};
        var lbl = document.createElement("label");
        lbl.className = "param-lbl";
        lbl.textContent = pk;
        lbl.title = meta.description || pk;
        var inp = document.createElement("input");
        inp.type = "text";
        inp.className = "mini-input";
        inp.setAttribute("data-param", pk);
        inp.value = meta.default !== undefined ? String(meta.default) : "";
        inp.title = meta.description || pk;
        inp.addEventListener("input", function () {
          var curItem = findSnippetById(selectedId);
          if (curItem) $("inspCode").value = renderCodeWithParams(curItem, collectParamInputs(curItem));
        });
        pBox.appendChild(lbl);
        pBox.appendChild(inp);
      }
    }

    $("inspCode").value = renderCodeWithParams(item, collectParamInputs(item));
    $("btnInspApply").textContent = item.kind === "jsx" ? t("btn_run_ae") : t("btn_apply");
    $("btnInspDelete").style.display = item.source === "user" ? "inline-block" : "none";
    $("btnInspSave").textContent = item.source === "user" ? t("btn_save") : t("btn_fork");
  }

  function renderLibList() {
    var listEl = $("libList");
    if (!listEl) return;
    var items = getFilteredSnippets();
    listEl.innerHTML = "";

    if ($("libCount")) {
      $("libCount").textContent = items.length + "/" + allSnippets.length;
    }

    if (items.length === 0) {
      var empty = document.createElement("div");
      empty.className = "empty-msg";
      empty.textContent = t("no_snippets");
      listEl.appendChild(empty);
      return;
    }

    for (var i = 0; i < items.length; i++) {
      (function (it) {
        var row = document.createElement("div");
        row.className = "lib-row" + (selectedId === it.id && !captureMode ? " active" : "");

        var left = document.createElement("div");
        left.className = "lib-row-main";
        var title = document.createElement("div");
        title.className = "lib-row-title";
        title.textContent = it.name || it.id;
        var sub = document.createElement("div");
        sub.className = "lib-row-sub";
        sub.textContent = (it.tags && it.tags.length ? it.tags.slice(0, 3).join(", ") : it.id);
        left.appendChild(title);
        left.appendChild(sub);

        var right = document.createElement("div");
        right.className = "lib-row-badges";
        var kb = document.createElement("span");
        kb.className = "tag-pill " + (it.kind === "jsx" ? "jsx" : "expr");
        kb.textContent = it.kind === "jsx" ? "JSX" : "EXPR";
        right.appendChild(kb);
        if (it.source === "user") {
          var ub = document.createElement("span");
          ub.className = "tag-pill user";
          ub.textContent = "USER";
          right.appendChild(ub);
        }

        row.appendChild(left);
        row.appendChild(right);
        row.addEventListener("click", function () {
          captureMode = false;
          selectedId = it.id;
          renderLibList();
          renderInspector();
        });
        listEl.appendChild(row);
      })(items[i]);
    }
  }

  function refreshLibrary(selectFirst) {
    var loaded = loadAllSnippets();
    if (selectFirst && !selectedId && allSnippets.length > 0) {
      selectedId = allSnippets[0].id;
    }
    renderLibList();
    renderInspector();
    if (loaded) panel.showToast(t("lib_toast", { n: allSnippets.length }), "info");
  }

  function openCaptureForm(prefill) {
    captureMode = true;
    $("capName").value = prefill && prefill.name ? prefill.name : "";
    $("capKind").value = prefill && prefill.kind ? prefill.kind : "expression";
    $("capTags").value = prefill && prefill.tags ? prefill.tags : "";
    $("capDesc").value = prefill && prefill.desc ? prefill.desc : "";
    $("capCode").value = prefill && prefill.code ? prefill.code : "";
    renderLibList();
    renderInspector();
  }

  function copyToClipboard(text, label) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        panel.showToast(t("copied", { label: label || "Code" }), "ok");
      }).catch(function () {
        panel.showToast(t("copy_failed"), "err");
      });
    } else {
      panel.showToast(t("copy_unavail"), "warn");
    }
  }

  function saveSnippetRecord(record, createOnly) {
    try { data.saveSnippet(data.current().snippets, record, createOnly); }
    catch (err) { panel.showToast(err.message, "err"); return false; }
    loadAllSnippets();
    selectedId = record.id;
    captureMode = false;
    renderLibList();
    renderInspector();
    return true;
  }

  /* ---------------- In Comp Tab ---------------- */

  function renderCompExprList() {
    var container = $("compExprList");
    if (!container) return;
    container.innerHTML = "";
    var q = compSearchQuery.toLowerCase().trim();
    var filtered = [];
    for (var i = 0; i < compExprItems.length; i++) {
      var it = compExprItems[i];
      if (q) {
        var hay = (it.layerName + " " + it.propDisplayPath + " " + it.expression).toLowerCase();
        if (hay.indexOf(q) === -1) continue;
      }
      filtered.push(it);
    }

    if ($("compScanName")) {
      $("compScanName").textContent = t("comp_active_prefix") + (compScanCompName || "—");
    }
    if ($("compExprCount")) {
      $("compExprCount").textContent = t("comp_expr_count", { f: filtered.length, t: compExprItems.length });
    }

    if (filtered.length === 0) {
      var msg = document.createElement("div");
      msg.className = "empty-msg";
      msg.textContent = compExprItems.length === 0 ? t("comp_empty") : t("comp_no_match");
      container.appendChild(msg);
      return;
    }

    for (var j = 0; j < filtered.length; j++) {
      (function (it) {
        var card = document.createElement("div");
        card.className = "expr-card" + (it.error ? " has-err" : "");

        var head = document.createElement("div");
        head.className = "expr-head";
        var title = document.createElement("div");
        title.className = "expr-title";
        title.textContent = "#" + it.layerIndex + " " + it.layerName + " · " + it.propName;
        title.title = it.propDisplayPath;

        var btns = document.createElement("div");
        btns.className = "expr-btns";

        var bToggle = document.createElement("button");
        bToggle.className = "mini-btn " + (it.enabled ? "on" : "off");
        bToggle.textContent = it.enabled ? t("btn_on") : t("btn_off");
        bToggle.title = "Toggle expressionEnabled";
        bToggle.addEventListener("click", function () {
          runHostOp("panel_toggle_comp_expr", {
            comp: "@id:" + it.compId,
            layerId: it.layerId,
            propPath: it.propPath,
            enabled: !it.enabled
          }, 15000, it.projectTarget).then(function (res) {
            it.enabled = !!res.enabled;
            it.error = res.error || "";
            renderCompExprList();
            panel.showToast((it.enabled ? t("enabled_prefix") : t("disabled_prefix")) + it.propName, "ok");
          }).catch(function (err) {
            panel.showToast(err.message, "err");
          });
        });

        var bCopy = document.createElement("button");
        bCopy.className = "mini-btn";
        bCopy.textContent = t("btn_copy");
        bCopy.addEventListener("click", function () {
          copyToClipboard(it.expression, it.propName);
        });

        var bSave = document.createElement("button");
        bSave.className = "mini-btn primary";
        bSave.textContent = t("btn_save_short");
        bSave.title = "Save to personal Library";
        bSave.addEventListener("click", function () {
          panel.switchTab("library");
          openCaptureForm({
            name: it.layerName + " - " + it.propName,
            kind: "expression",
            tags: it.propName,
            desc: "Captured from " + it.propDisplayPath,
            code: it.expression
          });
        });

        btns.appendChild(bToggle);
        btns.appendChild(bCopy);
        btns.appendChild(bSave);
        head.appendChild(title);
        head.appendChild(btns);
        card.appendChild(head);

        var pre = document.createElement("pre");
        pre.className = "expr-code";
        pre.textContent = it.expression;
        pre.addEventListener("click", function () {
          pre.classList.toggle("expanded");
        });
        card.appendChild(pre);

        if (it.error) {
          var errBox = document.createElement("div");
          errBox.className = "expr-err";
          errBox.textContent = it.error.split(/\r?\n/).slice(0, 2).join(" ");
          card.appendChild(errBox);
        }

        container.appendChild(card);
      })(filtered[j]);
    }
  }

  function scanActiveComp() {
    panel.showToast(t("comp_scanning"), "info");
    runHostOp("panel_scan_comp_expressions", {}).then(function (res) {
      compExprItems = (res && res.items) ? res.items : [];
      compScanCompName = (res && res.comp && res.comp.name) ? res.comp.name : "";
      renderCompExprList();
      panel.showToast(t("comp_found", { n: compExprItems.length }), "ok");
    }).catch(function (err) {
      panel.showToast(err.message, "err");
    });
  }

  function bindLibraryUI() {
    $("libSearch").addEventListener("input", function (e) {
      searchQuery = e.target.value || "";
      renderLibList();
    });

    var filterBtns = document.querySelectorAll(".kind-btn");
    for (var i = 0; i < filterBtns.length; i++) {
      filterBtns[i].addEventListener("click", function () {
        kindFilter = this.getAttribute("data-kind") || "all";
        for (var j = 0; j < filterBtns.length; j++) {
          if (filterBtns[j] === this) filterBtns[j].classList.add("active");
          else filterBtns[j].classList.remove("active");
        }
        renderLibList();
      });
    }

    $("btnLibRefresh").addEventListener("click", function () {
      refreshLibrary(false);
    });

    $("btnLibCapture").addEventListener("click", function () {
      runHostOp("panel_capture_expr_selected", {}).then(function (res) {
        if (res && res.items && res.items.length > 0) {
          var first = res.items[0];
          openCaptureForm({
            name: first.layerName + " - " + first.propName,
            kind: "expression",
            tags: first.propName,
            desc: "Captured from selected AE property",
            code: first.expression
          });
          panel.showToast(t("cap_ok", { layer: first.layerName, prop: first.propName }), "ok");
        } else {
          openCaptureForm({ kind: "expression" });
          panel.showToast(t("cap_none"), "info");
        }
      }).catch(function () {
        openCaptureForm({ kind: "expression" });
      });
    });

    $("btnInspApply").addEventListener("click", function () {
      var item = findSnippetById(selectedId);
      if (!item) return;
      var finalCode = $("inspCode").value;
      if (item.kind === "jsx") {
        runRawEval(finalCode, "AE MCP Studio: " + item.name).then(function (out) {
          var msg = "JSX OK";
          if (out && out.result !== null && out.result !== undefined) {
            msg += ": " + JSON.stringify(out.result).slice(0, 70);
          }
          panel.showToast(msg, "ok");
        }).catch(function (err) {
          panel.showToast(err.message, "err");
        });
      } else {
        runHostOp("panel_apply_expr_selected", {
          expression: finalCode,
          undoName: "AE MCP Studio: " + item.name
        }).then(function (res) {
          var errs = [];
          var list = (res && res.results) ? res.results : [];
          for (var r = 0; r < list.length; r++) {
            if (list[r].expressionError) errs.push(list[r].propName + ": " + list[r].expressionError);
          }
          if (errs.length > 0) {
            panel.showToast(t("applied_err", { err: errs[0] }), "warn");
          } else {
            panel.showToast(t("applied_ok", { n: res.appliedCount }), "ok");
          }
        }).catch(function (err) {
          panel.showToast(err.message, "err");
        });
      }
    });

    $("btnInspCopy").addEventListener("click", function () {
      copyToClipboard($("inspCode").value, "Snippet");
    });

    $("btnInspSave").addEventListener("click", function () {
      var item = findSnippetById(selectedId);
      if (!item) return;
      var newId = item.source === "user" ? item.id : ("user-" + item.id);
      var parsed = extractParamsFromTemplate(item.code, item.params);
      /* If user directly edited rendered code without placeholders, save edited code verbatim when forking or editing */
      var edited = $("inspCode").value;
      var hasPlaceholders = /\{\{[^}]+\}\}/.test(edited);
      var codeToSave = hasPlaceholders ? extractParamsFromTemplate(edited, item.params) : { code: edited, params: item.params || {} };
      if (hasPlaceholders) parsed = codeToSave;
      else if (Object.keys(item.params || {}).length === 0) parsed = { code: edited, params: {} };

      if (!saveSnippetRecord({
        id: newId,
        kind: item.kind,
        name: item.source === "user" ? item.name : (item.name + " (Custom)"),
        description: item.description || "",
        tags: item.tags || [],
        params: parsed.params,
        code: parsed.code,
        updatedAt: new Date().toISOString()
      }, item.source !== "user")) return;
      panel.showToast(t("saved_user", { id: newId }), "ok");
    });

    $("btnInspDelete").addEventListener("click", function () {
      var item = findSnippetById(selectedId);
      if (!item || item.source !== "user") return;
      try {
        data.removeSnippet(data.current().snippets, item.id);
        selectedId = null;
        refreshLibrary(true);
        panel.showToast(t("deleted_user", { id: item.id }), "warn");
      } catch (e) {
        panel.showToast(t("delete_failed", { err: e.message }), "err");
      }
    });

    $("btnCapSave").addEventListener("click", function () {
      var name = String($("capName").value || "").trim();
      var codeRaw = String($("capCode").value || "");
      if (!name || !codeRaw.trim()) {
        panel.showToast(t("req_name_code"), "warn");
        return;
      }
      var kind = $("capKind").value === "jsx" ? "jsx" : "expression";
      var tags = String($("capTags").value || "")
        .split(/[,，\s]+/)
        .map(function (s) { return s.trim(); })
        .filter(Boolean);
      var parsed = extractParamsFromTemplate(codeRaw, {});
      var slug;
      try { slug = data.snippetId(name, true, kind === "jsx" ? "jsx-" : "expr-"); }
      catch (err) { panel.showToast(err.message, "err"); return; }
      if (!saveSnippetRecord({
        id: slug,
        kind: kind,
        name: name,
        description: String($("capDesc").value || "").trim(),
        tags: tags,
        params: parsed.params,
        code: parsed.code,
        updatedAt: new Date().toISOString()
      }, true)) return;
      panel.showToast(t("saved_short", { id: slug }), "ok");
    });

    $("btnCapCancel").addEventListener("click", function () {
      captureMode = false;
      renderLibList();
      renderInspector();
    });

    $("btnCompScan").addEventListener("click", scanActiveComp);
    $("compSearch").addEventListener("input", function (e) {
      compSearchQuery = e.target.value || "";
      renderCompExprList();
    });

    window.addEventListener("aemcp:lang", function () {
      renderLibList();
      renderInspector();
      renderCompExprList();
    });

    window.addEventListener("aemcp:tab", function (ev) {
      var tab = ev && ev.detail ? ev.detail.tab : "";
      if (tab === "library" && !hasLoadedLibOnce) {
        hasLoadedLibOnce = true;
        refreshLibrary(true);
      }
      if (tab === "comp" && compExprItems.length === 0) {
        scanActiveComp();
      }
    });
  }

  bindLibraryUI();
  loadAllSnippets();
  if (allSnippets.length > 0) selectedId = allSnippets[0].id;
  renderLibList();
  renderInspector();
})();
