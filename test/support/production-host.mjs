import "./isolation.mjs";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { repoRoot } from "./isolation.mjs";

export const jsxRoot = path.join(repoRoot, "cep", "jsx");
export const plain = (value) => JSON.parse(JSON.stringify(value));
export function loadHost({ missing = [], append = {} } = {}) {
  const loaded = [];
  const registrations = [];
  const hostEvents = [];
  let context;
  function File(name) {
    if (!(this instanceof File)) return new File(name);
    this.fsName = String(name);
    this.parent = { fsName: path.dirname(this.fsName) };
    this.exists = !missing.includes(path.basename(this.fsName));
  }
  context = vm.createContext({
    File,
    $: { fileName: path.join(jsxRoot, "host.jsx"), evalFile(file) {
      const rel = path.relative(jsxRoot, file.fsName).replaceAll("\\", "/");
      if (rel.startsWith("..")) throw new Error("fixture path escape");
      loaded.push(rel);
      vm.runInContext(fs.readFileSync(file.fsName, "utf8") + (append[rel] || ""), context, { filename: file.fsName, timeout: 1000 });
      if (rel === "core.jsx") {
        const register = context.AEMCP_STUDIO.registerOp;
        context.AEMCP_STUDIO.registerOp = function (name, fn, readOnly) {
          if (registrations.includes(name)) throw new Error(`Duplicate op: ${name}`);
          registrations.push(name);
          return register(name, fn, readOnly);
        };
      }
    } },
    app: {
      version: "MOCK-NOT-AE", project: {},
      beginUndoGroup: () => hostEvents.push("beginUndo"), endUndoGroup: () => hostEvents.push("endUndo"),
      beginSuppressDialogs: () => hostEvents.push("beginSuppress"), endSuppressDialogs: () => hostEvents.push("endSuppress")
    },
    KeyframeEase: function (speed, influence) { this.speed = speed; this.influence = influence; },
    KeyframeInterpolationType: { LINEAR: "LINEAR", BEZIER: "BEZIER", HOLD: "HOLD" },
    PropertyValueType: Object.fromEntries(["OneD", "TwoD", "ThreeD", "COLOR", "TwoD_SPATIAL", "ThreeD_SPATIAL"].map(v => [v, v]))
  });
  vm.runInContext(fs.readFileSync(path.join(jsxRoot, "host.jsx"), "utf8"), context, { filename: "host.jsx", timeout: 1000 });
  const studio = context.AEMCP_STUDIO;
  return { context, studio, loaded, registrations, hostEvents,
    run(op, args = {}, expectedProject = context.AEMCP_STUDIO_projectTarget()) {
      studio.readFixture = JSON.stringify({ op, args, expectedProject });
      context.AEMCP_STUDIO_readTextFile = () => studio.readFixture;
      return JSON.parse(context.AEMCP_STUDIO_runFile("memory-only-request"));
    }
  };
}

export function keyFixture({ values = [0, 100, 30], times = [0, 2, 4], type = "OneD", name = "Fixture property" } = {}) {
  const writes = [];
  const keys = values.map((v, i) => ({ t: times[i], v, inI: "HOLD", outI: "HOLD", inE: [{ speed: 7, influence: 33 }], outE: [{ speed: 9, influence: 44 }], label: 3, roving: false, inTangent: [-2, 1], outTangent: [2, -1], autoBezier: true, continuous: true }));
  function key(k) { if (!keys[k - 1]) throw new Error("Invalid key index"); return keys[k - 1]; }
  const prop = {
    name, matchName: "ADBE Fixture", canVaryOverTime: true, propertyValueType: type,
    expression: "value", expressionEnabled: true,
    get numKeys() { return keys.length; },
    keyTime: k => key(k).t, keyValue: k => key(k).v,
    keyLabel: k => key(k).label,
    setLabelAtKey(k, label) { writes.push(["label", k]); key(k).label = label; },
    keyInInterpolationType: k => key(k).inI, keyOutInterpolationType: k => key(k).outI,
    keyInTemporalEase: k => key(k).inE, keyOutTemporalEase: k => key(k).outE,
    removeKey(k) { writes.push(["remove", k]); key(k); keys.splice(k - 1, 1); },
    addKey(t) {
      if (writes.length > 200) throw new Error("Unbounded key insertion in fixture");
      writes.push(["add", t]);
      if (!keys.some(k => k.t === t)) keys.push({ t, v: 0, inI: "LINEAR", outI: "LINEAR", inE: [], outE: [], label: 0, roving: false });
      keys.sort((a,b) => a.t-b.t); return this.nearestKeyIndex(t);
    },
    nearestKeyIndex(t) { return keys.findIndex(k => k.t === t) + 1; },
    setValueAtKey(k, v) { writes.push(["value", k]); if (v === undefined) throw new Error("Invalid fixture value"); key(k).v = v; },
    setInterpolationTypeAtKey(k, a, b) { writes.push(["interpolation", k]); Object.assign(key(k), { inI: a, outI: b }); },
    setTemporalEaseAtKey(k, a, b) { writes.push(["ease", k]); Object.assign(key(k), { inE: plain(a), outE: plain(b) }); }
  };
  const host = loadHost();
  host.studio.findComp = () => ({ id: 11 });
  host.studio.findLayer = () => ({ id: 22 });
  host.studio.resolveProperty = () => prop;
  return { ...host, prop, keys, writes, snapshot: () => plain({ keys, expression: prop.expression, expressionEnabled: prop.expressionEnabled }) };
}
