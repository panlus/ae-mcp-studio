import { tempRoot } from "./support/isolation.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { createBridgeClient } from "../server/bridge-client.mjs";
import { createStudioHttpServer } from "../server/index.mjs";
import { loadHost } from "./support/production-host.mjs";
import { panelFixture } from "./support/production-panel.mjs";

// Exercise real SDK sessions through the bridge client and JSX dispatcher. Only
// CEP transport and native AE objects are substituted.
async function setup(t) {
  const { context, studio } = loadHost();
  const bridgeFile = path.join(tempRoot, "guard-bridge.json");
  fs.writeFileSync(bridgeFile, JSON.stringify({ host: "127.0.0.1", port: 1234, token: "abc", projectGuard: 1 }));
  const fixture = {
    open(name) {
      return context.app.project = {
        file: { fsName: path.join(tempRoot, name), exists: true }, rootFolder: {}, numItems: 0,
        comp: { id: 17, name: "Original", frameRate: 25, duration: 5 },
        saves: 0, save() { this.saves++; }
      };
    }
  };
  studio.findComp = () => context.app.project.comp;
  const server = createStudioHttpServer(createBridgeClient({
    bridgeFile,
    async fetchImpl(url, { body }) {
      assert.equal(new URL(url).pathname, "/op");
      context.AEMCP_STUDIO_readTextFile = () => body;
      const raw = context.AEMCP_STUDIO_runFile("in-memory");
      const req = JSON.parse(body);
      if (req.op === "status") await fixture.afterStatus?.();
      if (req.op === "project_info") await fixture.afterInfo?.();
      return new Response(raw);
    }
  }));
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const clients = [];
  t.after(async () => {
    await Promise.all(clients.map(async client => {
      await client.transport.terminateSession();
      await client.close();
    }));
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  });
  fixture.connect = async name => {
    const client = new Client({ name, version: "1.0" });
    clients.push(client);
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${server.address().port}/mcp`)));
    return async (action, label) => {
      const request = label ? { name: "ae_comp", arguments: { action, comp: "@id:17", name: label } }
        : { name: "ae_project", arguments: { action } };
      const result = await client.callTool(request);
      return JSON.parse(result.content[0].text);
    };
  };
  return fixture;
}

test("HTTP sessions keep separate targets and internal save checks cannot rebind them", async t => {
  const f = await setup(t);
  const a = await f.connect("client-A"), b = await f.connect("client-B");
  const original = f.open("A.aep");
  assert.equal((await a("info")).file, original.file.fsName);
  assert.equal((await b("modify", "unbound")).code, "PROJECT_UNCONFIRMED");
  assert.equal(original.comp.name, "Original");
  const other = f.open("B.aep");
  assert.equal((await b("info")).file, other.file.fsName);
  assert.equal((await b("modify", "allowed")).name, "allowed");
  assert.equal((await a("save")).code, "PROJECT_CHANGED");
  assert.equal(other.saves, 0);
  assert.equal((await a("modify", "stale")).code, "PROJECT_UNCONFIRMED");
  assert.equal(other.comp.name, "allowed");
  assert.equal((await a("info")).file, other.file.fsName);
  assert.equal((await a("modify", "new work")).name, "new work");
});

test("concurrent info cannot redirect an in-flight save after reopening the same path", async t => {
  const f = await setup(t);
  const call = await f.connect("client");
  const original = f.open("A.aep");
  assert.equal((await call("info")).file, original.file.fsName);
  // Same path defeats the old expectedProjectFile check. Rebind only AFTER
  // the save's internal status was read and BEFORE sending project_save.
  let reopened;
  f.afterStatus = async () => {
    f.afterStatus = null;
    reopened = f.open("A.aep");
    assert.equal((await call("info")).file, reopened.file.fsName);
  };
  assert.equal((await call("save")).code, "PROJECT_CHANGED");
  assert.equal(original.saves, 0);
  assert.equal(reopened.saves, 0);
  assert.equal((await call("save")).file, reopened.file.fsName);
  assert.equal(reopened.saves, 1);
});

test("an older project read that returns late cannot appear to confirm the wrong project", async t => {
  const f = await setup(t), call = await f.connect("client");
  f.open("A.aep");
  f.afterInfo = async () => {
    f.afterInfo = null;
    const latest = f.open("B.aep");
    assert.equal((await call("info")).file, latest.file.fsName);
  };
  assert.equal((await call("info")).code, "PROJECT_UNCONFIRMED");
  assert.equal((await call("modify", "new work")).name, "new work");
});

test("a queued edit and eval keep their original project through CEP dispatch", async () => {
  const panel = panelFixture(), host = loadHost();
  const project = file => ({ rootFolder: {}, file: { fsName: file }, comp: { id: 17, name: "Original" } });
  const app = host.context.app;
  host.studio.findComp = () => app.project.comp;
  app.project = project("A.aep");
  const target = host.run("status").projectTarget;
  const first = panel.panel.enqueueOp("op", { op: "status" }, 100);
  const args = { comp: "@id:17", name: "stale write" };
  const edit = panel.request("/op", { op: "comp_modify", args, expectedProject: target });
  const script = panel.request("/eval", { code: "app.project.comp.name='stale script';", expectedProject: target });
  await panel.flush();
  assert.equal(panel.request("/health", {}, "GET").res.body.queueLength, 2);
  app.project = project("Auto-Save/A 1.aep");
  panel.reply(0, host.run("status"));
  await first;
  host.hostEvents.length = 0;
  for (const [i, job] of [edit, script].entries()) {
    const [raw] = panel.files.values();
    assert.deepEqual(JSON.parse(raw).expectedProject, target);
    host.context.AEMCP_STUDIO_readTextFile = () => raw;
    panel.reply(i + 1, host.context.AEMCP_STUDIO_runFile("fixture"));
    await panel.flush();
    assert.equal(job.res.body.error.code, "PROJECT_CHANGED");
  }
  assert.deepEqual(host.hostEvents, [], "refuse before Undo or dialog suppression");
  assert.equal(app.project.comp.name, "Original");
  assert.equal(panel.files.size, 0);
  assert.equal(panel.panel.projectTarget(), null);
  const read = panel.panel.enqueueOp("op", { op: "project_info" }, 100);
  panel.reply(3, host.run("project_info"));
  await read;
  assert.equal(panel.panel.projectTarget().file, app.project.file.fsName);
});

test("ordinary changes keep the target; replaced untitled projects, Save As and recovered copies do not", () => {
  const host = loadHost(), app = host.context.app;
  app.project = { rootFolder: {}, numItems: 0, file: null };
  const untitled = host.run("status").projectTarget;
  app.project = { rootFolder: {}, numItems: 0, file: null };
  assert.equal(host.run("comp_create", {}, untitled).error.code, "PROJECT_CHANGED");
  app.project.file = { fsName: "D:/A.aep" };
  const a = host.run("project_info").projectTarget;
  app.project.dirty = true;
  app.project.revision = 7;
  app.project.file = { fsName: a.file };
  assert.deepEqual(host.run("status", {}, a).projectTarget, a);
  for (const file of ["D:/B.aep", "D:/Auto-Save/A 1.aep", "D:/A-restored.aep"]) {
    app.project.file = { fsName: file };
    for (const op of ["comp_modify", "batch_run", "render_frame", "render_bypass_restore", "__eval", "project_open"]) {
      const err = host.run(op, {}, a).error;
      assert.equal(err.code, "PROJECT_CHANGED", op);
      assert.equal(err.details.currentFile, file);
    }
  }
  assert.equal(host.run("comp_modify", {}, null).error.code, "PROJECT_UNCONFIRMED");
  assert.equal(host.run("render_frame", {}, null).error.code, "PROJECT_UNCONFIRMED");
});

test("a project change inside a batch stops even onError=continue", () => {
  const host = loadHost(), app = host.context.app;
  app.project = { rootFolder: {} };
  app.executeCommand = () => { app.project = { rootFolder: {} }; };
  let edits = 0;
  host.studio.ops.comp_create = () => { edits++; };
  const result = host.run("batch_run", { onError: "continue", steps: [
    { op: "app_command", args: { command: 1 } }, { op: "comp_create" }, { op: "comp_create" }
  ] }).data;
  assert.equal(result.results[1].code, "PROJECT_CHANGED");
  assert.equal(result.skipped, 1);
  assert.equal(edits, 0);
});

test("reconnect, missing protocol and an interrupted request cannot implicitly resume edits", async () => {
  const bridgeFile = path.join(tempRoot, "reconnect.json");
  function discover(token, projectGuard) {
    fs.writeFileSync(bridgeFile, JSON.stringify({ port: 1234, token, projectGuard }));
  }
  const host = loadHost();
  let sent = 0, interrupt = false;
  const bridge = createBridgeClient({ bridgeFile, async fetchImpl(url, { body }) {
    sent++;
    if (interrupt) throw new DOMException("lost reply", "AbortError");
    const { op, args, expectedProject } = JSON.parse(body);
    return new Response(JSON.stringify(host.run(op, args, expectedProject)));
  } });
  discover("old", 1);
  await bridge.callOp("status");
  discover("new", 1);
  await assert.rejects(bridge.evalJsx("return 1;"), { code: "PROJECT_UNCONFIRMED" });
  assert.equal(sent, 1);
  await bridge.callOp("status");
  interrupt = true;
  await assert.rejects(bridge.callOp("comp_modify"), { code: "TIMEOUT" });
  interrupt = false;
  await assert.rejects(bridge.callOp("comp_modify"), { code: "PROJECT_UNCONFIRMED" });
  discover("old-panel");
  await assert.rejects(bridge.callOp("comp_modify"), { code: "PROJECT_GUARD_UNAVAILABLE" });
  assert.equal(sent, 4);
});
