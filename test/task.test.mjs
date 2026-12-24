import { tempRoot } from "./support/isolation.mjs";
import { panelFixture } from "./support/production-panel.mjs";
import { loadHost } from "./support/production-host.mjs";
import { createBridgeClient } from "../server/bridge-client.mjs";
import { registerRenderQueueTool } from "../server/tools/render_queue.mjs";
import { verifyRenderOutput } from "../server/services/render-output.mjs";
import { createStudioMcpServer } from "../server/index.mjs";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import test from "node:test";

const target = { id: "fake-project", file: "D:/scene.aep" };
const reply = (data, status = 200) => new Response(JSON.stringify(data), { status });
function bridgeWith(fetchImpl, more = {}) {
  const bridgeFile = path.join(tempRoot, randomUUID() + ".json");
  fs.writeFileSync(bridgeFile, JSON.stringify({
    port: 12345, token: "fake-capability", taskProtocol: 1, projectGuard: 1, dialogPolicy: "whitelist"
  }));
  return createBridgeClient({ bridgeFile, fetchImpl, receiptIntervalMs: 2, ...more });
}

async function connect(t, bridge) {
  const server = createStudioMcpServer(bridge);
  const client = new Client({ name: "same-name", version: "1" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  await client.connect(b);
  t.after(async () => { await client.close(); await server.close(); });
  return async (name, args) => {
    const out = await client.callTool({ name, arguments: args });
    return JSON.parse(out.content[0].text);
  };
}

async function done(call, taskId) {
  for (let i = 0; i < 80; i++) {
    const task = await call("ae_task", { action: "result", taskId });
    if (task.finishedAt) return task;
    await delay(5);
  }
  assert.fail("task never settled");
}

function setupPanel() {
  const f = panelFixture();
  const send = async (url, { body }) => {
    const { res } = f.request(new URL(url).pathname, JSON.parse(body));
    if (!res.writableEnded) await new Promise(resolve => res.once("close", resolve));
    return reply(res.body, res.status);
  };
  return { f, bridge: bridgeWith(send) };
}

test("same client name, independent sessions: cancel exactly the queued job, preserve the running and other jobs", async t => {
  const { f, bridge } = setupPanel();
  const a = await connect(t, bridge), b = await connect(t, bridge);
  const submit = (call, requestKey, code) => call("ae_eval_jsx", { code, requestKey, background: true });
  const one = await submit(a, "one", "first");
  const two = await submit(a, "two", "second");
  const three = await submit(b, "two", "third");
  assert.equal((await a("ae_task", { action: "status", taskId: two.taskId })).state, "queued");
  assert.equal((await b("ae_task", { action: "cancel", taskId: two.taskId })).code, "TASK_NOT_FOUND");
  assert.equal((await submit(a, "two", "different")).code, "REQUEST_KEY_CONFLICT");
  assert.equal((await submit(a, "two", "second")).taskId, two.taskId);
  await a("ae_task", { action: "cancel", taskId: two.taskId });
  const cancelled = await done(a, two.taskId);
  assert.equal(cancelled.state, "cancelled");
  assert.deepEqual(cancelled.progress.unexecuted, ["eval_jsx"]);
  f.reply(0, { ok: true, data: { result: 1 } });
  assert.equal((await done(a, one.taskId)).result.result, 1);
  assert.equal(f.callbacks.length, 2);
  f.reply(1, { ok: true, data: { result: 3 } });
  assert.equal((await done(b, three.taskId)).result.result, 3);
  assert.equal((await submit(a, "two", "second")).taskId, two.taskId);
  assert.equal(f.callbacks.length, 2);
});

test("a timed-out call returns a receipt, retains its late callback and does not replay", async t => {
  const { f, bridge } = setupPanel();
  const call = await connect(t, bridge);
  const args = { code: "once", requestKey: "once", timeoutMs: 20 };
  const waiting = call("ae_eval_jsx", args);
  await delay(10);
  f.tick(21);
  const out = await waiting;
  assert.equal(out.code, "TIMEOUT");
  const taskId = out.details.taskId;
  assert.equal((await call("ae_task", { action: "status", taskId })).state, "awaiting_callback");
  f.reply(0, { ok: true, data: { result: "真实回调" } });
  f.reply(0, { ok: true, data: { result: "duplicate" } });
  const task = await done(call, taskId);
  assert.equal(task.result.result, "真实回调");
  assert.equal((await call("ae_eval_jsx", args)).taskId, taskId);
  assert.equal(f.callbacks.length, 1);
  assert.doesNotMatch(JSON.stringify(task), /fake-capability/);
});

test("cancel overtaking the POST prevents dispatch, active batch cancellation uses its own marker", async () => {
  const f = panelFixture(), ticket = randomUUID();
  f.request("/task", { ticket, cancel: true });
  await f.flush();
  const slow = f.request("/op", { op: "rq_start", ticket });
  await f.flush();
  assert.equal(slow.res.body.error.code, "TASK_CANCELLED");
  assert.equal(f.callbacks.length, 0);
  const active = randomUUID();
  f.request("/op", { op: "batch_run", ticket: active, args: { __cancelFile: "untrusted" } });
  await f.flush();
  const marker = JSON.parse([...f.files.values()][0]).args.__cancelFile;
  f.request("/task", { ticket: active, cancel: true });
  await f.flush();
  assert.match(marker, /ae-studio-stop-/);
  assert.equal(f.files.get(marker), "cancel");
  f.reply(0);
  assert.equal(f.files.size, 0);
});

test("late preflight cannot launch a render even if receipt already finished, transient receipt loss is recoverable", async t => {
  let reads = 0;
  const calls = [];
  const bridge = bridgeWith(async (url, { body }) => {
    if (url.endsWith("/task")) {
      if (++reads === 1) throw Error("transient receipt read");
      return reply({ state: "finished", result: { ok: true, data: { width: 640, outputPath: path.join(tempRoot, "late.mov") } } });
    }
    calls.push(JSON.parse(body).op);
    return reply({ error: { code: "TIMEOUT", message: "late" } }, 500);
  });
  const call = await connect(t, bridge);
  const first = await call("ae_render_queue", { action: "start", index: 1, comp: "@id:3", outputPath: path.join(tempRoot, "late.mov") });
  const result = await done(call, first.details.taskId);
  assert.equal(result.state, "failed");
  assert.deepEqual(result.progress.unexecuted, ["rq_start"]);
  assert.deepEqual(calls, ["rq_preflight"]);
});

for (const scenario of ["cancel during decode", "late DONE", "cancel during render", "cancel during late decode"]) {
  test("queue verification: " + scenario, async () => {
    const outputPath = path.join(tempRoot, randomUUID() + ".mov");
    const meta = { outputPath, width: 640, height: 360, frameRate: 25, duration: 1 };
    const rendered = { ok: true, data: { ...meta, status: "DONE" } };
    const ops = [];
    const bridge = bridgeWith(async (url, { body }) => {
      if (url.endsWith("/task")) return reply({ state: "finished", result: rendered });
      const { op } = JSON.parse(body);
      ops.push(op);
      if (op === "rq_preflight") return reply({ ok: true, data: meta });
      fs.writeFileSync(outputPath, "rendered");
      if (scenario === "cancel during render") await cancel();
      if (scenario.includes("late")) return reply({ error: { code: "TIMEOUT", message: "late" } }, 500);
      return reply(rendered);
    });
    let invoke, taskId;
    const cancel = () => bridge.inspectTask({ action: "cancel", taskId });
    const run = async (cmd, argv, { signal }) => {
      if (argv.includes("-show_entries")) {
        return { stdout: JSON.stringify({ streams: [{ ...meta, avg_frame_rate: "25/1" }] }) };
      }
      if (scenario.includes("decode")) await cancel();
      signal.throwIfAborted();
      return { stdout: "frame=25\nprogress=end\n" };
    };
    registerRenderQueueTool({ registerTool(name, schema, handler) { invoke = handler; } }, bridge, {
      verifyRenderOutput: (file, expected, options) => verifyRenderOutput(file, expected, { ...options, ffmpegPath: "ffmpeg", run })
    });
    const args = { action: "start", index: 1, comp: "@id:3", outputPath, background: true };
    const receipt = await bridge.runTool("ae_render_queue", args, () => invoke(args));
    taskId = JSON.parse(receipt.content[0].text).taskId;
    const job = await done((_, query) => bridge.inspectTask(query), taskId);
    assert.deepEqual(ops, ["rq_preflight", "rq_start"]);
    assert.equal(fs.readFileSync(outputPath, "utf8"), "rendered");
    assert.equal(!!job.cancelRequested, scenario.startsWith("cancel"));
    if (scenario.includes("decode")) {
      assert.equal(job.state, "cancelled");
      assert.equal(job.result.code, "TASK_CANCELLED");
      assert.equal(job.result.details.render.status, "DONE");
      assert.equal(job.result.details.verified, false);
    } else {
      assert.equal(job.state, "completed");
      assert.equal(job.result.verification.verified, true);
    }
  });
}

test("lost host receipt remains unknown, and multiple AE instances never auto-dismiss a dialog", async t => {
  let clicks = 0, posts = 0;
  const bridge = bridgeWith(async (url, { signal }) => {
    if (url.endsWith("/task")) return reply({ state: "missing" });
    posts++;
    return new Promise((resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
  }, { watchdogDelayMs: 5, watchdogIntervalMs: 10,
    detectDialogs: async () => ({ processCount: 2, dialogs: [{ handle: "0xBAD", title: "Particular sprite exceeds 500" }] }),
    dismissDialog: async () => { clicks++; return { dismissed: true }; }
  });
  const call = await connect(t, bridge);
  const args = { requestKey: "lost", code: "test" };
  const out = await call("ae_eval_jsx", args);
  assert.equal(out.code, "BLOCKED_BY_DIALOG");
  const result = await done(call, out.taskId);
  assert.equal(result.state, "unknown");
  assert.deepEqual(result.progress.pending, ["eval_jsx"]);
  assert.equal((await call("ae_eval_jsx", args)).taskId, out.taskId);
  assert.equal(clicks, 0);
  assert.equal(posts, 1);
});

test("recently completed slow request survives 48 faster requests and keeps its project", async () => {
  let resolve;
  const bridge = bridgeWith(async () => reply({ ok: true, data: { file: target.file }, projectTarget: target }));
  await bridge.callOp("project_info");
  const ok = { content: [{ type: "text", text: '{"success":true}' }] };
  const run = () => new Promise(r => { resolve = r; });
  const args = { requestKey: "slow", background: true };
  const taskId = JSON.parse((await bridge.runTool("ae_batch", args, run)).content[0].text).taskId;
  for (let i = 0; i < 48; i++) await bridge.runTool("ae_layer", {}, async () => ok);
  resolve(ok);
  await delay(0);
  const task = await bridge.inspectTask({ action: "result", taskId });
  assert.equal(task.state, "completed");
  assert.deepEqual(task.project, target);
  assert.equal(JSON.parse((await bridge.runTool("ae_batch", args, () => assert.fail("replayed"))).content[0].text).taskId, taskId);
});

test("background render metadata cannot be used without a confirmed project", () => {
  const f = loadHost();
  assert.equal(f.run("aerender_preflight", { comp: "A" }, null).error.code, "PROJECT_UNCONFIRMED");
});

test("shared effects restore before a competing precomp edit, footage replacement and save", async () => {
  const f = panelFixture();
  const job = (op, args = {}) => f.panel.enqueueOp("op", { op, args }, 60000);
  const render = job("render_frame", { requestId: "one" });
  const writes = ["layer_set", "footage_replace", "project_save"].map(op => job(op));
  f.reply(0, { ok: true, data: { pendingBypassRestore: 1 } });
  await render;
  assert.equal(f.callbacks.length, 1);
  const restore = job("render_bypass_restore", { requestId: "one" });
  assert.equal(f.request("/health", {}, "GET").res.body.activeOp, "render_bypass_restore");
  f.reply(1);
  await restore;
  for (const [i, op] of ["layer_set", "footage_replace", "project_save"].entries()) {
    assert.equal(f.request("/health", {}, "GET").res.body.activeOp, op);
    f.reply(i + 2);
    await writes[i];
  }
});
