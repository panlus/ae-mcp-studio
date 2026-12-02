import "./support/isolation.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { keyFixture, plain } from "./support/production-host.mjs";

function bezierToAeEase(v0, v1, dt, curve, spatial = false) {
  const type = spatial ? "TwoD_SPATIAL" : Array.isArray(v0) ? "TwoD" : "OneD";
  const f = keyFixture({ type });
  const pair = f.studio.bezierToEaseArrays(f.prop, v0, v1, dt, curve);
  return { inEase: pair.inArr, outEase: pair.outArr };
}

test("production JSX preserves F9, expoOut spatial, and multi-dimensional numeric assertions", () => {
  const f9 = bezierToAeEase(0, 100, 2, "easeInOut");
  assert.ok(Math.abs(f9.outEase[0].influence - 33) < 0.01);
  assert.ok(Math.abs(f9.inEase[0].influence - 33) < 0.01);
  assert.equal(f9.outEase[0].speed, 0);
  assert.equal(f9.inEase[0].speed, 0);

  const expo = bezierToAeEase([100, 500], [500, 800], 1, "expoOut", true);
  assert.equal(expo.outEase.length, 1);
  assert.ok(Math.abs(expo.outEase[0].influence - 16) < 0.01);
  assert.ok(Math.abs(expo.inEase[0].influence - 70) < 0.01);
  // Distance = 500 over 1s -> avgSpeed = 500; slopeOut = 1 / 0.16 = 6.25 -> speed = 3125
  assert.ok(Math.abs(expo.outEase[0].speed - 3125) < 0.01);
  assert.equal(expo.inEase[0].speed, 0);

  const scale2d = bezierToAeEase([100, 50], [150, 100], 2, [0.2, 0.8, 0.2, 1], false);
  assert.equal(scale2d.outEase.length, 2);
  assert.equal(scale2d.inEase.length, 2);
  assert.ok(Math.abs(scale2d.outEase[0].influence - 20) < 0.01);
  assert.ok(Math.abs(scale2d.inEase[0].influence - 80) < 0.01);
  assert.ok(Math.abs(scale2d.outEase[0].speed - 100) < 0.01); // avg=25, slopeOut=0.8/0.2=4
});

test("AC-092 production empty input rejects before writing and preserves complete key snapshot", () => {
  const f = keyFixture();
  const before = f.snapshot();
  const result = f.run("keyframe_set", { keys: [] });
  assert.equal(result.ok, false);
  assert.match(result.error.message, /non-empty/);
  assert.deepEqual(f.writes, []);
  assert.deepEqual(f.snapshot(), before);
  assert.deepEqual(f.hostEvents, ["beginSuppress", "beginUndo", "endUndo", "endSuppress"]);
});

test("K08 production per-key Bezier preserves the other endpoint handles", () => {
  const f = keyFixture();
  const before = f.snapshot();
  f.studio.applyEasePairBetweenKeys(f.prop, 1, 2, "expoOut");
  assert.deepEqual(plain(f.keys[0].inE), before.keys[0].inE);
  assert.deepEqual(plain(f.keys[1].outE), before.keys[1].outE);
  assert.deepEqual(plain(f.keys[2]), before.keys[2]);
  assert.equal(f.keys[0].outE[0].speed, 312.5);
  assert.equal(f.keys.length, 3);
});

test("BUG-046 linear writes native LINEAR interpolation and retains outside handles", () => {
  const f = keyFixture();
  const before = f.snapshot();
  f.studio.applyEasePairBetweenKeys(f.prop, 1, 2, "linear");
  assert.equal(f.keys[0].outI, "LINEAR");
  assert.equal(f.keys[1].inI, "LINEAR");
  assert.equal(f.keys[0].inI, before.keys[0].inI);
  assert.equal(f.keys[1].outI, before.keys[1].outI);
  assert.deepEqual(plain(f.keys[2]), before.keys[2]);
  const linear = bezierToAeEase(100, 0, 2, [0, 0, 1, 1]);
  assert.equal(linear.outEase[0].speed, -50);
  assert.equal(linear.inEase[0].speed, -50);
  assert.ok(Math.abs(bezierToAeEase(0, 100, 2, "easeOut").outEase[0].speed - 50 / 0.58) < 0.001);
  assert.ok(Math.abs(bezierToAeEase(0, 100, 2, "easeIn").inEase[0].speed - 50 / 0.58) < 0.001);
  assert.equal(bezierToAeEase(0, 100, 2, [0, 0, 0, 0.5]).outEase[0].speed, 25000);
  assert.equal(bezierToAeEase(0, 100, 2, [1, 0.5, 1, 1]).inEase[0].speed, 25000);
  f.studio.applyEasePairBetweenKeys(f.prop, 1, 2, [-1, -1, 2, 2]);
  assert.equal(f.keys[0].outI, "BEZIER"); // x handles clamp; y overshoot remains intentional.
});

test("BUG-027 invalid values, times and curves reject before the first track write", () => {
  for (const [type, args] of [
    ["OneD", { keys: [{ t: 0 }] }],
    ["OneD", { keys: [{ t: 0, v: 10 }, { t: 1, v: "bad" }] }],
    ["OneD", { keys: [{ v: 10 }] }],
    ["OneD", { keys: [{ t: 0, v: 10 }, { t: null, v: 20 }] }],
    ["TwoD", { keys: [{ t: 0, v: [10, 20] }, { t: 1, v: [30] }] }],
    ["ThreeD_SPATIAL", { keys: [{ t: 0, v: [10, 20] }, { t: 1, v: [30] }] }],
    ["ThreeD", { keys: [{ t: 0, v: [10, 20] }, { t: 1, v: [30, 40, 50, 60] }] }],
    ["ThreeD", { keys: [{ t: 0, v: [10, 20] }, { t: 1, v: [30, Infinity] }] }],
    ["COLOR", { keys: [{ t: 0, v: [1, 0, 0] }, { t: 1, v: [0, 1] }] }],
    ["COLOR", { keys: [{ t: 0, v: [1, 0, 0, 1] }, { t: 1, v: [0, 1, 0, "bad"] }] }],
    ["OneD", { keys: [{ t: 0, v: 10 }], preset: "not-a-preset" }],
    ["OneD", { keys: [{ t: 0, v: 10 }, { t: 1, v: 20, bezier: [0, null, 1, 1] }] }]
  ]) {
    const f = keyFixture({ type });
    const before = f.snapshot();
    const result = f.run("keyframe_set", args);
    assert.equal(result.ok, false);
    assert.deepEqual(f.writes, []);
    assert.deepEqual(f.snapshot(), before);
  }
});

test("BUG-023 default self-copy preserves the complete source", () => {
  const f = keyFixture();
  assert.equal(f.run("keyframe_edit", { mode: "set_label", keyIndex: 1, label: 9 }).ok, true);
  f.writes.length = 0;
  const before = f.snapshot();
  const result = f.run("keyframe_copy", {});
  assert.equal(result.ok, true);
  assert.deepEqual(result.data, { copiedKeys: 3, targetNumKeys: 3 });
  assert.deepEqual(f.snapshot(), before);
  assert.deepEqual(f.writes, []);
  assert.equal(f.prop.keyLabel(1), 9);
});

test("AE 2027 2D transforms reported as ThreeD and RGB/RGBA pass through without padding", () => {
  for (const [name, type, values] of [
    ["2D Position", "ThreeD_SPATIAL", [[10, 20], [30, 40]]],
    ["2D Anchor Point", "ThreeD_SPATIAL", [[0, 0], [30, 40]]],
    ["2D Scale", "ThreeD", [[100, 100], [120, 80]]],
    ["3D Position", "ThreeD_SPATIAL", [[10, 20, 30], [30, 40, 50]]],
    ["3D Anchor Point", "ThreeD_SPATIAL", [[0, 0, 0], [30, 40, 50]]],
    ["3D Scale", "ThreeD", [[100, 100, 100], [120, 80, 150]]],
    ["RGB", "COLOR", [[1, 0, 0], [0, 1, 0]]],
    ["RGBA", "COLOR", [[1, 0, 0, 1], [0, 1, 0, 0.5]]]
  ]) {
    const f = keyFixture({ name, type, values, times: [0, 1] });
    const result = f.run("keyframe_set", { keys: values.map((v, t) => ({ t, v })) });
    assert.equal(result.ok, true, `${name}: ${result.error?.message}`);
    assert.deepEqual(plain(f.keys.map(k => k.v)), values, name);
  }
});

test("COLOR temporal ease uses 1-element KeyframeEase arrays and 0-255 color speed units", () => {
  const fExpo = keyFixture({ type: "COLOR", values: [[0, 0, 0, 1]], times: [0] });
  const resExpo = fExpo.run("keyframe_set", {
    keys: [{ t: 0, v: [1, 0.2, 0.1] }, { t: 1, v: [0.1, 0.8, 1.0] }],
    preset: "expoOut"
  });
  assert.equal(resExpo.ok, true, resExpo.error?.message);
  assert.equal(resExpo.data.keys[0].outEase.length, 1);
  assert.equal(resExpo.data.keys[1].inEase.length, 1);
  const expectedSpeed = 255 * Math.hypot(-0.9, 0.6, 0.9) / 0.16;
  assert.ok(Math.abs(resExpo.data.keys[0].outEase[0].speed - expectedSpeed) < 0.01);
  assert.ok(Math.abs(resExpo.data.keys[0].outEase[0].influence - 16) < 0.01);
  assert.equal(resExpo.data.keys[1].inEase[0].speed, 0);
  assert.ok(Math.abs(resExpo.data.keys[1].inEase[0].influence - 70) < 0.01);

  const fInOut = keyFixture({ type: "COLOR", values: [[0, 0, 0, 1]], times: [0] });
  const resInOut = fInOut.run("keyframe_set", {
    keys: [{ t: 0, v: [0.5, 0.5, 0.5, 1] }, { t: 1, v: [0, 1, 0, 1] }],
    preset: "easeInOut"
  });
  assert.equal(resInOut.ok, true, resInOut.error?.message);
  assert.equal(resInOut.data.keys[0].outEase.length, 1);
  assert.equal(resInOut.data.keys[1].inEase.length, 1);
  assert.equal(resInOut.data.keys[0].outEase[0].speed, 0);
  assert.equal(resInOut.data.keys[1].inEase[0].speed, 0);
  assert.ok(Math.abs(resInOut.data.keys[0].outEase[0].influence - 33) < 0.01);
  assert.ok(Math.abs(resInOut.data.keys[1].inEase[0].influence - 33) < 0.01);
});

test("BUG-029 zero offset performs zero writes and preserves metadata", () => {
  const f = keyFixture();
  const before = f.snapshot();
  const result = f.run("keyframe_offset", { delta: 0 });
  assert.equal(result.ok, true);
  assert.deepEqual(f.snapshot(), before);
  assert.deepEqual(f.writes, []);
});

test("BUG-045 selected ease changes only segments whose two endpoints are selected", () => {
  const f = keyFixture({ times: [0, 2, 4, 6], values: [0, 100, 30, 60] });
  const before = f.snapshot();
  assert.equal(f.run("keyframe_ease", { keyIndices: [3, 2], preset: "expoOut" }).ok, true);
  assert.deepEqual(plain(f.keys[0]), before.keys[0]);
  assert.deepEqual(plain(f.keys[3]), before.keys[3]);
  assert.equal(f.keys[1].outE[0].speed, -218.75);
  assert.deepEqual(plain(f.keys[1].inE), before.keys[1].inE);
  assert.deepEqual(plain(f.keys[2].outE), before.keys[2].outE);
  f.writes.length = 0;
  assert.equal(f.run("keyframe_ease", { keyIndices: [1, 3], preset: "expoOut" }).ok, true);
  assert.deepEqual(f.writes, []);
  assert.equal(f.run("keyframe_ease", { keyIndices: [2, 99], preset: "expoOut" }).ok, false);
  assert.deepEqual(f.writes, []);
});

test("self-copy snapshots replace, overlapping merge and disjoint append without growing the source loop", () => {
  for (const [args, expected] of [
    [{ offset: 2 }, [[2, 0], [4, 100], [6, 30]]],
    [{ offset: 2, clearExisting: false }, [[0, 0], [2, 0], [4, 100], [6, 30]]],
    [{ offset: 6, clearExisting: false }, [[0, 0], [2, 100], [4, 30], [6, 0], [8, 100], [10, 30]]]
  ]) {
    const f = keyFixture();
    const result = f.run("keyframe_copy", args);
    assert.equal(result.ok, true, result.error?.message);
    assert.equal(result.data.copiedKeys, 3);
    assert.equal(result.data.targetNumKeys, expected.length);
    assert.deepEqual(f.keys.map(k => [k.t, k.v]), expected);
    assert.equal(f.writes.filter(([op]) => op === "add").length, 3);
  }
  const src = keyFixture(), dst = keyFixture({ values: [500], times: [9] });
  const before = src.snapshot();
  src.studio.resolveProperty = (_, property) => property === "target" ? dst.prop : src.prop;
  const result = src.run("keyframe_copy", { toProperty: "target" });
  assert.equal(result.ok, true);
  assert.deepEqual(dst.keys.map(k => [k.t, k.v]), [[0, 0], [2, 100], [4, 30]]);
  assert.deepEqual(src.snapshot(), before);
});

test("valid set retains default replacement, explicit merge and dense keys", () => {
  const f = keyFixture();
  assert.equal(f.run("keyframe_set", { keys: [{ t: 1, v: 50 }, { t: 3, v: 80 }], preset: "linear" }).ok, true);
  assert.deepEqual(f.keys.map(k => [k.t, k.v]), [[1, 50], [3, 80]]);
  assert.equal(f.run("keyframe_set", { keys: [{ t: 3, v: 90 }, { t: 5, v: 10 }], clearExisting: false }).ok, true);
  assert.deepEqual(f.keys.map(k => [k.t, k.v]), [[1, 50], [3, 90], [5, 10]]);
  const keys = Array.from({ length: 30 }, (_, frame) => ({ t: frame / 30, v: frame }));
  assert.equal(f.run("keyframe_set", { keys }).ok, true);
  assert.equal(f.prop.numKeys, 30);
});
