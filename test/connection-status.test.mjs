import "./support/isolation.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { panelFixture } from "./support/production-panel.mjs";
import { registerStatusTool, buildDiagnostics } from "../server/tools/status.mjs";

const project = { aeVersion: "27", projectAvailable: true, projectFile: null,
  scriptingFileNetworkEnabled: true, activeComp: null, loadErrors: [] };

function fixture() {
  let run;
  const state = {
    health: { ok: true, plugin: "ae-mcp-studio", version: "0.3.2" },
    host: project, calls: 0, dialogs: []
  };
  registerStatusTool({
    server: { getClientVersion: () => ({ name: "fixture", version: "1" }) },
    registerTool(name, schema, handler) { run = handler; }
  }, {
    getHealth: async () => state.health,
    callOp: async () => {
      state.calls++;
      if (state.host instanceof Error) throw state.host;
      return state.host;
    }
  }, { probeDialogs: async () => ({ dialogs: state.dialogs }), probePanel: () => null });
  state.read = async () => JSON.parse((await run({ includeToolsEnv: false })).content[0].text);
  return state;
}

test("panel busy, dialog, timeout and project recovery remain distinct", async () => {
  const f = fixture();
  f.health.busy = true;
  f.health.jsxStatus = project;
  const busy = await f.read();
  assert.equal(busy.connected, true);
  assert.equal(busy.ready, false);
  assert.equal(busy.record.result, "PANEL_BUSY");
  f.health.busy = false;
  f.dialogs = [{}];
  assert.equal((await f.read()).record.result, "HOST_BLOCKED");
  assert.equal(f.calls, 0);
  f.dialogs = [];
  f.host = Object.assign(new Error("private-token"), { code: "TIMEOUT" });
  const failed = await f.read();
  assert.equal(failed.connected, true);
  assert.equal(failed.ready, false);
  assert.equal(failed.record.errorCode, "TIMEOUT");
  assert.equal(failed.record.result, "PROJECT_UNCONFIRMED");
  assert.ok(!JSON.stringify(failed).includes("private-token"));
  for (f.host of [null, {}, { ...project, projectAvailable: false }, { ...project, projectAvailable: undefined }]) {
    assert.equal((await f.read()).ready, false);
  }
  f.host = project;
  const ok = await f.read();
  assert.equal(ok.ready, true);
  assert.equal(ok.record.client, "fixture 1");
  assert.equal(ok.record.target, "untitled");
  assert.ok(ok.record.elapsedMs >= 0);
  assert.equal(ok.diagnostics.issues[0].code, "NO_ACTIVE_COMP");
  f.host = { ...project, projectFile: "D:/private/demo.aep", activeComp: { name: "Scene" } };
  assert.equal((await f.read()).record.target, "demo.aep");
  f.health = { ok: true, plugin: "other" };
  assert.equal((await f.read()).connected, false);
});

test("distinguish missing installation evidence, probe uncertainty and version drift", () => {
  const inspect = opts => buildDiagnostics({ connected: false, ...opts }).issues;
  assert.deepEqual(inspect({ dialogs: { running: null } }).map(i => i.code), ["BRIDGE_DISCONNECTED"]);
  const issues = inspect({ dialogs: { supported: true, running: false }, panelInstalled: false,
    client: "Client 1", diskVersion: "9.9" });
  assert.ok(issues.some(i => i.code === "AE_NOT_RUNNING"));
  assert.ok(issues.some(i => i.code === "USER_PANEL_MISSING"));
  assert.match(issues.find(i => i.code === "SERVER_VERSION_CHANGED").fix, /Client 1/);
});

test("production panel reads status on bootstrap and refresh, clears stale success on failure", async () => {
  const f = panelFixture({ start: true });
  const text = id => f.elements.get(id).textContent;
  f.reply(0, { modules: [], loadErrors: [] });
  f.reply(1, { ok: true, data: project, projectTarget: { id: "one", file: null } });
  await f.flush();
  assert.match(text("statusText"), /READY|就绪/);
  assert.match(text("vHost"), /AE 27/);
  assert.match(text("vHost"), /Open a composition|请打开合成/);
  const read = f.panel.enqueueOp("op", { op: "status" }, 100);
  f.reply(2, { ok: false, error: { message: "failed" } });
  await read;
  assert.match(text("statusText"), /CHECK PROJECT|工程待确认/);
  const retry = f.panel.enqueueOp("op", { op: "status" }, 100);
  f.reply(3, { ok: true, data: { ...project, scriptingFileNetworkEnabled: false } });
  await retry;
  assert.match(text("statusText"), /PERMISSION OFF|权限关闭/);
});

test("loader identifies failed status module even if status cannot run", async () => {
  const f = panelFixture({ start: true });
  f.reply(0, { loadErrors: [{ module: "project_comp.jsx" }] });
  f.reply(1, { ok: false, error: { message: "unknown operation" } });
  await f.flush();
  assert.match(f.elements.get("vJsx").textContent, /project_comp.jsx/);
  assert.match(f.elements.get("statusText").textContent, /JSX/);
});
