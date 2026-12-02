import "./support/isolation.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { panelFixture } from "./support/production-panel.mjs";

test("F-QUEUE production panel serializes A/B and ignores a duplicate late callback", async () => {
  const f = panelFixture();
  const a = f.panel.enqueueOp("op", { op: "A" }, 100);
  const b = f.panel.enqueueOp("op", { op: "B" }, 100);
  assert.equal(f.callbacks.length, 1);
  f.reply(0); await a;
  assert.equal(f.callbacks.length, 2);
  f.reply(0); // old callback cannot finish B
  assert.equal(f.request("/health", {}, "GET").res.body.activeOp, "B");
  f.reply(1); await b;
  assert.equal(f.files.size, 0);
  assert.equal(f.request("/health", {}, "GET").res.body.busy, false);
});

test("BUG-001 disconnected queued HTTP calls never dispatch; normal body close stays queued", async () => {
  for (const route of ["/op", "/eval", "/reload"]) {
  const f = panelFixture();
  const a = f.panel.enqueueOp("op", { op: "A" }, 100);
  const b = f.request(route, { op: "B", code: "1", timeoutMs: 100 });
  await f.flush();
  b.req.emit("close"); // A complete request body is not a lost client.
  assert.equal(f.request("/health", {}, "GET").res.body.queueLength, 1);
  b.res.destroyed = true;
  if (route === "/op") b.req.emit("aborted");
  else b.res.emit("close");
  f.reply(0); await a; await f.flush();
  assert.equal(f.callbacks.length, 1);
  assert.equal(b.req.listenerCount("aborted"), 0);
  assert.equal(b.res.listenerCount("close"), 0);
  assert.equal(b.res.body, null);
  }
});

test("BUG-002 timeout keeps the active slot and request file until the host callback", async () => {
  const f = panelFixture();
  const a = f.panel.enqueueOp("op", { op: "A" }, 10).catch(e => e);
  const b = f.panel.enqueueOp("op", { op: "B" }, 100);
  f.tick(10); assert.match((await a).message, /timeout/);
  assert.equal(f.callbacks.length, 1);
  assert.equal(f.files.size, 1);
  assert.equal(f.request("/health", {}, "GET").res.body.activeOp, "A");
  f.reply(0);
  assert.equal(f.callbacks.length, 2);
  f.reply(0); // Late duplicate must neither free B nor remove B's request file.
  assert.equal(f.files.size, 1);
  assert.equal(f.request("/health", {}, "GET").res.body.activeOp, "B");
  f.reply(1); await b;
  assert.equal(f.files.size, 0);
  assert.equal(f.request("/health", {}, "GET").res.body.busy, false);
});

test("BUG-002 HTTP and UI reset drop waiting jobs without releasing the active host", async () => {
  for (const viaUI of [false, true]) {
  const f = panelFixture();
  const a = f.panel.enqueueOp("op", { op: "A" }, 100).catch(e => e);
  const b = f.panel.enqueueOp("op", { op: "B" }, 100).catch(e => e);
  if (viaUI) { f.click("btnReset"); }
  else {
    const reset = f.request("/reset-queue").res;
    await f.flush();
    assert.equal(reset.status, 200);
    assert.equal(reset.body.dropped, 1);
    assert.equal(reset.body.clearedActive, null);
  }
  assert.match((await b).message, /reset/i);
  assert.equal(f.request("/health", {}, "GET").res.body.busy, true);
  const c = f.panel.enqueueOp("op", { op: "C" }, 100);
  assert.equal(f.callbacks.length, 1);
  f.reply(0); await a;
  assert.equal(f.callbacks.length, 2);
  assert.equal(f.request("/health", {}, "GET").res.body.activeOp, "C");
  f.reply(1); await c;
  assert.equal(f.files.size, 0);
  }
});

test("explicit HTTP force and timed-out UI reset release the slot without replay or stale callback interference", async () => {
  for (const viaUI of [false, true]) {
    const f = panelFixture();
    const a = f.panel.enqueueOp("op", { op: "A" }, 10).catch(e => e);
    const b = f.panel.enqueueOp("op", { op: "B" }, 100).catch(e => e);
    if (viaUI) { f.tick(10); f.click("btnReset"); }
    else {
      const reset = f.request("/reset-queue", { force: true }).res;
      await f.flush();
      assert.equal(reset.body.clearedActive, "A");
      assert.equal(reset.body.dropped, 1);
    }
    assert.match((await a).message, /timeout|manually released/);
    assert.match((await b).message, /reset/i);
    assert.equal(f.request("/health", {}, "GET").res.body.busy, false);
    assert.equal(f.files.size, 1); // Old host may still need its request file.
    const c = f.panel.enqueueOp("op", { op: "C" }, 100);
    assert.equal(f.callbacks.length, 2);
    f.reply(0); f.reply(0);
    assert.equal(f.request("/health", {}, "GET").res.body.activeOp, "C");
    assert.equal(f.files.size, 1);
    f.reply(1); await c;
    assert.equal(f.files.size, 0);
  }
  const f = panelFixture();
  const a = f.panel.enqueueOp("op", { op: "A" }, 10).catch(e => e);
  f.tick(10); await a;
  for (const body of [{}, { force: "true" }]) {
    const reset = f.request("/reset-queue", body).res;
    await f.flush();
    assert.equal(reset.body.clearedActive, null);
    assert.equal(f.request("/health", {}, "GET").res.body.activeOp, "A");
  }
  f.reply(0);
});

test("BUG-015 generic eval error rejects without replay and allows the next queued job", async () => {
  const f = panelFixture();
  const a = f.panel.enqueueOp("op", { op: "write_once" }, 100).catch(e => e);
  f.reply(0, "EvalScript error."); // possible write has already happened in the fake host
  assert.match((await a).message, /EvalScript error/);
  assert.equal(f.callbacks.length, 1);
  const b = f.panel.enqueueOp("op", { op: "B" }, 100);
  f.reply(0, "EvalScript error.");
  assert.equal(f.callbacks.length, 2);
  assert.equal(f.request("/health", {}, "GET").res.body.activeOp, "B");
  f.reply(1); await b;
  assert.equal(f.files.size, 0);
});

test("host bootstrap and explicit reload remain serial; timeout during load cannot replay a request", async () => {
  for (const reload of [false, true]) {
    for (const timeout of [false, true, "force"]) {
      const f = panelFixture();
      const a = f.panel.enqueueOp(reload ? "reload" : "op", { op: reload ? "__reload" : "A" }, 10).catch(e => e);
      if (!reload) f.reply(0, "__NO_HOST__");
      const boot = reload ? 0 : 1;
      assert.match(f.callbacks[boot].script, /evalFile/);
      if (timeout) {
        if (timeout === "force") { f.request("/reset-queue", { force: true }); await f.flush(); }
        else f.tick(10);
        assert.match((await a).message, /timeout|manually released/);
        assert.equal(f.request("/health", {}, "GET").res.body.busy, timeout !== "force");
      }
      f.reply(boot, "loaded");
      f.reply(boot, "loaded");
      if (timeout) assert.equal(f.callbacks.length, boot + 1);
      else {
        assert.equal(f.callbacks.length, boot + 2);
        f.reply(boot + 1); assert.equal((await a).ok, true);
      }
      assert.equal(f.files.size, 0);
      assert.equal(f.request("/health", {}, "GET").res.body.busy, false);
    }
  }
});
