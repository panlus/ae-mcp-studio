import "./support/isolation.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { keyFixture, plain } from "./support/production-host.mjs";

function curve(options) {
  const f = keyFixture(options);
  const at = k => f.keys[k - 1];
  f.keys.forEach((key, i) => Object.assign(key, {
    inI: "BEZIER", outI: "BEZIER", selected: i === 1, label: i + 2,
    inE: [{ speed: -72, influence: 26 }], outE: [{ speed: 56, influence: 63 }]
  }));
  for (const [name, field] of [["Selected", "selected"], ["TemporalContinuous", "continuous"],
    ["TemporalAutoBezier", "autoBezier"], ["Roving", "roving"], ["SpatialContinuous", "sc"], ["SpatialAutoBezier", "sa"]]) {
    f.prop["key" + name] = k => !!at(k)[field];
    f.prop["set" + name + "AtKey"] = (k, value) => { at(k)[field] = value; };
  }
  f.prop.keyInSpatialTangent = k => at(k).inTangent;
  f.prop.keyOutSpatialTangent = k => at(k).outTangent;
  f.prop.setSpatialTangentsAtKey = (k, a, b) => Object.assign(at(k), { inTangent: a, outTangent: b });
  return f;
}

test("BUG-029 offset preserves labels, selection, both tangents, continuous motion and roving across overlapping times", () => {
  const f = curve({ type: "TwoD_SPATIAL", values: [[0, 20], [30, 10], [60, 55]] });
  Object.assign(f.keys[1], { roving: true, sc: true, sa: false, inTangent: [-20, 5], outTangent: [20, -5] });
  const before = plain(f.studio.captureTrack(f.prop));
  const result = f.run("keyframe_offset", { delta: -2 });
  assert.equal(result.ok, true, result.error?.message);
  assert.equal(result.data.shiftedKeys, 3);
  for (const k of before.keys) k.t -= 2;
  assert.deepEqual(plain(f.studio.captureTrack(f.prop)), before);
});

test("BUG-030 pivoted time stretch divides signed component speeds and preserves influence and hold", () => {
  const f = curve({ type: "TwoD", values: [[2, 3], [5, 6], [5, 6]] });
  for (const k of f.keys) {
    k.inE.push({ speed: 8, influence: 42 });
    k.outE.push({ speed: -10, influence: 39 });
  }
  f.keys[1].outI = "HOLD";
  const result = f.run("keyframe_scale_timing", { factor: 2, pivotTime: 2 });
  assert.equal(result.ok, true, result.error?.message);
  assert.deepEqual(f.keys.map(k => k.t), [-2, 2, 6]);
  assert.deepEqual(f.keys[0].inE, [{ speed: -36, influence: 26 }, { speed: 4, influence: 42 }]);
  assert.deepEqual(f.keys[0].outE, [{ speed: 28, influence: 63 }, { speed: -5, influence: 39 }]);
  assert.equal(f.keys[1].outI, "HOLD");
  assert.deepEqual(f.keys.map(k => k.label), [2, 3, 4]);
});

test("invalid and identity time transforms do not touch any key", () => {
  const f = curve();
  for (const factor of [0, -1, null, "2", Infinity]) assert.equal(f.run("keyframe_scale_timing", { factor }).ok, false);
  for (const arg of [{ pivotTime: "0", factor: 2 }, { factor: 1e308 }]) {
    assert.equal(f.run("keyframe_scale_timing", arg).ok, false);
  }
  assert.equal(f.run("keyframe_offset", { delta: "1" }).ok, false);
  assert.equal(f.run("keyframe_scale_timing", { factor: 1 }).data.scaled, 0);
  assert.deepEqual(f.writes, []);
});

test("native objects that cannot be verified are rejected before any write or restore", () => {
  const f = curve({ type: "TEXT_DOCUMENT" });
  f.prop.keyValue = i => ({ text: "Title " + i });
  const error = f.run("keyframe_offset", { delta: 1 }).error;
  assert.match(error.message, /Cannot verify native object/);
  assert.equal(error.details, undefined);
  assert.deepEqual(f.writes, []);
});

test("retime accepts AE subframe rounding but rejects a displaced roving key", () => {
  const f = curve({ type: "TwoD_SPATIAL", values: [[0, 20], [30, 10], [60, 55]] });
  f.keys[1].roving = true;
  const track = f.studio.captureTrack(f.prop);
  f.keys[1].t += 0.00005859375;
  assert.equal(f.studio.verifyTrack(f.prop, track, true), true);
  assert.equal(f.studio.verifyTrack(f.prop, track), false);
  f.keys[1].t += 0.001;
  assert.throws(() => f.studio.verifyTrack(f.prop, track, true), /key 2.*verification/);
});

test("separated Position uses one pivot, leaves static axes alone and rolls back siblings after a late rejection", () => {
  const x = curve({ times: [1, 3, 5] }), y = curve({ times: [0, 2, 4] }), z = curve({ times: [], values: [] });
  const axes = [x, y, z].map((f, i) => Object.assign(f.prop, { matchName: "ADBE Position_" + i }));
  x.studio.findLayer = () => ({ threeDLayer: true });
  x.studio.resolveProperty = () => ({ matchName: "ADBE Position", dimensionsSeparated: true, getSeparationFollower: i => axes[i] });
  const scaled = x.run("keyframe_scale_timing", { factor: 0.5 });
  assert.deepEqual(scaled.data, { scaled: 6, factor: 0.5, pivotTime: 0 });
  assert.deepEqual(x.keys.map(k => k.t), [0.5, 1.5, 2.5]);
  assert.deepEqual(y.keys.map(k => k.t), [0, 1, 2]);
  const before = axes.slice(0, 2).map(p => plain(x.studio.captureTrack(p)));
  const saved = y.prop.setLabelAtKey;
  y.prop.setLabelAtKey = () => { y.prop.setLabelAtKey = saved; throw Error("rejected label"); };
  const failed = x.run("keyframe_offset", { delta: 2 });
  assert.equal(failed.error.details.recovery, "restored");
  assert.deepEqual(axes.slice(0, 2).map(p => plain(x.studio.captureTrack(p))), before);
  assert.deepEqual(z.writes, []);
});
