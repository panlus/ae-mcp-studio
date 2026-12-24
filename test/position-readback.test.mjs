import { keyFixture, loadHost } from "./support/production-host.mjs";
import { registerKeyframeTool } from "../server/tools/keyframe.mjs";
import assert from "node:assert/strict";
import test from "node:test";

function setup(threeDLayer = false) {
  const h = loadHost();
  const reads = [];
  const x = keyFixture({ name: "X 位置", times: [-0.012345, 1 / 29.97], values: [0, 15.5] });
  x.keys[0].inI = "LINEAR";
  x.keys[0].outI = "BEZIER";
  const y = keyFixture({ name: "Y 位置", values: [] });
  y.prop.value = 0;
  const z = keyFixture({ name: "Z 位置", times: [2.375], values: [-120] });
  const axes = [x, y, z].map(({ prop }, i) => Object.assign(prop, {
    matchName: "ADBE Position_" + i, isSeparationFollower: true
  }));
  const leader = keyFixture({ name: "位置", type: "ThreeD_SPATIAL", values: [] }).prop;
  Object.assign(leader, {
    matchName: "ADBE Position", isSeparationLeader: true, dimensionsSeparated: true,
    getSeparationFollower(i) { reads.push(i); return axes[i]; }
  });
  const transform = { property: k => [leader, ...axes].find(p => p?.matchName === k) };
  const layer = { threeDLayer, property: k => k === "ADBE Transform Group" ? transform : null };
  h.studio.findComp = () => ({});
  h.studio.findLayer = () => layer;
  const run = property => h.run("keyframe_get", { layer: 1, property });
  return { run, h, axes, leader, layer, reads, fixtures: [x, y, z] };
}

test("2D separated Position ignores hidden Z despite ThreeD_SPATIAL and preserves native key details", () => {
  const { run, reads, fixtures } = setup();
  const result = run("position").data;
  assert.deepEqual(reads, [0, 1]);
  assert.deepEqual(Object.keys(result.axes), ["x", "y"]);
  assert.equal(result.dimensionsSeparated, true);
  assert.ok(!("keys" in result) && !("numKeys" in result));
  const { x, y } = result.axes;
  assert.equal(x.numKeys, 2);
  assert.deepEqual(x.keys[0], {
    keyIndex: 1, time: -0.012345, value: 0, inInterpolation: "linear", outInterpolation: "bezier",
    inEase: [{ speed: 7, influence: 33 }], outEase: [{ speed: 9, influence: 44 }]
  });
  assert.equal(x.keys[1].time, 1 / 29.97);
  assert.equal(x.keys[1].value, 15.5);
  assert.equal(x.keys[1].outInterpolation, "hold");
  assert.deepEqual(y, { property: "Y 位置", matchName: "ADBE Position_1", numKeys: 0, keys: [], currentValue: 0 });
  assert.deepEqual(run("xPosition").data, x);
  assert.deepEqual(run("yPosition").data, y);
  assert.match(run("zPosition").error.message, /2D/);
  for (const f of fixtures) assert.deepEqual(f.writes, []);
});

test("3D get via MCP handler and matchName path preserves independent axis times", async () => {
  const { h, run, layer } = setup(true);
  let get;
  registerKeyframeTool({ registerTool(name, schema, fn) { get = fn; } }, {
    callOp(op, args) { assert.equal(op, "keyframe_get"); return h.run(op, args).data; }
  });
  const reply = await get({ action: "get", layer: 1, property: ["ADBE Transform Group", "ADBE Position"] });
  const data = JSON.parse(reply.content[0].text);
  assert.deepEqual(data.axes.z, run("zPosition").data);
  assert.equal(data.axes.z.numKeys, 1);
  assert.equal(data.axes.z.keys[0].time, 2.375);
  assert.equal(data.axes.z.keys[0].value, -120);
  assert.equal(data.axes.x.numKeys, 2);
  delete layer.threeDLayer;
  assert.deepEqual(run("position").data, data);
});

test("missing or unreadable followers are explicit and do not erase readable siblings", () => {
  const { axes, run, leader } = setup(true);
  axes[0].keyValue = () => { throw Error("invalid native object"); };
  axes[1].value = undefined;
  const result = run("position").data;
  assert.equal(result.partial, true);
  assert.match(result.axes.x.error, /xPosition.*invalid native object/);
  assert.match(result.axes.y.error, /yPosition.*current value/);
  assert.equal(result.axes.z.numKeys, 1);
  assert.match(run("xPosition").error.message, /xPosition/);
  leader.getSeparationFollower = () => null;
  assert.match(run("position").data.axes.z.error, /zPosition.*Missing/);
});

test("optional ease failures preserve the other side and never fabricate missing key values", () => {
  const { axes, run } = setup(true);
  axes[0].keyOutTemporalEase = axes[2].keyInTemporalEase = () => { throw Error("unavailable"); };
  const { x, z } = run("position").data.axes;
  assert.deepEqual(x.keys[0].inEase, [{ speed: 7, influence: 33 }]);
  assert.equal(x.keys[0].outEase, undefined);
  assert.equal(z.keys[0].inEase, undefined);
  assert.deepEqual(z.keys[0].outEase, [{ speed: 9, influence: 44 }]);
  axes[0].keyValue = () => null;
  assert.match(run("position").data.axes.x.error, /xPosition.*key 1/);
});

test("switching separation off restores the original vector response in 2D and 3D", () => {
  for (const threeD of [false, true]) {
    const { leader, run, layer } = setup(threeD);
    assert.ok(run("position").data.axes);
    leader.dimensionsSeparated = false;
    assert.match(run("xPosition").error.message, /combined 'position'/);
    assert.match(run("yPosition").error.message, /combined 'position'/);
    if (threeD) assert.match(run("zPosition").error.message, /combined 'position'/);
    assert.deepEqual(run("position").data, {
      property: "位置", matchName: "ADBE Position", numKeys: 0, keys: []
    });
    const value = threeD ? [1, 2, 3] : [1, 2];
    const f = keyFixture({ values: [value], times: [0.75] });
    Object.assign(f.prop, { matchName: "ADBE Position", dimensionsSeparated: false });
    layer.property = () => ({ property: () => f.prop });
    assert.deepEqual(run("position").data, {
      property: f.prop.name, matchName: "ADBE Position", numKeys: 1,
      keys: [{ keyIndex: 1, time: 0.75, value, inInterpolation: "hold", outInterpolation: "hold",
        inEase: [{ speed: 7, influence: 33 }], outEase: [{ speed: 9, influence: 44 }] }]
    });
  }
});
