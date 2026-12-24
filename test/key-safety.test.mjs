import "./support/isolation.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { keyFixture, loadHost } from "./support/production-host.mjs";

const fresh = [{ t: 0, v: 32 }, { t: 1, v: 48 }];
function maskFixture() {
  const f = keyFixture();
  f.context.Shape = function Shape() {};
  const masks = { numProperties: 2, property: i => ({ name: "M" + i, property: () => f.prop }) };
  f.studio.findLayer = () => ({ property: () => masks });
  return f;
}

function rejectNth(prop, n, method = "setValueAtKey") {
  const saved = prop[method];
  prop[method] = function (...args) {
    if (--n === 0) throw new Error("host rejected " + method);
    return saved.apply(this, args);
  };
}

function track(f) {
  return JSON.parse(JSON.stringify(f.keys.map(({t, v, inI, outI, inE, outE, label}) =>
    ({t, v, inI, outI, inE, outE, label}))));
}

test("BUG-026 mask rejects missing target, missing/empty keys and invalid last key before writing", () => {
  for (const override of [
    { mask: undefined }, { mask: 0 }, { keys: undefined }, { keys: [] },
    { keys: [...fresh, { t: 3, v: 101 }] }, { keys: [{ t: "0", v: 10 }] },
    { keys: [{ t: 0, v: 90 }, { t: 0, v: 95 }] },
    { property: "feather", keys: [{ t: 1, v: [1, 2, 3] }] },
    ...[{}, [[1, 2], [3]], { preset: "rect", size: [0, null] },
      { vertices: [[0,0],[1,1]], inTangents: [[1,2]] }].map(v => ({ property: "path", keys: [{ t: 0, v }] }))
  ]) {
    const f = maskFixture(), before = f.snapshot();
    const r = f.run("mask_keyframes", { mask: 2, property: "opacity", keys: fresh, clearExisting: true, ...override });
    assert.equal(r.ok, false, JSON.stringify(override));
    assert.deepEqual(f.writes, []);
    assert.deepEqual(f.snapshot(), before);
  }
});

test("BUG-026 valid mask paths, scalar feathers and explicit merge reach the intended track", () => {
  const f = maskFixture();
  for (const [property, v] of [["path", {preset:"ellipse", size:[80,20]}], ["feather", 4], ["opacity", 32]]) {
    const r = f.run("mask_keyframes", { mask: 2, property, keys: [{ t: 1, v }], clearExisting: property !== "opacity" });
    assert.equal(r.ok, true, r.error?.message);
    if (property === "path") assert.equal(f.keys[0].v.vertices.length, 4);
    if (property === "feather") assert.deepEqual(Array.from(f.keys[0].v), [4,4]);
  }
  const r = f.run("mask_keyframes", { mask: 2, property: "opacity", keys: [{ t: 2, v: 0 }], clearExisting: false });
  assert.equal(r.ok, true);
  assert.deepEqual(f.keys.map(x => x.t), [1,2]);
});

test("BUG-026/027/028 reject the Nth host write without losing original keys or ease", () => {
  for (const [op, args] of [
    ["mask_keyframes", { mask: 2, property: "opacity", keys: fresh }],
    ["keyframe_set", { keys: fresh }], ["keyframe_set", { keys: fresh, clearExisting: false }],
    ["audio_apply_envelope", { layer: 1, channels: [{ property: "slider", keys: fresh }] }]
  ]) {
    const f = maskFixture(), before = f.snapshot();
    rejectNth(f.prop, 2);
    const r = f.run(op, { clearExisting: true, ...args });
    assert.equal(r.ok, false);
    assert.match(r.error.message, /host rejected/);
    assert.deepEqual(f.snapshot(), before);
    assert.equal(r.error.details.recovery, "restored");
  }
});

test("BUG-027 a late easing error restores pruned keys and metadata, permanent recovery failure is reported", () => {
  const f = keyFixture(), before = track(f);
  rejectNth(f.prop, 2, "setTemporalEaseAtKey");
  const r = f.run("keyframe_set", { keys: fresh, preset: "ease" });
  assert.equal(r.ok, false);
  assert.deepEqual(track(f), before);
  assert.equal(r.error.details.recovery, "restored");
  const g = keyFixture();
  g.prop.setValueAtKey = (k,v) => { g.keys[k - 1].v = -1; throw new Error("locked"); };
  const broken = g.run("keyframe_set", { keys: fresh });
  assert.equal(broken.ok, false);
  assert.equal(broken.error.details.recovery, "incomplete");
  assert.equal(g.prop.numKeys, 3);
});

test("BUG-027 reject out-of-range, duplicate times and malformed ease before writing", () => {
  const f = keyFixture();
  Object.assign(f.prop, {hasMin:true, minValue:0, hasMax:true, maxValue:100});
  for (const args of [{keys:[...fresh,{t:2,v:-1}]}, {keys:[...fresh,{t:2,v:101}]},
    {keys:[...fresh,...fresh]}, {ease:["bad"]}, {interpolation:"oops"}, {keys:[{t:true,v:1}]}]) {
    assert.equal(f.run("keyframe_set", {keys:fresh, ...args}).ok, false, JSON.stringify(args));
    assert.deepEqual(f.writes, []);
  }
});

test("BUG-028 preflight all channels and undo the first channel if the second fails", () => {
  for (const mode of ["bad target", "wrong dimension", "write"]) {
    const a = keyFixture(), b = keyFixture(), originals = [track(a), track(b)];
    a.studio.resolveProperty = (_, ref) => {
      if (ref === "a") return a.prop;
      if (mode === "bad target") throw new Error("unknown property");
      return b.prop;
    };
    if (mode === "write") rejectNth(b.prop, 1, "addKey");
    const r = a.run("audio_apply_envelope", { layer: 1, clearExisting: true, channels: [
      { property: "a", keys: fresh }, { property: "b", keys: mode === "wrong dimension" ? [{ t:0, v:[1,2] }] : fresh }
    ] });
    assert.equal(r.ok, false);
    assert.deepEqual([track(a), track(b)], originals);
    if (mode !== "write") assert.deepEqual(a.writes, []);
    else assert.equal(r.error.details.recovery, "restored");
  }
});

test("BUG-028 failed envelope creation removes only the newly created controller or effect", () => {
  for (const existing of [true, false]) {
    const f = keyFixture(), removed = [];
    rejectNth(f.prop, 1, "addKey");
    const fx = { propertyIndex: 1, property: () => f.prop, remove: () => removed.push("fx") };
    const parade = { numProperties: 0, property: i => i === 1 && parade.numProperties ? fx : null,
      addProperty: () => { parade.numProperties++; return fx; } };
    const layer = { property: () => parade, remove: () => removed.push("controller") };
    f.studio.findComp = () => ({ numLayers: 0, layers: { addNull: () => layer } });
    f.studio.findLayer = () => layer;
    const r = f.run("audio_apply_envelope", { layer: existing ? 1 : undefined, clearExisting: true, channels: [{name:"band", keys:fresh}] });
    assert.equal(r.ok, false);
    assert.deepEqual(removed, [existing ? "fx" : "controller"]);
  }
});

test("BUG-055 exact marker deletion tolerates rounding only, including fractional frame rates", () => {
  const f = loadHost(), t = 61 * 1001 / 30000;
  const mp = { numKeys: 1, nearestKeyIndex: () => 1, keyTime: () => t,
    removeKey(i) { assert.equal(i,1); this.numKeys--; } };
  f.studio.findComp = () => ({markerProperty:mp, frameDuration:1001/30000});
  for (const args of [{time:20},{time:t+0.0001},{index:2},{index:1,time:20},{time:"2"},{}]) {
    assert.equal(f.run("marker_remove",args).ok, false);
    assert.equal(mp.numKeys,1);
  }
  assert.equal(f.run("marker_remove",{time:t+1e-9}).ok, true);
  assert.equal(f.run("marker_remove",{time:t}).ok, false);
  assert.equal(mp.numKeys,0);
  mp.numKeys = 1;
  assert.equal(f.run("marker_remove",{index:1}).ok,true);
});

test("BUG-028 vector envelopes remain available for direct targets, sliders require scalars", () => {
  const f = keyFixture({ type:"TwoD", values:[[1,0],[2,3],[4,5]] });
  const channels = [{ property:"scale", keys:[{t:0,v:[10,20]},{t:3,v:[40,60]}] }];
  const apply = params => f.run("audio_apply_envelope", {layer:1, channels, ...params});
  assert.equal(apply({}).ok, false);
  assert.equal(apply({channels:[{keys:channels[0].keys}], clearExisting:true}).ok,false);
  assert.equal(apply({channels:[{property:"scale", keys:fresh}],clearExisting:true}).ok,false);
  assert.deepEqual(f.writes, []);
  assert.equal(apply({clearExisting:true}).ok, true);
  assert.deepEqual(track(f).map(k=>k.v), [[10,20],[40,60]]);
});

test("BUG-026 mask identity and merge/replace intent are checked before editing", () => {
  const f = maskFixture();
  const mask = { name:"shared", property: () => f.prop };
  f.studio.findLayer = () => ({property: () => ({numProperties:2, property: () => mask})});
  for (const opts of [{mask:1}, {mask:"shared",clearExisting:true}]) {
    assert.equal(f.run("mask_keyframes",{property:"opacity",keys:fresh,...opts}).ok,false);
    assert.deepEqual(f.writes,[]);
  }
  assert.equal(f.run("mask_keyframes",{mask:2,property:"opacity",keys:fresh,clearExisting:false}).ok,true);
  assert.deepEqual(f.keys.map(k=>[k.t,k.v]),[[0,32],[1,48],[2,100],[4,30]]);
});

test("BUG-027 recovery keeps pre-expression static values and verifies actual host readback", () => {
  const f = keyFixture({values:[],times:[]});
  let base = 13;
  f.prop.valueAtTime = (t,pre) => pre ? base : 999;
  f.prop.setValue = v => { base = v; };
  const remove = f.prop.removeKey;
  f.prop.removeKey = k => { base = f.keys[k-1].v; remove(k); };
  rejectNth(f.prop,2);
  const r = f.run("keyframe_set",{keys:fresh});
  assert.equal(r.error.details.recovery,"restored");
  assert.equal(f.prop.numKeys,0);
  assert.equal(base,13);
  assert.equal(f.prop.expressionEnabled,true);
});

test("BUG-027 late spatial write failure restores tangents, label, interpolation, roving and selection", () => {
  const f = keyFixture({type:"TwoD_SPATIAL",values:[[1,2],[3,4],[5,6]]});
  const p = f.prop;
  for (const [getter,setter,field] of [
    ["keySpatialAutoBezier","setSpatialAutoBezierAtKey","autoBezier"],
    ["keySpatialContinuous","setSpatialContinuousAtKey","continuous"],
    ["keyRoving","setRovingAtKey","roving"],
    ["keySelected","setSelectedAtKey","selected"],
    ["keyTemporalAutoBezier","setTemporalAutoBezierAtKey","ta"],
    ["keyTemporalContinuous","setTemporalContinuousAtKey","tc"]
  ]) {
    p[getter] = i => !!f.keys[i-1][field];
    p[setter] = (i,v) => { f.keys[i-1][field] = v; };
    f.keys.forEach((k,i)=>{k[field] = i===1;});
  }
  const add = p.addKey;
  p.addKey = function (time) {
    const k = add.call(this,time);
    const key = f.keys[k-1];
    // Real property getters expose false even on newly inserted keys.
    for (const flag of ["selected","tc","ta","roving","continuous","autoBezier"]) key[flag] ??= false;
    return k;
  };
  p.keyInSpatialTangent = i => f.keys[i-1].inTangent;
  p.keyOutSpatialTangent = i => f.keys[i-1].outTangent;
  p.setSpatialTangentsAtKey = (i,a,b) => Object.assign(f.keys[i-1],{inTangent:a,outTangent:b});
  const before = f.snapshot();
  rejectNth(p,1,"setTemporalEaseAtKey");
  const r = f.run("keyframe_set",{keys:[{t:0,v:[1,5]},{t:1,v:[7,9]}],preset:"ease"});
  assert.equal(r.error.details.recovery,"restored");
  assert.deepEqual(f.snapshot(),before);
});

test("BUG-028 bad slider bounds reject at the MCP handler before decoding audio", async () => {
  const {registerAudioTool} = await import("../server/tools/audio.mjs");
  let invoke;
  registerAudioTool({registerTool(name, schema, fn) { invoke = fn; }}, {callOp() { assert.fail("unexpected host call"); }});
  const reply = await invoke({action:"envelope_keyframes",minValue:[0,0],maxValue:[100,100]});
  assert.equal(reply.isError, true);
  assert.match(JSON.parse(reply.content[0].text).message, /scalar/);
});

test("replacement resets coincident HOLD keys and labels, merge retains them", () => {
  for (const replace of [true, false]) {
    const f = keyFixture();
    const result = f.run("keyframe_set", { keys: [{t:0,v:25},{t:4,v:95}], clearExisting:replace });
    assert.equal(result.ok, true);
    const type = replace ? "LINEAR" : "HOLD";
    assert.equal(f.keys.length, replace ? 2 : 3);
    for (const k of f.keys) assert.deepEqual([k.inI,k.outI,k.label], [type,type,replace ? 0 : 3]);
  }
});

test("AE easing converts both sides to Bezier; preserve outside segments on success and restore on failure", () => {
  for (const fail of [true, false]) {
    const f = keyFixture(), p = f.prop, original = p.setTemporalEaseAtKey;
    p.setTemporalEaseAtKey = (k,a,b) => {
      original(k,a,b);
      p.setInterpolationTypeAtKey(k,"BEZIER","BEZIER");
    };
    if (fail) rejectNth(p,2,"setTemporalEaseAtKey");
    const before = track(f);
    const r = f.run("keyframe_ease", {keyIndices:[1,2], preset:"ease"});
    if (fail) {
      assert.equal(r.error.details.recovery,"restored");
      assert.deepEqual(track(f),before);
    } else {
      assert.equal(r.ok,true);
      assert.deepEqual(f.keys.map(k => [k.inI,k.outI]),[["HOLD","BEZIER"],["BEZIER","HOLD"],["HOLD","HOLD"]]);
    }
  }
});

test("hold-only native properties reject Bezier before writes and recover without ease setters", () => {
  const f = keyFixture(), p = f.prop, original = track(f);
  p.isInterpolationTypeValid = type => type === "HOLD";
  p.setTemporalEaseAtKey = p.keyInTemporalEase = p.keyOutTemporalEase = () => { throw new Error("not supported"); };
  assert.equal(f.run("keyframe_set",{keys:fresh,preset:"ease"}).ok,false);
  assert.equal(f.writes.length,0);
  rejectNth(p,2);
  const r = f.run("keyframe_set",{keys:fresh});
  assert.equal(r.error.details.recovery,"restored");
  assert.deepEqual(track(f),original);
  assert.equal(f.run("keyframe_set",{keys:fresh}).ok,true);
  assert.ok(f.keys.every(k => k.inI === "HOLD" && k.outI === "HOLD"));
});

test("roving is disabled before values can move retained spatial keys", () => {
  const f = keyFixture({type:"TwoD_SPATIAL",values:[[1,2],[3,4],[5,6]]}), p = f.prop;
  f.keys[1].roving = true;
  p.keyRoving = k => f.keys[k-1].roving;
  p.setRovingAtKey = (k,v) => { f.keys[k-1].roving=v; };
  const write = p.setValueAtKey;
  p.setValueAtKey = (k,v) => {
    write(k,v);
    if (f.keys[1]?.roving) f.keys[1].t = 0.42;
  };
  const r = f.run("keyframe_set",{keys:[{t:2,v:[20,30]},{t:4,v:[50,60]}]});
  assert.equal(r.ok,true);
  assert.deepEqual(f.keys.map(k => [k.t,k.roving]),[[2,false],[4,false]]);
});

test("component bounds are checked separately, including mask feather", () => {
  for (const mask of [false,true]) {
    const f = mask ? maskFixture() : keyFixture({type:"TwoD",values:[[0,1],[0,4],[1,2]]});
    Object.assign(f.prop,{hasMin:true,minValue:[0,1],hasMax:true,maxValue:[5,10]});
    const r = f.run(mask ? "mask_keyframes" : "keyframe_set",{mask:2,property:"feather",keys:[{t:0,v:[3,8]},{t:2,v:[3,0]}],clearExisting:true});
    assert.equal(r.ok,false);
    assert.equal(f.writes.length,0);
    assert.equal(f.run(mask ? "mask_keyframes" : "keyframe_set",{mask:2,property:"feather",keys:[{t:0,v:[3,8]}],clearExisting:true}).ok,true);
  }
});

test("fractional marker add returns AE's stored time for exact removal", () => {
  const f = loadHost(), stored = 1.2344921875;
  f.context.MarkerValue = function(comment){ this.comment = comment; };
  const mp = {numKeys:0,setValueAtTime(){ this.numKeys++; },keyTime:() => stored,nearestKeyIndex:() => 1,removeKey(){ this.numKeys--; }};
  f.studio.findComp = () => ({markerProperty:mp});
  const r = f.run("marker_add",{time:1.2345,comment:"x"}).data;
  assert.deepEqual([r.requestedTime,r.time,r.index],[1.2345,stored,1]);
  assert.equal(f.run("marker_remove",{time:r.requestedTime}).ok,false);
  assert.equal(f.run("marker_remove",{time:r.time}).ok,true);
  assert.equal(mp.numKeys,0);
});

test("explicit Bezier replacement cannot revive a coincident key's hidden custom ease", () => {
  const f = keyFixture(), keys = [{t:0,v:0},{t:2,v:80},{t:4,v:100}];
  Object.assign(f.keys[1],{inI:"BEZIER",outI:"BEZIER",inE:[{speed:17,influence:78}],outE:[{speed:9,influence:55}]});
  const before = track(f);
  rejectNth(f.prop,5);
  const failed = f.run("keyframe_set",{keys,interpolation:"bezier"});
  assert.equal(failed.error.details.recovery,"restored");
  assert.deepEqual(track(f),before);
  assert.equal(f.run("keyframe_set",{keys,interpolation:"bezier"}).ok,true);
  assert.deepEqual(f.keys.map(k=>[k.inE,k.outE]),[[[],[]],[[],[]],[[],[]]]);
});
