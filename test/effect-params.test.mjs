import "./support/isolation.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { loadHost } from "./support/production-host.mjs";

function fixture() {
  const f = loadHost();
  f.context.PropertyType = { PROPERTY: 1, NAMED_GROUP: 2 };
  Object.assign(f.context.PropertyValueType, { CUSTOM_VALUE: "CUSTOM_VALUE", NO_VALUE: "NO_VALUE", SHAPE: "SHAPE" });
  const writes = [], props = [];
  function add(name, matchName, propertyValueType, value) {
    const prop = {
      name, matchName, propertyIndex: props.length + 1, propertyType: 1, propertyValueType,
      enabled: true, value, numKeys: 0,
      setValue(v) { writes.push(this.propertyIndex); this.value = v; }
    };
    props.push(prop);
    return prop;
  }
  const start = add("坡度起点", "ADBE Ramp-0001", "TwoD_SPATIAL", [0, 0]);
  const mode = add("Ramp Shape", "ADBE Ramp-0005", "OneD", 1);
  Object.assign(mode, { hasMin: true, minValue: 1, hasMax: true, maxValue: 2,
    propertyParameters: ["Linear", "Radial"], valueText: "Linear" });
  const fx = {
    name: "BG_Radial_Vignette", matchName: "ADBE Ramp", enabled: true, propertyIndex: 1,
    get numProperties() { return props.length; },
    // Force the production indexed fallback for parameter names.
    property: key => typeof key === "number" ? props[key - 1] : null
  };
  const parade = { numProperties: 1, property: key => key === 1 || key === fx.name ? fx : null };
  f.studio.findComp = () => ({ id: 10, name: "Main" });
  f.studio.findLayer = () => ({ id: 20, name: "BG", index: 1, property: () => parade });
  function run(op, args) {
    const result = f.run(op, { layer: 1, effect: fx.name, ...args });
    assert.equal(result.ok, true, result.error?.message);
    return result.data;
  }
  return { add, start, mode, fx, writes, list: args => run("effect_list", args).effects[0],
    set: params => run("effect_set", { params }) };
}

test("effect list exposes type, value, bounds and animation state without probing writes", () => {
  const f = fixture();
  Object.assign(f.start, { enabled: false, numKeys: 3, isTimeVarying: true, canVaryOverTime: true });
  const { matchName, params: [point, menu] } = f.list();
  assert.equal(matchName, "ADBE Ramp");
  assert.deepEqual([point.matchName, point.valueType, point.value, point.enabled, point.numKeys, point.isTimeVarying],
    ["ADBE Ramp-0001", "TwoD_SPATIAL", [0, 0], false, 3, true]);
  assert.deepEqual([menu.minValue, menu.maxValue, menu.valueText, menu.propertyParameters], [1, 2, "Linear", ["Linear", "Radial"]]);
  assert.deepEqual(f.list({ onlyEnabled: true }).params, [menu]);
  assert.equal(f.list({ includeParams: false }).params, undefined);
  Object.defineProperty(f.mode, "value", { get() { throw new Error("unavailable"); } });
  assert.equal(f.list({ includeValues: false }).params[1].valueError, undefined);
  assert.equal(f.list().params[1].valueError, "unavailable");
  assert.deepEqual(f.writes, []);
});

test("one bad plug-in control or optional getter does not hide other properties", () => {
  const f = fixture();
  const unavailable = () => { throw new Error("not exposed"); };
  Object.defineProperties(f.start, { enabled: { get: unavailable }, hasMin: { get: unavailable },
    canSetExpression: { get: unavailable }, numKeys: { get: unavailable } });
  Object.defineProperty(f.mode, "propertyValueType", { get: unavailable });
  Object.defineProperty(f.add("Custom", "custom", "CUSTOM_VALUE"), "value", { get: unavailable });
  Object.defineProperty(f.add("Button", "button", "NO_VALUE"), "value", { get: unavailable });
  Object.defineProperty(f.add("Bad", "bad"), "name", { get: unavailable });
  Object.assign(f.add("Group", "group"), { propertyType: 2, numProperties: 4 });
  const [start, mode, custom, button, bad, group] = f.list().params;
  assert.deepEqual([start.enabled, start.matchName, start.value], [null, "ADBE Ramp-0001", [0, 0]]);
  assert.deepEqual([mode.metadataError, mode.maxValue], ["not exposed", 2]);
  assert.equal(custom.canSetValue, false);
  assert.equal(button.canSetValue, false);
  assert.equal(button.valueError, undefined);
  assert.deepEqual(bad, { index: 5, metadataError: "not exposed" });
  assert.deepEqual([group.propertyType, group.numProperties], ["NAMED_GROUP", 4]);
  const result = f.set({ "#3": 7, "#4": 2, "#6": 9 });
  assert.equal(result.failed, 3);
  for (const row of result.results) assert.match(row.hint, /cannot be set directly/);
  assert.deepEqual(f.writes, []);
});

test("quoted Ramp key suggests only a verified name, never silently retries or guesses", () => {
  const f = fixture();
  const result = f.set({ "ADBE Ramp-0005": 2, '"ADBE Ramp-0001"': [960, 520], '"missing"': 0, " ADBE Ramp-0001 ": 2 });
  assert.deepEqual([result.code, result.status, result.failed], ["EFFECT_SET_FAILED", "partial", 3]);
  assert.deepEqual(result.written, ["params.ADBE Ramp-0005"]);
  assert.deepEqual([result.comp.id, result.layer.id, result.effect.matchName], [10, 20, "ADBE Ramp"]);
  assert.match(result.message, /BG_Radial_Vignette.*ADBE Ramp-0001.*extra quotes/);
  const [, quoted, missing, spaced] = result.results;
  assert.deepEqual([quoted.key, quoted.suggestedKey], ['"ADBE Ramp-0001"', "ADBE Ramp-0001"]);
  assert.equal(quoted.parameter, undefined);
  assert.equal(missing.suggestedKey, undefined);
  assert.equal(spaced.suggestedKey, undefined);
  assert.deepEqual(f.writes, [2]);
  f.add('"ADBE Ramp-0001"', "literal", "OneD", 0);
  const success = f.set({ '"ADBE Ramp-0001"': 1, "ADBE Ramp-0001": [960, 520] });
  assert.deepEqual(success.results.map(row => row.matchName), ["literal", "ADBE Ramp-0001"]);
  assert.deepEqual(f.writes, [2, 3, 1]);
});

test("failed lookup must not reuse a previous target or suggest a guessed spelling", () => {
  const f = fixture();
  const original = f.fx.property;
  f.fx.property = key => {
    if (key === 2) throw new Error("index inaccessible");
    return original(key);
  };
  const [first, second] = f.set({ "#1": [10, 20], '"ADBE Ramp-0001"': [960, 520] }).results;
  assert.equal(first.ok, true);
  assert.match(second.error, /index inaccessible/);
  assert.equal(second.parameter, undefined);
  assert.equal(second.suggestedKey, undefined);
  assert.deepEqual(f.writes, [1]);
});

test("effect set preserves AE errors, bounds, keyed state and completed writes with failed readback", () => {
  const f = fixture();
  f.mode.setValue = () => { throw new Error("out of range"); };
  Object.assign(f.mode, { canSetExpression: true, expression: "value + 1" });
  f.start.numKeys = 2;
  f.start.setValue = () => { throw new Error("keyed"); };
  const unreadable = f.add("Write only", "write-only", "OneD");
  unreadable.setValue = () => f.writes.push(3);
  Object.defineProperty(unreadable, "value", { get() { throw new Error("read failed"); } });
  f.add("Path", "path", "SHAPE").setValue = () => { throw new Error("Shape required"); };
  const report = f.set({ "#2": 99, "坡度起点": [1, 2], "#3": 5, path: {} });
  const [menu, point, read, shape] = report.results;
  assert.equal(report.status, "unknown");
  assert.equal(menu.phase, "write");
  assert.equal(read.phase, "readback");
  assert.deepEqual([menu.error, menu.parameter.matchName, menu.parameter.minValue, menu.parameter.maxValue],
    ["out of range", "ADBE Ramp-0005", 1, 2]);
  assert.equal(menu.parameter.expression, undefined);
  assert.deepEqual([point.error, point.parameter.valueType, point.parameter.numKeys], ["keyed", "TwoD_SPATIAL", 2]);
  assert.match(point.hint, /ae_keyframe/);
  assert.match(read.hint, /readback failed/);
  assert.match(shape.hint, /native AE object/);
  assert.deepEqual(report.written, ["params.#3"]);
  assert.deepEqual(f.writes, [3]);
});
