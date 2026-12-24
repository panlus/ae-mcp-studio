import { loadHost } from "./support/production-host.mjs";
import { registerLayerTool } from "../server/tools/layer.mjs";
import { registerMarkerTool } from "../server/tools/marker.mjs";
import { z } from "zod";
import assert from "node:assert/strict";
import test from "node:test";

function fixture() {
  const host = loadHost();
  const markers = [];
  const track = {
    get numKeys() { return markers.length; },
    setValueAtTime(time, value) { markers.push({ time, value }); },
    keyTime: k => markers[k - 1].time,
    keyValue: k => markers[k - 1].value,
    nearestKeyIndex: time => time < 1 ? 1 : markers.length,
    removeKey: k => markers.splice(k - 1, 1)
  };
  const layer = {
    id: 17, index: 1, name: "Cue", label: 6, inPoint: 1, outPoint: 10,
    property: name => name === "ADBE Marker" ? track : null
  };
  const comp = { time: 5, duration: 10, layers: { addShape: () => layer },
    get markerProperty() { throw Error("Unexpected comp marker access"); } };
  host.context.MarkerValue = function (comment) { this.comment = comment; this.label = 6; };
  host.studio.findComp = () => comp;
  host.studio.findLayer = (c, ref) => {
    assert.equal(c, comp);
    assert.equal(ref, "@id:17");
    return layer;
  };
  host.studio.layerTypeName = () => "shape";
  function tool(register) {
    let invoke;
    register({ registerTool(name, schema, handler) {
      invoke = async args => handler(z.object(schema.inputSchema).parse(args));
    } }, { callOp(op, args) {
      const reply = host.run(op, args);
      if (!reply.ok) throw Error(reply.error.message);
      return reply.data;
    } });
    return invoke;
  }
  return { layer, edit: tool(registerLayerTool), marker: tool(registerMarkerTool) };
}

test("ae_layer create applies explicit label including None and preserves omitted defaults", async () => {
  for (const label of [0, 16, undefined]) {
    const { layer, edit } = fixture();
    const result = await edit({ action: "create", type: "shape", label, inPoint: 0, outPoint: 3.125 });
    assert.ok(!result.isError, result.content[0].text);
    assert.deepEqual([layer.label, layer.inPoint, layer.outPoint], [label ?? 6, 0, 3.125]);
  }
});

test("ae_layer set clears label, accepts zero bounds and preserves unspecified fields", async () => {
  const { layer, edit } = fixture();
  for (const [args, expected] of [
    [{ label: 12, inPoint: -1, outPoint: 0 }, [12, -1, 0]],
    [{ label: 0 }, [0, -1, 0]],
    [{ inPoint: 0, outPoint: 4.5 }, [0, 0, 4.5]]
  ]) {
    const result = await edit({ action: "set", layer: "@id:17", ...args });
    assert.ok(!result.isError, result.content[0].text);
    assert.deepEqual([layer.label, layer.inPoint, layer.outPoint], expected);
  }
});

test("BUG-055 layer markers retain explicit zero and reject nearest-only removal", async () => {
  const { marker } = fixture();
  const call = (action, args) => marker({ action, layer: "@id:17", ...args });
  const list = async () => JSON.parse((await call("list")).content[0].text).markers;
  for (const [time, comment, label] of [[0, "Start", 0], [2, "Stop", 8]]) {
    const result = await call("add", { time, comment, label });
    assert.ok(!result.isError, result.content[0].text);
  }
  const before = await list();
  assert.deepEqual(before.map(m => [m.time, m.comment, m.label]), [[0, "Start", 0], [2, "Stop", 8]]);
  const rejected = await call("remove", { time: 1.99 });
  assert.equal(rejected.isError, true);
  assert.match(rejected.content[0].text, /No marker at/);
  assert.deepEqual(await list(), before);
  await call("remove", { time: 0 });
  assert.deepEqual((await list()).map(m => m.time), [2]);
});
