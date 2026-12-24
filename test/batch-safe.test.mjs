import "./support/isolation.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createStudioMcpServer } from "../server/index.mjs";
import { loadHost } from "./support/production-host.mjs";
import { registerBatchTool } from "../server/tools/batch.mjs";
import { registerEffectTool } from "../server/tools/effect.mjs";

const effectStep = { op: "effect_set", args: { layer: 1, effect: 1, params: { amount: 8, missing: 7 } } };
const rename = { op: "comp_modify", args: { name: "Renamed" } };

function fixture() {
  const f = loadHost();
  const comp = { id: 10, name: "Original", width: 1920, height: 1080, duration: 8, frameRate: 25 };
  const amount = { name: "amount", matchName: "amount", propertyType: 1, propertyValueType: "OneD",
    value: 2, setValue(v) { this.value = v; } };
  const fx = { propertyIndex: 1, name: "Glow", enabled: true, property: key => key === "amount" ? amount : null };
  f.context.PropertyType = { PROPERTY: 1 };
  f.studio.findComp = () => comp;
  f.studio.findLayer = () => ({ property: () => ({ property: () => fx }) });
  return { ...f, comp, amount };
}

test("AC-016 failed effect parameter counts once, preserves writes and obeys stop/continue", async () => {
  for (const onError of ["stop", "continue"]) {
    const f = fixture();
    const handlers = {};
    const server = { registerTool(name, spec, fn) { handlers[name] = fn; } };
    const bridge = { async callOp(op, args) {
      const result = f.run(op, args);
      assert.equal(result.ok, true, result.error?.message);
      return result.data;
    } };
    registerBatchTool(server, bridge);
    registerEffectTool(server, bridge);
    const reply = await handlers.ae_batch({ steps: [effectStep, rename], onError });
    const result = JSON.parse(reply.content[0].text);
    const stop = onError === "stop";
    assert.equal(reply.isError, true);
    assert.equal(result.status, "partial");
    assert.deepEqual([result.total, result.executed, result.succeeded, result.failed, result.skipped],
      stop ? [2, 1, 0, 1, 1] : [2, 2, 1, 1, 0]);
    assert.deepEqual(result.unexecuted, stop ? [{ index: 1, op: "comp_modify" }] : []);
    const first = result.results[0];
    assert.equal(first.ok, false);
    assert.equal(first.status, "partial");
    assert.deepEqual(first.data.results.map(p => p.ok), [true, false]);
    assert.deepEqual(first.data.written, ["params.amount"]);
    assert.equal(f.amount.value, 8);
    assert.equal(f.comp.name, stop ? "Original" : "Renamed");
    assert.deepEqual(f.hostEvents, ["beginSuppress", "beginUndo", "endUndo", "endSuppress"]);
    const direct = await handlers.ae_effect({ ...effectStep.args, action: "set", params: { missing: 9 } });
    assert.equal(direct.isError, true);
    assert.equal(JSON.parse(direct.content[0].text).status, "failed");
    const success = await handlers.ae_batch({ steps: [rename] });
    assert.ok(!success.isError);
    assert.equal(JSON.parse(success.content[0].text).succeeded, 1);
  }
});

test("a thrown setter stops the batch, while completed writes survive failed readback", () => {
  for (const op of ["effect_set", "property_set"]) {
    for (const stage of ["write", "readback"]) {
      const f = fixture();
      f.studio.resolveProperty = () => f.amount;
      const args = op === "effect_set" ? { layer: 1, effect: 1, params: { amount: 42 } } :
        { layer: 1, property: "amount", value: 42 };
      f.amount.setValue = function (value) {
        this.value = value;
        if (stage === "write") throw Error("host exception");
        Object.defineProperty(this, "name", { get() { throw Error("stale handle"); } });
      };
      const result = f.run("batch_run", { steps: [{ op, args }, rename], onError: "continue" }).data;
      assert.equal(f.amount.value, 42);
      assert.equal(result.status, stage === "write" ? "unknown" : "partial");
      assert.equal(result.skipped, stage === "write" ? 1 : 0);
      if (op === "effect_set") {
        assert.equal(result.results[0].data.results[0].phase, stage);
        assert.deepEqual(result.results[0].data.written, stage === "write" ? [] : ["params.amount"]);
      } else {
        assert.equal(result.results[0].details.status, result.status);
      }
    }
  }
});

test("AC-016 distinguishes thrown failures, skipped operations, and uncertain recovery", () => {
  const f = fixture();
  for (const op of ["unknown", "toString", "batch_run"]) {
    const out = f.run("batch_run", { steps: [{ op }, rename] }).data;
    assert.equal(out.status, "failed");
    assert.equal(out.skipped, 1);
    assert.equal(f.comp.name, "Original");
  }
  f.studio.ops.fixture = () => { throw Object.assign(new Error("injected"), { details: { recovery: "incomplete" } }); };
  const stopped = f.run("batch_run", { steps: [{ op: "fixture" }, rename], onError: "continue" }).data;
  assert.equal(stopped.status, "unknown");
  assert.equal(stopped.results[0].details.recovery, "incomplete");
  assert.equal(stopped.skipped, 1);
  assert.equal(f.comp.name, "Original");
  const normal = f.run("batch_run", { steps: [{ op: "unknown" }, rename], onError: "continue" }).data;
  assert.equal(normal.failed, 1);
  assert.equal(normal.succeeded, 1);
  assert.equal(f.comp.name, "Renamed");
});

test("AC-017 invalid comp requests do not rename; late rejection identifies changed and unattempted fields", () => {
  const f = fixture();
  for (const args of [{ width: -1 }, { height: 1.5 }, { frameRate: 0 }, { bgColor: [1, 0] }, { time: 12 }]) {
    const invalid = f.run("comp_modify", { name: "Unsafe", ...args });
    assert.equal(invalid.ok, false);
    assert.equal(f.comp.name, "Original");
  }
  Object.defineProperty(f.comp, "width", { get: () => 1920, set() { throw new Error("host rejected"); } });
  const args = { name: "First", width: 1280, height: 720 };
  const error = f.run("comp_modify", args).error;
  assert.equal(error.details.failedField, "width");
  assert.deepEqual(error.details.changed, [{ field: "name", before: "Original", after: "First" }]);
  assert.deepEqual(error.details.unexecuted, ["height"]);
  assert.equal(f.comp.height, 1080);
  const batch = f.run("batch_run", { steps: [{ op: "comp_modify", args: { ...args, name: "Second" } }, rename] }).data;
  assert.equal(batch.status, "partial");
  assert.equal(batch.results[0].details.changed[0].after, "Second");
  assert.equal(f.comp.name, "Second");
});

test("failed shape and effect additions remove only their own handle; same-name additions remain valid", () => {
  for (const op of ["shape_add_element", "shape_add_group", "shape_operator_add", "effect_add"]) {
    const f = fixture();
    const original = { name: "Echo" }, stack = [original];
    let reject = true;
    const container = {
      canAddProperty: () => true,
      get numProperties() { return stack.length; },
      addProperty(matchName) {
        const item = { matchName, propertyIndex: stack.length + 1, name: "Echo",
          get numProperties() { if (reject && op === "effect_add") throw new Error("metadata"); return 0; },
          property: k => k === "ADBE Vector Transform Group" ? item : null,
          remove() { stack.splice(stack.indexOf(this), 1); }
        };
        stack.push(item);
        return item;
      }
    };
    f.studio.findLayer = () => ({ property: () => container });
    const args = { layer: 1, element: "rect", operator: "trim", name: "Echo", effect: "ADBE Glow" };
    const error = f.run(op, { ...args, params: { missing: 5 }, transform: { missing: 8 } }).error;
    assert.equal(error.details.recovery, "restored");
    assert.deepEqual(stack, [original]);
    reject = false;
    assert.equal(f.run(op, args).ok, true);
    assert.equal(f.run(op, args).ok, true);
    assert.equal(stack.length, 3);
    assert.equal(stack[0], original);
  }
});

test("shape layer cleanup on late transform error; cleanup failure explicitly halts even continue", () => {
  const f = fixture();
  let count = 0, locked = false;
  f.comp.layers = { addShape() {
    count++;
    return { property() { throw new Error("injected"); }, remove() { if (locked) throw new Error("locked"); count--; } };
  } };
  const args = { type: "shape", position: [1, 2] };
  assert.equal(f.run("layer_create", args).error.details.recovery, "restored");
  assert.equal(count, 0);
  locked = true;
  const out = f.run("batch_run", { steps: [{ op: "layer_create", args }, rename], onError: "continue" }).data;
  assert.equal(out.status, "unknown");
  assert.match(out.results[0].details.cleanupError, /locked/);
  assert.equal(out.skipped, 1);
  assert.equal(count, 1);
  assert.equal(f.comp.name, "Original");
});

test("AC-016 real SDK exposes failed parameter and skipped step to MCP clients", async () => {
  const f = fixture();
  const server = createStudioMcpServer({ async callOp(op, args) {
    const result = f.run(op, args);
    assert.equal(result.ok, true);
    return result.data;
  } });
  const client = new Client({ name: "01A-batch", version: "0.0.0" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(a);
    await client.connect(b);
    const reply = await client.callTool({ name: "ae_batch", arguments: { steps: [effectStep, rename] } });
    const report = JSON.parse(reply.content[0].text);
    assert.equal(reply.isError, true);
    assert.equal(report.code, "BATCH_FAILED");
    assert.equal(report.results[0].data.results[1].ok, false);
    assert.equal(report.unexecuted[0].op, "comp_modify");
    assert.equal(f.comp.name, "Original");
    assert.equal(f.amount.value, 8);
  } finally {
    await client.close();
    await server.close();
  }
});

test("AC-017 a failed effect rename reports prior changes and leaves later steps untouched", () => {
  const f = fixture();
  const fx = f.studio.findLayer().property().property();
  Object.defineProperty(fx, "name", { get: () => "Glow", set() { throw new Error("read-only name"); } });
  const step = { op:"effect_set", args:{ ...effectStep.args, enabled:false, name:"New" } };
  const result = f.run("batch_run", {steps:[step,rename],onError:"continue"}).data;
  assert.equal(result.status, "unknown");
  assert.equal(result.skipped, 1);
  assert.deepEqual(result.results[0].details.written, ["enabled"]);
  assert.equal(result.results[0].details.paramsAttempted, false);
  assert.equal(f.amount.value, 2);
  assert.equal(f.comp.name, "Original");
});

test("3D parameters reject typos before mutation and retain direct/flat batch success fields", () => {
  const f = fixture();
  class Camera {}
  class Light {}
  Object.assign(f.context, { CameraLayer: Camera, LightLayer: Light, LightType: { SPOT: "spot" } });
  for (const [op, layer, field] of [
    ["scene3d_camera_set", new Camera(), "zoom"],
    ["scene3d_light_set", new Light(), "intensity"],
    ["scene3d_material_set", {}, "ambient"]
  ]) {
    Object.assign(layer, { name: "Target", threeDLayer: false, property: () => ({ property: () => f.amount }) });
    f.studio.findLayer = () => layer;
    const args = { layer: 1, params: { [field]: 42, typo: 3 } };
    if (op === "scene3d_light_set") args.lightType = "spot";
    f.amount.value = 2;
    const fail = f.run("batch_run", { steps: [{op, args}, rename] }).data;
    assert.match(fail.results[0].error, /typo/);
    assert.equal(fail.skipped, 1);
    assert.equal(f.amount.value, 2);
    assert.equal(layer.threeDLayer, false);
    assert.equal(layer.lightType, undefined);
    const success = f.run(op, {layer:1, [field]:24});
    assert.equal(success.ok, true, success.error?.message);
    assert.equal(f.amount.value, 24);
    if (field === "ambient") assert.deepEqual(success.data.updated, [field]);
    else assert.equal(success.data[field], 24);
  }
});

test("material failures report skipped fields and restore the 2D switch only on full failure", async () => {
  const f = fixture();
  const layer = { name: "Plane", threeDLayer: false, property: () => ({property: name =>
    name === "ADBE Ambient Coefficient" ? f.amount : null}) };
  f.studio.findLayer = () => layer;
  const item = { op: "scene3d_material_set", args: { layer:1, params:{ metal:20 } } };
  const stop = f.run("batch_run", { steps:[item, rename] }).data;
  assert.equal(stop.status, "failed");
  assert.equal(stop.results[0].data.skipped[0].key, "metal");
  assert.equal(stop.skipped, 1);
  assert.equal(layer.threeDLayer, false);
  const { registerScene3dTool } = await import("../server/tools/scene3d.mjs");
  let invoke;
  registerScene3dTool({registerTool(name, config, fn) { invoke = fn; }}, {
    async callOp(op,args) { return f.run(op,args).data; }
  });
  const direct = await invoke({action:"material_set", ...item.args});
  assert.equal(direct.isError, true);
  item.args.params.ambient = 30;
  const result = f.run("batch_run", { steps:[item, rename], onError:"continue" }).data;
  assert.deepEqual([result.status,result.failed,result.succeeded], ["partial",1,1]);
  assert.deepEqual(result.results[0].data.updated, ["ambient"]);
  assert.equal(result.results[0].data.convertedTo3D, true);
  assert.equal(layer.threeDLayer, true);
  assert.equal(f.comp.name, "Renamed");
});

test("nested camera errors and false MOGRT export stop a batch, a negative capability check does not", () => {
  const f = fixture();
  const child = { id:20, name:"Child", renderers:["ADBE Calder"], numLayers:1 };
  f.comp.layers = { precompose: () => child };
  f.studio.findFirstCamera = () => ({id:42});
  f.studio.findLayer = () => ({id:1, index:1});
  f.studio.linkCameraBetweenComps = () => ({expressionErrors:[{error:"Camera expression failed"}]});
  f.context.app.project = {file:{}};
  f.comp.exportAsMotionGraphicsTemplate = () => false;
  f.studio.resolveProperty = () => ({
    canAddToMotionGraphicsTemplate: () => false,
    addToMotionGraphicsTemplate: () => false
  });
  for (const op of ["scene3d_hybrid_precomp","scene3d_link_camera","mogrt_export","mogrt_param"]) {
    const out = f.run("batch_run", { steps:[{op,args:{layers:[1]}}, rename] }).data;
    assert.equal(out.results[0].data?.code, "SCENE_WRITE_FAILED", op);
    assert.deepEqual([out.failed,out.succeeded,out.skipped], [1,0,1]);
    assert.equal(f.comp.name, "Original");
  }
  const check = f.run("batch_run", { steps:[{op:"mogrt_param",args:{mode:"check"}},rename] }).data;
  assert.equal(check.results[0].data.canAdd, false);
  assert.equal(check.succeeded, 2);
});

test("batch refuses standalone project, rendering and restart operations before dispatch", () => {
  const f = fixture();
  const dispatched = [];
  for (const op of ["project_open","project_snapshot_prep","project_save","render_frame","render_bypass_restore","app_restart"]) {
    f.studio.ops[op] = () => { dispatched.push(op); };
    const out = f.run("batch_run", { steps:[{op,args:{confirm:true}},rename] }).data;
    assert.match(out.results[0].error, /separately/);
    assert.equal(out.failed, 1);
    assert.equal(out.skipped, 1);
  }
  assert.deepEqual(dispatched, []);
});

test("comp_modify preflights partial work areas, handles AE clamping, and accepts high frame rates", () => {
  const f = fixture(), c = f.comp;
  let start = 0, length = 3;
  Object.defineProperties(c,{
    frameDuration:{get:() => 1/c.frameRate},
    workAreaStart:{get:() => start, set(t) {
      start = Math.min(t,start + length - c.frameDuration);
      length = Math.min(length,c.duration - start);
    }},
    workAreaDuration:{get:() => length, set(v){length = v;}}
  });
  const r = f.run("comp_modify",{workAreaStart:5});
  assert.deepEqual([r.data.workAreaStart,r.data.workAreaDuration],[5,3]);
  for (const invalid of [{workAreaDuration:4},{workAreaStart:8},{workAreaDuration:0.02},{duration:0.01},{frameRate:1000}]) {
    assert.equal(f.run("comp_modify",{name:"Unsafe",...invalid}).ok,false);
    assert.equal(c.name,"Original");
  }
  assert.equal(f.run("comp_modify",{workAreaStart:7,workAreaDuration:1}).ok,true);
  assert.deepEqual([start,length],[7,1]);
  for (const frameRate of [120,240,999]) assert.equal(f.run("comp_modify",{frameRate}).data.frameRate,frameRate);
});
