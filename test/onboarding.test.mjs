import "./support/isolation.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { repoRoot } from "./support/isolation.mjs";
import { buildDiagnostics } from "../server/tools/status.mjs";

function nativeCepPanelFixture(rawExtensionPath, navLanguage = "zh-CN") {
  const elements = new Map();
  const storage = new Map();
  const evalCalls = [];
  const makeEl = () => ({
    handlers: {},
    textContent: "",
    className: "",
    value: "",
    placeholder: "",
    title: "",
    addEventListener(name, fn) { this.handlers[name] = fn; },
    appendChild() {},
    classList: { add() {}, remove() {} }
  });
  const fakeFs = {
    realpathSync: (p) => p,
    writeFileSync() {},
    readFileSync() { return "{}"; },
    existsSync: () => false,
    unlinkSync() {}
  };
  const fakeServer = { once() { return this; }, listen() {}, close() {} };
  const deps = {
    http: { createServer() { return fakeServer; } },
    fs: fakeFs,
    os: { tmpdir: () => "/wp00-memory" },
    path: path.posix,
    crypto: { randomBytes: () => ({ toString: () => "abc123" }) }
  };
  const win = {
    __adobe_cep__: {
      getSystemPath(kind) {
        assert.equal(kind, "extension");
        return rawExtensionPath;
      },
      evalScript(script, cb) {
        evalCalls.push({ script, cb });
      }
    },
    addEventListener() {},
    dispatchEvent() {}
  };
  const context = vm.createContext({
    require(name) { if (!(name in deps)) throw new Error(`Unexpected dependency ${name}`); return deps[name]; },
    process: { pid: 0 },
    Buffer,
    Promise,
    Date,
    setTimeout() { return 1; },
    clearTimeout() {},
    setInterval() { return 0; },
    clearInterval() {},
    window: win,
    navigator: { language: navLanguage },
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v))
    },
    document: {
      getElementById(id) {
        if (!elements.has(id)) elements.set(id, makeEl());
        return elements.get(id);
      },
      createElement: makeEl,
      querySelectorAll: () => []
    }
  });
  // Intentionally NO CSInterface / SystemPath globals!
  vm.runInContext(fs.readFileSync(path.join(repoRoot, "cep/panel.js"), "utf8"), context, { filename: "cep/panel.js", timeout: 1000 });
  return { panel: win.AEMCP_PANEL, elements, storage, evalCalls };
}

test("CEP panel works natively via window.__adobe_cep__ without CSInterface.js and normalizes Windows file URLs", () => {
  const f = nativeCepPanelFixture("file:///C:/Users/Test%20User/AppData/Roaming/Adobe/CEP/extensions/com.aemcp.studio", "zh-CN");
  assert.equal(f.panel.extRoot, "C:/Users/Test User/AppData/Roaming/Adobe/CEP/extensions/com.aemcp.studio");
  assert.equal(f.panel.getLang(), "zh");
  assert.equal(f.elements.get("btnLang").textContent, "EN");

  f.panel.setLang("en");
  assert.equal(f.panel.getLang(), "en");
  assert.equal(f.storage.get("aemcp_lang"), "en");
  assert.equal(f.elements.get("btnLang").textContent, "中");

  f.panel.setLang("zh");
  assert.equal(f.panel.getLang(), "zh");
  assert.match(f.panel.t("perm_banner"), /允许脚本写入文件和访问网络/);
});

test("ae_status diagnostics reports scripting permission off, version mismatch, and optional ffmpeg warning clearly", () => {
  const disabled = buildDiagnostics({
    connected: true,
    bridgeError: null,
    health: { version: "0.3.1", jsxStatus: { loadErrors: [] } },
    hostStatus: { studioVersion: "0.3.2", scriptingFileNetworkEnabled: false, loadErrors: [] },
    dialogs: { dialogs: [] },
    envTools: { aerender: "C:/AE/aerender.exe", ffmpeg: null }
  });
  assert.equal(disabled.ready, false);
  assert.equal(disabled.scriptingFileNetworkEnabled, false);
  assert.equal(disabled.versionMatch, false);
  assert.ok(disabled.issues.some((i) => i.code === "SCRIPTING_PERMISSION_DISABLED" && i.severity === "error"));
  assert.ok(disabled.issues.some((i) => i.code === "VERSION_MISMATCH" && i.severity === "warn"));
  assert.ok(disabled.issues.some((i) => i.code === "FFMPEG_MISSING" && i.severity === "warn"));

  const ok = buildDiagnostics({
    connected: true,
    bridgeError: null,
    health: { version: "0.3.2", jsxStatus: { loadErrors: [] } },
    hostStatus: { aeVersion: "27", projectAvailable: true, projectFile: null, studioVersion: "0.3.2", scriptingFileNetworkEnabled: true, loadErrors: [] },
    dialogs: { dialogs: [] },
    envTools: { aerender: "C:/AE/aerender.exe", ffmpeg: null }
  });
  // Missing optional ffmpeg is a warning, so ready stays true
  assert.equal(ok.ready, true);
  assert.equal(ok.versionMatch, true);
  assert.equal(ok.issues.filter((i) => i.severity === "error").length, 0);
});
