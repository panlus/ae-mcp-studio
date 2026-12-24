import "./support/isolation.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { loadHost } from "./support/production-host.mjs";

function fixture() {
  const host = loadHost();
  const comp = { id: 1, name: "C", width: 640, height: 360, duration: 10, pixelAspect: 1, layers: {} };
  host.studio.findComp = () => comp;
  host.studio.layerTypeName = () => "fixture";
  host.context.PropertyType = { PROPERTY: 1 };
  host.context.Shape = class Shape {};
  host.context.SolidSource = class SolidSource {};
  return { ...host, comp };
}

test("layer_create resolves parent before insertion and enables 3D before setting position", () => {
  const { comp, run } = fixture();
  const parent = { name: "existing" }, layers = [parent], writes = [];
  comp.numLayers = 1;
  comp.layer = i => layers[i - 1];
  comp.layers.addText = () => {
    const layer = { name: "new", threeDLayer: false, property: () => ({
      property: () => ({ setValue(v) { writes.push([layer.threeDLayer, ...v]); } })
    }) };
    layers.unshift(layer);
    comp.numLayers++;
    return layer;
  };
  assert.equal(run("layer_create", { type: "text", parent: 2 }).ok, false);
  assert.equal(run("layer_create", { type: "text", threeDLayer: false, position: [3, 4, 5] }).ok, false);
  assert.equal(layers.length, 1);
  const res = run("layer_create", { type: "text", parent: 1, threeDLayer: true, position: [3, 4, 5] });
  assert.equal(res.ok, true, JSON.stringify(res));
  assert.equal(layers[0].parent, parent);
  assert.equal(run("layer_create", { type: "text", position: [7, 8, 9] }).ok, true);
  assert.deepEqual(writes, [[true, 3, 4, 5], [true, 7, 8, 9]]);
});

test("failed layer configuration removes only the new layer and its proven new, unused solid source", () => {
  for (const type of ["solid", "null", "adjustment"]) {
    for (const mode of ["existing", "shared", "new", "other"]) {
      const { comp, run, context } = fixture();
      const actions = [];
      context.app.project = { numItems: 1, item: () => ({ id: 101 }) };
      const source = {
        id: mode === "existing" ? 101 : 102, mainSource: mode === "other" ? {} : new context.SolidSource(),
        get usedIn() { return mode === "shared" || !actions.length ? [comp] : []; },
        remove() { actions.push("source"); }
      };
      comp.layers.addSolid = comp.layers.addNull = () => ({
        source, property() { throw new Error("position denied"); }, remove() { actions.push("layer"); }
      });
      const res = run("layer_create", { type, position: [10, 20] });
      assert.equal(res.error.details.recovery, "restored", JSON.stringify(res));
      assert.match(res.error.message, /position denied/);
      assert.doesNotMatch(res.error.message, /Error: Error:/);
      assert.deepEqual(actions, mode === "new" ? ["layer", "source"] : ["layer"]);
    }
  }
});

test("mask_add and text_animator_add preflight before adding and discard failed configurations", () => {
  const { run, studio } = fixture();
  const actions = [];
  const masks = { addProperty() {
    actions.push("mask");
    return { remove() { actions.push("remove mask"); }, property: () => ({
      setValue() { throw new Error("mask denied"); }
    }) };
  } };
  const animators = { addProperty() {
    actions.push("animator");
    return { remove() { actions.push("remove animator"); }, property: () => ({
      numProperties: 1, property: () => ({ numProperties: 0, property: () => null })
    }) };
  } };
  studio.findLayer = () => ({ property: n => n === "ADBE Mask Parade" ? masks : { property: () => animators } });
  assert.equal(run("mask_add", { shape: { vertices: [] } }).ok, false);
  assert.equal(run("text_animator_add", { selectorType: "bad" }).ok, false);
  assert.deepEqual(actions, []);
  const mask = run("mask_add", { shape: "rect" });
  assert.match(mask.error.message, /mask denied/);
  assert.equal(mask.error.details.recovery, "restored");
  const animator = run("text_animator_add", { selectorParams: { missing: 7 } });
  assert.match(animator.error.message, /Selector param not found/);
  assert.equal(animator.error.details.recovery, "restored");
  assert.deepEqual(actions, ["mask", "remove mask", "animator", "remove animator"]);
});

function effectFixture({ matchName = "ADBE Slider Control", fail = false } = {}) {
  const host = fixture();
  let invalid = false;
  const actions = [];
  const control = { matchName: "ADBE Slider Control-0001", propertyType: 1, propertyValueType: "OneD", value: 47, numKeys: 0 };
  const src = new Proxy({
    matchName, name: "My Slider", enabled: false, numProperties: 2,
    property: i => i === 1 ? control : { ...control, numKeys: 2 }
  }, { get(obj, k) {
    if (invalid) throw new Error("Invalidated source reference");
    return obj[k];
  } });
  const dest = {
    matchName, propertyIndex: 2, property: i => ({ ...control, value: 0, setValue(v) {
      actions.push([i, v]);
      if (fail) throw new Error("copy rejected");
    } }), remove() { actions.push("remove"); }
  };
  const layers = [1, 2].map(id => ({ id, name: "L" + id, property: () => ({
    canAddProperty: () => true,
    addProperty() { actions.push("add " + id); invalid = id === 1; return dest; }
  }) }));
  host.studio.findLayer = (_, ref) => layers[ref - 1];
  host.studio.findEffectOnLayer = () => src;
  return { ...host, dest, actions };
}

test("effect_copy snapshots the source before indexed-group invalidation and only copies static properties", () => {
  for (const toLayer of [1, 2]) {
    const { run, dest, actions } = effectFixture();
    const res = run("effect_copy", { layer: 1, effect: 1, toLayer });
    assert.equal(res.ok, true, JSON.stringify(res));
    assert.equal(dest.name, "My Slider");
    assert.equal(dest.enabled, false);
    assert.deepEqual(actions, ["add " + toLayer, [1, 47]]);
  }
});

test("effect_copy blocks GUI hazards and cleans up a failed parameter write", () => {
  const blocked = effectFixture({ matchName: "Universe_Fixture" });
  for (const op of ["effect_add", "effect_copy"]) {
    const res = blocked.run(op, { layer: 1, effect: "Universe_Fixture" });
    assert.match(res.error.message, /GUI_HAZARD_EFFECT.*docs\/GUIDE.zh-CN.md/);
  }
  assert.deepEqual(blocked.actions, []);
  const failed = effectFixture({ fail: true });
  const res = failed.run("effect_copy", { layer: 1, effect: 1 });
  assert.equal(res.error.details.recovery, "restored");
  assert.match(res.error.message, /copy rejected/);
  assert.deepEqual(failed.actions, ["add 1", [1, 47], "remove"]);
});

test("add without a returned handle never removes a sibling and distinguishes unchanged from uncertain additions", () => {
  for (const changed of [false, true]) {
    const { run, studio } = fixture();
    let removes = 0;
    const masks = { numProperties: 1, property: () => ({ remove() { removes++; } }),
      addProperty() { if (changed) this.numProperties++; throw new Error("add failed"); }
    };
    studio.findLayer = () => ({ property: () => masks });
    const res = run("mask_add", { shape: "rect" });
    assert.equal(res.error.details.recovery, changed ? "incomplete" : "unchanged");
    assert.equal(removes, 0);
  }
});

test("a rejected first null removes only its newly created empty solids folder", () => {
  for (const [id, numItems, removed] of [[0,0,false],[1,0,false],[2,1,false],[2,0,true]]) {
    const { comp, run, context } = fixture();
    context.app.project = {numItems:1,item:() => ({id:1}),rootFolder:{id:0}};
    const folder = {id,numItems,removed:false,remove(){ this.removed = true; }};
    const source = {id:3,mainSource:new context.SolidSource(),usedIn:[],parentFolder:folder,remove(){}};
    comp.layers.addNull = () => ({source,property(){throw new Error("invalid position");},remove(){}});
    assert.equal(run("layer_create",{type:"null",position:[1,2]}).error.details.recovery,"restored");
    assert.equal(folder.removed, removed);
  }
});
