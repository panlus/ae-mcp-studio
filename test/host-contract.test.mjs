import "./support/isolation.mjs";
import fs from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import { loadHost, jsxRoot, plain } from "./support/production-host.mjs";

test("AC-091 production loader exactly covers its nine-file manifest and unique op registration", () => {
  const f = loadHost();
  assert.deepEqual(plain(f.studio.loadErrors), []);
  assert.deepEqual(f.loaded, ["vendor/json2.js", "core.jsx", "project_comp.jsx", "effect.jsx", "render_io.jsx", "layer_prop.jsx", "shape_text_mask.jsx", "scene3d_io.jsx", "phase3_io.jsx"]);
  assert.deepEqual(f.loaded.filter(p => p.endsWith(".jsx")).sort(), fs.readdirSync(jsxRoot).filter(p => p.endsWith(".jsx") && p !== "host.jsx").sort());
  // Current source has 125 literal registrations, including four panel_* operations.
  // Keep the historical report's 121-extractable-op claim separate from this live inventory.
  assert.equal(Object.keys(f.studio.ops).length, 125);
  assert.equal(new Set(f.registrations).size, f.registrations.length);
});

test("AC-091 missing module and duplicate op fixture failures are visible", () => {
  const missing = loadHost({ missing: ["effect.jsx"] });
  assert.match(missing.studio.loadErrors[0].message, /File not found/);
  assert.equal(missing.studio.modules.includes("effect.jsx"), false);
  const duplicate = loadHost({ append: { "phase3_io.jsx": '\nAEMCP_STUDIO.registerOp("keyframe_set", function () {}, false);' } });
  assert.match(duplicate.studio.loadErrors[0].message, /Duplicate op/);
});

test("AC-090 production host unknown operation returns an error and closes Undo/suppression", () => {
  const f = loadHost();
  const result = f.run("WP00_UNKNOWN");
  assert.equal(result.ok, false);
  assert.match(result.error.message, /Unknown host operation: WP00_UNKNOWN/);
  assert.deepEqual(f.hostEvents, ["beginSuppress", "beginUndo", "endUndo", "endSuppress"]);
});

test("link_camera rejects same-comp light sync before writes and still links separate comps", () => {
  const f = loadHost(), writes = [];
  let nextId = 20;
  const group = { property: name => ({ canSetExpression: true, propertyIndex: 1,
    set expression(value) { writes.push([name, value]); } }) };
  class Camera { constructor() { this.id = ++nextId; this.name = "Camera"; this.parent = null; } property() { return group; } }
  class Light { constructor(name) { this.id = ++nextId; this.name = name; this.lightType = "POINT"; } property() { return group; } }
  Object.assign(f.context, { CameraLayer: Camera, LightLayer: Light, LightType: { SPOT: "SPOT", PARALLEL: "PARALLEL" } });
  function comp(id, lights) {
    const layers = [new Camera(), ...lights.map(name => new Light(name))];
    return { id, name: "Comp" + id, width: 1920, height: 1080, get numLayers() { return layers.length; }, layer: i => layers[i - 1],
      layers: { addLight(name) {
        if (layers.length > 8) throw new Error("Unbounded light insertion in fixture");
        writes.push(["addLight", name]); const light = new Light(name); layers.unshift(light); return light;
      } } };
  }
  const source = comp(1, ["Key", "Fill"]), target = comp(2, []);
  f.studio.findComp = ref => ref === "target" ? target : source;
  f.studio.findFirstCamera = c => { for (let i = 1; i <= c.numLayers; i++) if (c.layer(i) instanceof Camera) return c.layer(i); };
  f.studio.findPrecompLayerName = () => null;
  const same = f.run("scene3d_link_camera", { comp: "source", masterComp: "source-alias", syncLights: true });
  assert.equal(same.ok, false);
  assert.match(same.error.message, /different source and target/);
  assert.deepEqual(writes, []);
  assert.equal(source.numLayers, 3);
  const linked = f.run("scene3d_link_camera", { comp: "target", masterComp: "source", syncLights: true });
  assert.equal(linked.ok, true, linked.error?.message);
  assert.equal(linked.data.syncedLights.length, 2);
  assert.equal(target.numLayers, 3);
  assert.equal(source.numLayers, 3);
  assert.equal(writes.filter(([kind]) => kind === "addLight").length, 2);
  assert.ok(writes.some(([kind, value]) => kind === "ADBE Position" && value.includes("valueAtTime")));
});

test("AC-091/092 real AE load, source-line readback and native key fidelity", { skip: "No authorized disposable AE instance/AEP. Require isolated identity, before/after readback and target-frame inspection; stop on identity drift or unexpected write. VM is not AE." }, () => {});
