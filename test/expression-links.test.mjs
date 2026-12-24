import "./support/isolation.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { loadHost } from "./support/production-host.mjs";

function group(name, matchName, children = [], named = []) {
  children.forEach((item, i) => { item.propertyIndex = i + 1; });
  return {
    name, matchName, children, propertyType: 2,
    get numProperties() { return children.length; },
    property(key) {
      if (typeof key === "number") return children[key - 1];
      return children.concat(named).find(item => item.name === key || item.matchName === key);
    }
  };
}

function fixture() {
  const f = loadHost(), writes = [], comps = [];
  class CompItem {}
  Object.assign(f.context, { CompItem, AVLayer: class {}, PropertyType: { PROPERTY: 1, NAMED_GROUP: 2, INDEXED_GROUP: 3 } });
  const project = f.context.app.project;
  Object.assign(project, { item: i => comps[i - 1], itemByID: id => comps.find(c => c.id === id),
    layerByID: id => comps.flatMap(c => c.layers).find(l => l.id === id) });
  Object.defineProperty(project, "numItems", { get: () => comps.length });
  function comp(id, name) {
    const c = Object.assign(new CompItem(), { id, name, duration: 10, layers: [], layer(i) { return this.layers[i - 1]; } });
    Object.defineProperty(c, "numLayers", { get: () => c.layers.length });
    comps.push(c);
    return c;
  }
  function prop(name, matchName, text = "", enabled = false, error = "") {
    return {
      name, matchName, propertyType: 1, canSetExpression: true, value: 45, expressionError: error,
      get expression() { return text; }, set expression(v) { writes.push(["expression", v]); text = v; },
      get expressionEnabled() { return enabled; }, set expressionEnabled(v) { writes.push(["enabled", v]); enabled = v; }
    };
  }
  function layer(c, id, name) {
    const opacity = prop("不透明度", "ADBE Opacity");
    const tr = group("变换", "ADBE Transform Group", [opacity]);
    const l = Object.assign(group(name, "ADBE AV Layer", [], [tr]),
      { id, index: c.layers.length + 1, containingComp: c, inPoint: 0, outPoint: 8, tr, opacity });
    c.layers.push(l);
    return l;
  }
  const dest = comp(7, "Main"), source = comp(8, '源"合成\\\u2028');
  project.activeItem = dest;
  const to = layer(dest, 21, "Title"), from = layer(source, 42, '控制"层\\\n');
  const target = { comp: "@id:7", layer: "@id:21", property: "opacity" };
  const link = { comp: "@id:8", layer: "@id:42", property: "opacity" };
  function set(src = link, override = {}) { return f.run("expression_set", { ...target, link: src, ...override }); }
  return { ...f, comp, layer, prop, dest, source, to, from, link, set, writes };
}

test("AC-047 resolves source IDs to escaped names and matchNames before writing", () => {
  const f = fixture();
  const result = f.set();
  assert.equal(result.ok, true, result.error?.message);
  const text = result.data.expression;
  assert.doesNotMatch(text, /@id:|[\r\n\u2028\u2029]/);
  // Evaluate the generated selectors independently of the production resolver.
  const value = vm.runInNewContext(text, {
    comp: name => name === f.source.name && {
      layer: layerName => layerName === f.from.name && (key => f.from.property(key).property.bind(f.from.tr))
    }
  });
  assert.equal(value, f.from.opacity);
  assert.deepEqual(f.writes, [["expression", text]]);
  assert.equal(f.set({ comp: f.source.name, layer: f.from.name, property: "ADBE Transform Group.ADBE Opacity" }).data.expression, text);
});

test("AC-047 keeps thisComp, numeric layer names, indices and raw expressions distinct", () => {
  const f = fixture();
  f.layer(f.dest, 22, "1");
  const byName = f.set({ layer: "1", property: "opacity" });
  assert.match(byName.data.expression, /^thisComp\.layer\("1"\)/);
  assert.match(f.set({ layer: 2, property: "opacity" }).data.expression, /^thisComp\.layer\(2\)/);
  assert.equal(f.set({ comp: "@id:7", layer: "@id:22", property: "opacity" }).data.expression, byName.data.expression);
  assert.equal(f.set({ layer: "missing" }, { expression: "value + 4" }).data.expression, "value + 4");
});

test("AC-047 refuses stale, wrong-comp, malformed or ambiguous links before any setter", () => {
  const f = fixture();
  const invalid = [ { layer: "@id:21" }, { layer: "@id:42suffix" }, { comp: "@id:8!" }, { comp: "@id:99" },
    { property: "ADBE Transform Group.missing" }, { property: "ADBE Transform Group" } ];
  for (const patch of invalid) assert.equal(f.set({ ...f.link, ...patch }, { enabled: true }).ok, false);
  f.layer(f.dest, 22, "Title");
  assert.match(f.set(f.link, { layer: "Title" }).error.message, /Ambiguous.*layer/);
  f.layer(f.source, 43, f.from.name);
  assert.match(f.set().error.message, /Ambiguous.*layer/);
  assert.match(f.set({ ...f.link, layer: f.from.name }).error.message, /Ambiguous.*layer/);
  const duplicate = f.comp(9, f.source.name);
  assert.match(f.set().error.message, /Ambiguous.*composition/);
  assert.match(f.set({ ...f.link, comp: f.source.name }).error.message, /Ambiguous.*composition/);
  assert.deepEqual(f.writes, []);
  duplicate.name = "Other";
  assert.equal(f.set({ ...f.link, layer: 2 }).ok, true);
});

test("AC-047 link refuses hidden Position followers on either side before replacing an expression", () => {
  const f = fixture();
  for (const layer of [f.from, f.to]) {
    layer.tr.children.push(Object.assign(f.prop("Position", "ADBE Position"), { dimensionsSeparated: false }));
    layer.tr.children.push(f.prop("X Position", "ADBE Position_0"));
  }
  assert.match(f.set({ ...f.link, property: "xPosition" }).error.message, /inactive/);
  assert.match(f.set(f.link, { property: "xPosition" }).error.message, /inactive/);
  assert.deepEqual(f.writes, []);
});

test("AC-047 renamed Effects resolve the instance, repeated controls require #index", () => {
  const f = fixture();
  const slider = () => group('强度"控制', "ADBE Slider Control", [f.prop("滑块", "ADBE Slider Control-0001")]);
  const parade = group("效果", "ADBE Effect Parade", [slider()]);
  f.from.children.push(parade);
  const link = property => f.set({ ...f.link, property });
  const result = link("Effects.ADBE Slider Control.ADBE Slider Control-0001");
  assert.match(result.data.expression, /\.effect\("强度\\"控制"\)\("ADBE Slider Control-0001"\)$/);
  parade.children.push(Object.assign(slider(), { propertyIndex: 2 }));
  assert.match(link("Effects.ADBE Slider Control.#1").error.message, /Ambiguous.*property/);
  assert.match(link('Effects.强度"控制.#1').error.message, /Ambiguous.*property/);
  assert.equal(f.writes.length, 1);
  assert.match(link("Effects.#2.#1").data.expression, /\.effect\(2\)\(1\)$/);
});

test("AC-048 validation, comp check and panel find disabled errors in named-only Transform without edits", () => {
  const f = fixture();
  const disabled = f.prop("透明度", "ADBE Opacity", "missing()", false, "disabled error");
  const valid = f.prop("位置", "ADBE Position", "value", false);
  const enabled = f.prop("缩放", "ADBE Scale", "broken()", true, "enabled error");
  f.to.tr.children.splice(0, 1, disabled, valid, enabled);
  const args = { comp: "@id:7" };
  const validated = f.run("expression_validate", args).data;
  assert.equal(validated.valid, false);
  assert.equal(validated.errorCount, 2);
  assert.deepEqual(validated.errors.map(e => [e.layerId, e.enabled, e.error]),
    [[21, false, "disabled error"], [21, true, "enabled error"]]);
  const checked = f.run("comp_check", args).data;
  assert.equal(checked.healthy, false);
  assert.deepEqual(checked.expressionErrors.map(e => e.enabled), [false, true]);
  const panel = f.run("panel_scan_comp_expressions", args).data;
  assert.deepEqual(panel.items.map(e => [e.enabled, e.error]), [[false, "disabled error"], [false, ""], [true, "enabled error"]]);
  assert.deepEqual(panel.items[0].propPath, ["ADBE Transform Group", "ADBE Opacity"]);
  assert.equal(f.run("panel_scan_comp_expressions", { ...args, maxItems: 1 }).data.count, 1);
  f.to.children.push(f.to.tr); // Also indexed on a host that exposes the same group both ways.
  assert.equal(f.run("expression_validate").data.errorCount, 2);
  assert.equal(f.run("panel_scan_comp_expressions", args).data.count, 3);
  assert.deepEqual(f.writes, []);
});

test("deeply nested shape expressions appear in both the panel and validator", () => {
  const f = fixture();
  let current = f.prop("Width", "ADBE Vector Stroke Width", "broken()", false, "invalid");
  for (let i = 0; i < 10; i++) current = group("Shape " + i, "ADBE Vector Group", [current]);
  f.to.children.push(current);
  const args = { comp: "@id:7" };
  assert.equal(f.run("expression_validate", args).data.errorCount, 1);
  const panel = f.run("panel_scan_comp_expressions", args).data;
  assert.equal(panel.items.length, 1);
  assert.equal(panel.items[0].error, "invalid");
  assert.equal(panel.items[0].enabled, false);
});
