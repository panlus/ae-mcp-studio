import { repoRoot } from "./support/isolation.mjs";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import test from "node:test";
import assert from "node:assert/strict";

const read = name => fs.readFileSync(path.join(repoRoot, "cep", name), "utf8");
const release = { version: "0.4.1", date: "2026-12-24", summary: "<image>text only", url: "https://github.com/panlus/ae-mcp-studio/releases/tag/v0.4.1" };

function fixture(pref = new Map(), kind = "bundled", version = "0.4.0") {
  const ids = Object.fromEntries([...read("index.html").matchAll(/id="([^"]+)"([^>]*)>/g)].map(m => [m[1], { textContent: "", hidden: /\bhidden\b/.test(m[2]) }]));
  const timers = [], calls = [], logs = [], clipboard = [], opened = [];
  let status = "available", lang = "zh", resolveCount = 0, failCreate = false;
  const services = {
    "connection.cjs": {
      createConnection() {
        if (failCreate) throw new Error("missing server/index.mjs");
        return { prompt: "setup", json: '{"mcpServers":{}}' };
      },
      resolveInstallation() { resolveCount++; return { kind, root: "C:/AE Studio" }; }
    },
    "updates.cjs": {
      async check(options) { calls.push(options.manual); return status === "stale" ? { status: "available", release, stale: true } : { status, release }; },
      actionFor(_, opts) {
        return opts.kind === "git" ? { type: "git", prompt: "update" } : { type: "download", url: release.url + "/installer" };
      },
      newer(ver, inst) {
        const p = s => String(s).split(".").map(Number);
        const [a, b] = [p(ver), p(inst)];
        for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
        return false;
      }
    }
  };
  const browser = {
    window: {
      AEMCP_PANEL: {
        realExtRoot: "C:/AE Studio/cep", getLang: () => lang, version,
        showToast(s, level) { toasts.push({ text: s, level }); },
        addLog: (s, level) => { logs.push(s); logEntries.push({ text: s, level }); },
        t: (key, vars) => (vars && vars.label) ? (key + ":" + vars.label) : key
      },
      addEventListener(type, fn) { (listeners[type] || (listeners[type] = [])).push(fn); },
      cep: { util: { openURLInDefaultBrowser(url) { opened.push(url); return { err: 0 }; } } }
    },
    navigator: { clipboard: { async writeText(s) { clipboard.push(s); } } },
    document: { getElementById: id => ids[id] },
    localStorage: { getItem: k => pref.get(k), setItem: (k, v) => pref.set(k, v) },
    setTimeout: f => { timers.push(f); return timers.length; },
    clearTimeout() {},
    require: name => name === "path" ? path : services[path.basename(name)]
  };
  var listeners = {}, toasts = [], logEntries = [];
  vm.runInNewContext(read("studio-actions.js"), browser, { timeout: 1000 });
  async function tick() { await new Promise(resolve => setImmediate(resolve)); }
  function emit(type, ev = {}) { for (const fn of listeners[type] || []) fn(ev); }
  return { ids, logs, logEntries, toasts, opened, calls, clipboard, timers, tick, pref, browser, emit,
    getResolveCount: () => resolveCount,
    setFailCreate(v) { failCreate = v; },
    setLang(next) { lang = next; emit("aemcp:lang"); },
    async start(result = "available") { status = result; timers.shift()(); await tick(); } };
}

test("CEP only copies explicit connection data and falls back when native clipboard access fails", async () => {
  const f = fixture();
  assert.deepEqual(f.calls, []);
  f.ids.btnCopy.onclick();
  f.ids.btnConfig.onclick();
  assert.deepEqual(f.clipboard, ["setup", '{"mcpServers":{}}']);
  assert.doesNotMatch(read("panel.js"), /clipboard\.writeText\(info\)/);
  const input = { style: {}, select() {} };
  f.browser.navigator.clipboard.writeText = () => Promise.reject(new Error("denied"));
  Object.assign(f.browser.document, {
    createElement: () => input, body: { appendChild() {}, removeChild() {} },
    execCommand(name) { f.clipboard.push(input.value); return name === "copy"; }
  });
  f.ids.btnCopy.onclick();
  await f.tick();
  assert.equal(f.clipboard[2], "setup");
});

test("CEP update notice opens once, suppresses skipped versions, permits manual checks and avoids double downloads", async () => {
  const f = fixture();
  await f.start();
  assert.equal(f.ids.updateBox.hidden, false);
  assert.equal(f.ids.updateNotes.textContent, release.summary);
  assert.equal(f.opened.length, 0);
  f.ids.closeUpdate.onclick();
  const second = fixture(f.pref);
  await second.start();
  assert.equal(second.ids.updateBanner.hidden, false);
  assert.equal(second.ids.updateBox.hidden, true);
  second.ids.updateBanner.onclick();
  second.ids.doUpdate.onclick();
  second.ids.doUpdate.onclick();
  assert.equal(second.opened.length, 1);
  second.ids.updateSkip.onclick();
  const third = fixture(f.pref, "git");
  await third.start();
  assert.equal(third.ids.updateBanner.hidden, true);
  third.ids.appVer.onclick();
  await third.tick();
  assert.deepEqual(third.calls, [false, true]);
  assert.equal(third.ids.updateBox.hidden, false);
  third.ids.doUpdate.onclick();
  assert.deepEqual(third.clipboard, ["update"]);
  assert.equal(third.opened.length, 0);
  third.ids.closeUpdate.onclick();
  assert.equal(third.ids.updateBanner.hidden, true);
});

test("CEP snooze expires and offline startup is silent", async () => {
  const f = fixture();
  await f.start();
  f.ids.updateLater.onclick();
  const key = "aemcp_release_notice";
  const reminder = JSON.parse(f.pref.get(key));
  assert.ok(reminder.until > Date.now());
  f.pref.set(key, JSON.stringify({ ...reminder, until: 1 }));
  const later = fixture(f.pref);
  await later.start();
  assert.equal(later.ids.updateBox.hidden, false);
  const offline = fixture();
  await offline.start("offline");
  assert.equal(offline.logs.length, 0);
  offline.ids.appVer.onclick();
  await offline.tick();
  assert.equal(offline.logs.length, 1);
});

test("CEP shows cached updates quietly and reports missing stable releases separately from network errors", async () => {
  const offline = fixture();
  await offline.start("stale");
  assert.equal(offline.ids.updateBox.hidden, true);
  assert.equal(offline.ids.updateBanner.hidden, false);
  offline.ids.updateBanner.onclick();
  assert.match(offline.ids.updateDate.textContent, /离线缓存/);
  assert.equal(offline.logs.length, 0);
  const missing = fixture();
  await missing.start("missing");
  assert.equal(missing.logs.length, 0);
  missing.ids.appVer.onclick();
  await missing.tick();
  assert.match(missing.logs[0], /正式发行版/);
});

test("CEP live-refreshes open diagnostics with cached source, verifies clipboard contents and shows What's New once on actual upgrade only", async () => {
  // 1. Fresh install: silent init, no What's New
  const fresh = fixture();
  assert.equal(fresh.ids.whatsNewBar.hidden, true);
  assert.equal(fresh.pref.get("aemcp_installed_version"), "0.4.0");

  // 2. Downgrade (0.5.0 -> 0.4.0): silent sync, no What's New
  const downPref = new Map([["aemcp_installed_version", "0.5.0"]]);
  const down = fixture(downPref, "bundled", "0.4.0");
  assert.equal(down.ids.whatsNewBar.hidden, true);
  assert.equal(downPref.get("aemcp_installed_version"), "0.4.0");

  // 3. Actual upgrade (0.3.2 -> 0.4.0): shown once, immediately persisted so next launch is quiet
  const upgradedPref = new Map([["aemcp_installed_version", "0.3.2"]]);
  const up = fixture(upgradedPref);
  assert.equal(up.ids.whatsNewBar.hidden, false);
  assert.equal(upgradedPref.get("aemcp_installed_version"), "0.4.0");
  assert.match(up.ids.whatsNewOpen.textContent, /v0\.4\.0.*本版变化/);
  const reopened = fixture(upgradedPref);
  assert.equal(reopened.ids.whatsNewBar.hidden, true);

  // 4. Live diagnostics refresh caches resolveInstallation across repeated status/lang updates
  up.ids.vHost.textContent = "连接中…";
  up.ids.vEndpoint.textContent = "127.0.0.1:47921";
  up.ids.vPerm.textContent = "已开启";
  up.ids.vJsx.textContent = "已加载 9 个";
  up.ids.advanced.open = true;
  up.ids.advanced.ontoggle();
  assert.match(up.ids.safeInfo.textContent, /连接中…/);

  up.ids.vHost.textContent = "AE 27.0x78";
  up.emit("aemcp:status");
  up.emit("aemcp:status");
  assert.match(up.ids.safeInfo.textContent, /AE 27\.0x78/);
  assert.doesNotMatch(up.ids.safeInfo.textContent, /token/i);

  up.setLang("en");
  assert.match(up.ids.safeInfo.textContent, /Standalone installer/);
  assert.match(up.ids.whatsNewOpen.textContent, /What's new/);
  await up.start("available");
  assert.equal(up.getResolveCount(), 1);

  // 5. Clipboard verification & pre-copy feedback reset (no stale checkmark on failure)
  let actualClip = "";
  up.browser.navigator.clipboard.writeText = async s => { actualClip = s + "\r\n".slice(0, 0); clipboardWrite(s); };
  function clipboardWrite(s) { up.clipboard.push(s); actualClip = s.replace(/\n/g, "\r\n"); }
  up.browser.navigator.clipboard.readText = async () => actualClip;

  up.ids.btnConfig.onclick();
  await up.tick();
  await up.tick();
  assert.equal(up.ids.btnConfig.textContent, "btn_copied_json");
  assert.match(up.logs.at(-1), /mcpServers/);

  // Simulate subsequent copy where clipboard verification mismatches & fallback fails -> must clear prior checkmark
  up.browser.navigator.clipboard.writeText = async () => { actualClip = "stale-other-text"; };
  Object.assign(up.browser.document, {
    createElement: () => ({ style: {}, select() {}, value: "" }),
    body: { appendChild() {}, removeChild() {} },
    execCommand: () => false
  });
  up.ids.btnConfig.onclick();
  await up.tick();
  await up.tick();
  assert.equal(up.ids.btnConfig.textContent, "btn_config");
  assert.equal(up.logs.at(-1), "copy_failed");

  // Restore working clipboard, flash checkmark, then trigger createConnection error -> checkmark resets immediately
  up.browser.navigator.clipboard.writeText = async s => { actualClip = s; };
  up.ids.btnCopy.onclick();
  await up.tick();
  await up.tick();
  assert.equal(up.ids.btnCopy.textContent, "btn_copied_prompt");
  up.setFailCreate(true);
  up.ids.btnCopy.onclick();
  assert.equal(up.ids.btnCopy.textContent, "btn_copy_info");

  // Escape closes update modal while preserving top banner
  up.emit("keydown", { key: "Escape" });
  assert.equal(up.ids.updateBox.hidden, true);
  assert.equal(up.ids.updateBanner.hidden, false);
  up.ids.whatsNewClose.onclick();
  assert.equal(up.ids.whatsNewBar.hidden, true);
});

test("CEP never rewrites clipboard after writeText succeeds, drops stale callbacks when next copy fails, and warns when readback is unavailable", async () => {
  // 1. Delayed readback: user copies newer text before readback resolves -> must NOT overwrite via fallback
  const f1 = fixture();
  let osClipboard = "";
  let totalWrites = 0;
  let fallbackCopyCalls = 0;
  let resolveRead = null;
  f1.browser.navigator.clipboard.writeText = async s => {
    totalWrites++;
    osClipboard = s;
  };
  f1.browser.navigator.clipboard.readText = () => new Promise(resolve => { resolveRead = resolve; });
  Object.assign(f1.browser.document, {
    createElement: () => ({ style: {}, select() {}, value: "" }),
    body: { appendChild() {}, removeChild() {} },
    execCommand(cmd) {
      if (cmd === "copy") { fallbackCopyCalls++; totalWrites++; osClipboard = "OVERWRITTEN"; return true; }
      return false;
    }
  });

  f1.ids.btnCopy.onclick();
  await f1.tick();
  assert.equal(totalWrites, 1);
  assert.equal(osClipboard, "setup");

  // User copies something else while async readback is still pending
  osClipboard = "user-newer-text";
  resolveRead(osClipboard);
  await f1.tick();
  await f1.tick();
  assert.equal(totalWrites, 1, "must not rewrite clipboard after writeText already succeeded");
  assert.equal(fallbackCopyCalls, 0);
  assert.equal(osClipboard, "user-newer-text");
  assert.equal(f1.ids.btnCopy.textContent, "btn_copy_info");
  assert.equal(f1.logs.at(-1), "copy_failed");

  // 2. Stale delayed callback must not overwrite error from a subsequent failed createConnection()
  const f2 = fixture();
  let resolveDelayedRead = null;
  f2.browser.navigator.clipboard.writeText = async () => {};
  f2.browser.navigator.clipboard.readText = () => new Promise(resolve => { resolveDelayedRead = resolve; });

  f2.ids.btnCopy.onclick();
  await f2.tick();
  f2.setFailCreate(true);
  f2.ids.btnConfig.onclick();
  assert.equal(f2.logs.at(-1), "missing server/index.mjs");
  assert.equal(f2.ids.btnCopy.textContent, "btn_copy_info");

  // Even if the older delayed readback resolves with matching text, it must be ignored
  resolveDelayedRead("setup");
  await f2.tick();
  await f2.tick();
  assert.equal(f2.logs.at(-1), "missing server/index.mjs");
  assert.equal(f2.ids.btnCopy.textContent, "btn_copy_info");

  // 3. No readback capability -> warns unverifiable, does NOT report success or checkmark
  const f3 = fixture();
  f3.ids.btnCopy.onclick();
  await f3.tick();
  await f3.tick();
  assert.equal(f3.clipboard.length, 1);
  assert.equal(f3.ids.btnCopy.textContent, "btn_copy_info");
  assert.equal(f3.logEntries.at(-1).level, "warn");
  assert.match(f3.logEntries.at(-1).text, /无法核验/);

  f3.setLang("en");
  f3.ids.btnConfig.onclick();
  await f3.tick();
  await f3.tick();
  assert.equal(f3.ids.btnConfig.textContent, "btn_config");
  assert.equal(f3.logEntries.at(-1).level, "warn");
  assert.match(f3.logEntries.at(-1).text, /readback is unavailable/i);
});
