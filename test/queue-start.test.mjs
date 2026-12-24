import "./support/isolation.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { z } from "zod";
import { tempRoot } from "./support/isolation.mjs";
import { loadHost } from "./support/production-host.mjs";
import { registerRenderQueueTool } from "../server/tools/render_queue.mjs";

const target = { comp: "@id:5", index: 1, outputPath: path.join(tempRoot, "宽屏 测试.mov") };

function fixture() {
  const f = loadHost();
  const files = new Set(), items = [], calls = [], progress = [];
  const states = { QUEUED: 10, DONE: 20, USER_STOPPED: 30, ERR_STOPPED: 40, UNQUEUED: 50 };
  class CompItem {
    id = 5; name = "宽屏"; width = 3840; height = 960; frameRate = 24000 / 1001; duration = 8;
    numLayers = 1; solo = true;
    layer() { return { id: 72, name: "前景", solo: this.solo }; }
  }
  const comp = new CompItem();
  f.context.CompItem = CompItem;
  f.context.RQItemStatus = states;
  f.context.File = class {
    constructor(name) { this.fsName = name; this.parent = { exists: true }; }
    get exists() { return files.has(this.fsName); }
  };
  const rq = {
    runs: 0, endState: states.DONE, get numItems() { return items.length; }, item(i) { return items[i - 1]; },
    items: { add(c) {
      let module = {
        templates: ["无损", "损坏"], file: null,
        applyTemplate(name) {
          if (name === "损坏") throw Error("template rejected by AE");
          module = { ...this, name }; // AE invalidates the original handle.
        }
      };
      const item = {
        comp: c, render: true, status: states.QUEUED, timeSpanStart: 0, timeSpanDuration: c.duration,
        templates: ["最佳设置"], applyTemplate(name) { this.rs = name; },
        numOutputModules: 1, outputModule() { return module; },
        remove() { items.splice(items.indexOf(this), 1); }
      };
      items.push(item);
      return item;
    } },
    render() { this.runs++; items.find(it => it.render).status = this.endState; }
  };
  Object.assign(f.context.app.project, { renderQueue: rq, numItems: 1, item: () => comp });
  const bridge = {
    async callOp(op, args, opts) {
      calls.push({ op, args, opts });
      const result = f.run(op, args);
      if (!result.ok) throw Error(result.error.message);
      return result.data;
    },
    reportProgress(data) { progress.push(data.phase); }
  };
  function tool(services) {
    let invoke;
    registerRenderQueueTool({ registerTool(name, spec, handler) {
      invoke = async args => {
        const reply = await handler(z.object(spec.inputSchema).parse(args));
        return { error: !!reply.isError, ...JSON.parse(reply.content[0].text) };
      };
    } }, bridge, services);
    return invoke;
  }
  return { ...f, comp, rq, states, files, items, calls, progress, tool };
}

test("localized templates and spans apply to the new item. Failed adds remove only their own handle", () => {
  const f = fixture();
  const added = f.run("rq_add", { ...target, rsTemplate: "最佳设置", omTemplate: "无损", timeSpanStart: 1, timeSpanDuration: 2 });
  assert.equal(added.data.index, 1);
  assert.equal(added.data.compId, 5);
  assert.equal(added.data.outputPath, target.outputPath);
  const [original] = f.items;
  assert.equal(original.rs, "最佳设置");
  assert.equal(original.outputModule().name, "无损");
  for (const extra of [{ template: "Missing" }, { omTemplate: "损坏" }, { rsTemplate: "Missing" }, { timeSpanStart: 9 }]) {
    const result = f.run("rq_add", { ...target, ...extra });
    assert.equal(result.error.details.recovery, "restored");
    assert.deepEqual(f.items, [original]);
  }
  assert.equal(f.run("rq_item_set", { ...target, render: false, template: "Missing" }).ok, false);
  const info = f.run("rq_list").data.items[0];
  assert.deepEqual([info.render, info.timeSpanStart, info.timeSpanDuration, info.statusName], [true, 1, 2, "QUEUED"]);
  assert.equal(f.rq.runs, 0);
});

test("queue start refuses hazardous effects in the render tree before launching AE", () => {
  const f = fixture();
  f.run("rq_add", target);
  const expected = f.run("rq_preflight", target).data;
  f.studio.scanThirdPartyEffects = () => [{ hazard: true, enabled: true, layerEnabled: true }];
  assert.match(f.run("rq_start", { ...target, expected }).error.message, /GUI_HAZARD_RENDER_BLOCKED/);
  assert.equal(f.rq.runs, 0);
});

test("start rechecks checked items, identity, spans, Solo and output at dispatch. No batch or project bypass", () => {
  const f = fixture();
  f.run("rq_add", target);
  const expected = f.run("rq_preflight", target).data;
  f.run("rq_add", target);
  const start = () => f.run("rq_start", { ...target, expected });
  assert.match(start().error.message, /Another render item/);
  f.items[1].render = false;
  const item = f.items[0];
  item.comp = { ...f.comp, id: 4 };
  assert.match(start().error.message, /composition changed/);
  item.comp = f.comp;
  f.comp.solo = false;
  assert.match(start().error.message, /changed since/);
  f.comp.solo = true;
  item.timeSpanDuration = 1;
  assert.match(start().error.message, /changed since/);
  item.timeSpanDuration = 8;
  f.files.add(target.outputPath);
  assert.match(start().error.message, /already exists/);
  f.files.clear();
  assert.match(f.run("rq_start", { ...target, outputPath: "other.mov", expected }).error.message, /path changed/);
  assert.equal(f.run("rq_start", { ...target, expected }, null).error.code, "PROJECT_UNCONFIRMED");
  const batch = f.run("batch_run", { steps: [{ op: "rq_start", args: { ...target, expected } }] }).data;
  assert.match(batch.results[0].error, /cannot run in a batch/);
  assert.equal(f.rq.runs, 0);
});

test("start blocks until native completion and verifies the actual span at fractional fps without an Undo group", async () => {
  const f = fixture();
  f.run("rq_add", { ...target, timeSpanStart: 1, timeSpanDuration: 2 });
  f.hostEvents.length = 0;
  const invoke = f.tool({ async verifyRenderOutput(file, expected) {
    assert.equal(f.rq.runs, 1);
    assert.equal(file, target.outputPath);
    assert.deepEqual(expected, { width: 3840, height: 960, frameRate: f.comp.frameRate, duration: 2 });
    return { verified: true };
  } });
  const result = await invoke({ action: "start", ...target, timeoutMs: 90000 });
  assert.equal(result.status, "DONE");
  assert.equal(result.verification.verified, true);
  assert.equal(result.engine, "queue");
  assert.deepEqual(result.solo, [{ id: 72, index: 1, name: "前景" }]);
  assert.deepEqual(f.progress, ["queue_ready", "verifying"]);
  assert.deepEqual(f.calls.map(c => c.op), ["rq_preflight", "rq_start"]);
  assert.equal(f.calls[1].opts.timeoutMs, 90000);
  assert.equal(f.hostEvents.includes("beginUndo"), false);
});

test("stopped or unreadable output is never a successful render, and never retried", async () => {
  for (const [state, code] of [["DONE", "OUTPUT_VERIFICATION_FAILED"], ["USER_STOPPED", "TASK_CANCELLED"], ["ERR_STOPPED", "RENDER_FAILED"]]) {
    const f = fixture();
    f.run("rq_add", target);
    f.rq.endState = f.states[state];
    let reads = 0;
    const invoke = f.tool({ async verifyRenderOutput() { reads++; throw Error("truncated video"); } });
    const result = await invoke({ action: "start", ...target });
    assert.equal(result.error, true);
    assert.equal(result.code, code);
    assert.equal(reads, state === "DONE" ? 1 : 0);
    assert.equal(f.rq.runs, 1);
  }
});

test("background action uses the separate renderer, never the GUI queue", async () => {
  const f = fixture();
  const args = { action: "aerender", comp: target.comp, outputPath: target.outputPath, omTemplate: "无损", timeoutMs: 90000 };
  const invoke = f.tool({ async renderBackground(received) { return { received }; } });
  assert.deepEqual((await invoke(args)).received, args);
  assert.deepEqual(f.calls, []);
});

test("batch cancellation observed between steps leaves completed writes and prior failures intact", () => {
  for (const fail of [false, true]) {
    const f = fixture();
    let writes = 0;
    f.studio.ops.stopHere = () => {
      writes++;
      f.files.add("cancel");
      if (fail) throw null;
      return { written: true };
    };
    const steps = Array.from({ length: 3 }, () => ({ op: "stopHere" }));
    const result = f.run("batch_run", { steps, onError: "continue", __cancelFile: "cancel" }).data;
    assert.equal(writes, 1);
    assert.equal(result.ok, false);
    assert.equal(result.cancelled, true);
    assert.equal(result.code, fail ? "BATCH_FAILED" : "TASK_CANCELLED");
    assert.equal(result.results[0].ok, !fail);
    assert.deepEqual(result.unexecuted.map(s => s.index), [1, 2]);
  }
});
