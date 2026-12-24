import "./support/isolation.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { createStudioMcpServer, createStudioHttpServer } from "../server/index.mjs";
import { recordingBridge } from "./support/recording-bridge.mjs";
import fs from "node:fs";
import { loadHost, keyFixture } from "./support/production-host.mjs";
import { contractSnapshot } from "./support/contract-snapshot.mjs";
import { BridgeError } from "../server/bridge-client.mjs";

test("AC-090 SDK tools/call validates fields, defaults, op mapping and error envelope", async () => {
  const bridge = recordingBridge();
  const server = createStudioMcpServer(bridge);
  const client = new Client({ name: "WP00-contract", version: "0.0.0" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(a); await client.connect(b);
    const listed = await client.listTools();
    const expected = JSON.parse(fs.readFileSync(new URL("./fixtures/wp00-contract.json", import.meta.url), "utf8"));
    assert.deepEqual(contractSnapshot(listed.tools, loadHost()), expected);
    const created = await client.callTool({ name: "ae_comp", arguments: { action: "slice_screens", comp: "@id:11", screens: [{ name: "中文 fixture", width: 320, height: 240 }] } });
    const data = JSON.parse(created.content[0].text);
    assert.equal(data.op, "comp_slice_screens");
    assert.deepEqual(data.args.screens[0], { name: "中文 fixture", x: 0, y: 0, width: 320, height: 240 });
    const negative = await client.callTool({ name: "ae_marker", arguments: { action: "remove", time: -0.25 } });
    assert.equal(JSON.parse(negative.content[0].text).args.time, -0.25);
    const count = bridge.calls.length;
    for (const args of [{}, { action: "bad_action" }, { action: "create", width: -1 }, { action: "create", bgColor: [0, 0, 2] }]) {
      const invalid = await client.callTool({ name: "ae_comp", arguments: args });
      assert.equal(invalid.isError, true);
    }
    assert.equal(bridge.calls.length, count, "Invalid requests must have zero host calls");
    const failed = await client.callTool({ name: "ae_comp", arguments: { action: "info", comp: "FAIL_FIXTURE" } });
    assert.equal(failed.isError, true);
    assert.deepEqual(JSON.parse(failed.content[0].text), { ok: false, code: "FIXTURE_HOST_ERROR", message: "Synthetic host failure", details: { op: "comp_info", fixture: true } });
  } finally { await client.close(); await server.close(); }
});

test("AC-090 SDK schema to production JSX error envelope preserves the zero-write sentinel", async () => {
  const f = keyFixture();
  const before = f.snapshot();
  const calls = [];
  const server = createStudioMcpServer({ async callOp(op, args) {
    calls.push(op);
    const result = f.run(op, args);
    if (!result.ok) throw new BridgeError(result.error.message, "EXTENDSCRIPT_ERROR", result.error);
    return result.data;
  } });
  const client = new Client({ name: "WP00-host-contract", version: "0.0.0" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(a); await client.connect(b);
    const result = await client.callTool({ name: "ae_keyframe", arguments: { action: "set", layer: "@id:22", property: "ADBE Opacity", keys: [] } });
    assert.equal(result.isError, true);
    const error = JSON.parse(result.content[0].text);
    assert.equal(error.code, "EXTENDSCRIPT_ERROR");
    assert.match(error.message, /non-empty/);
    assert.deepEqual(calls, ["keyframe_set"]);
    assert.deepEqual(f.writes, []);
    assert.deepEqual(f.snapshot(), before);
  } finally { await client.close(); await server.close(); }
});

test("AC-094 production HTTP factory supports owned loopback callTool and session deletion", async () => {
  const bridge = recordingBridge();
  const httpServer = createStudioHttpServer(bridge);
  const client = new Client({ name: "WP00-http", version: "0.0.0" });
  let transport;
  try {
    await new Promise(resolve => httpServer.listen(0, "127.0.0.1", resolve));
    const url = new URL(`http://127.0.0.1:${httpServer.address().port}/mcp`);
    transport = new StreamableHTTPClientTransport(url);
    await client.connect(transport);
    const sid = transport.sessionId;
    assert.ok(sid);
    const result = await client.callTool({ name: "ae_property", arguments: { action: "get", comp: "@id:11", layer: "@id:22", property: ["ADBE Transform Group", "ADBE Position"] } });
    assert.equal(JSON.parse(result.content[0].text).op, "property_get");
    assert.deepEqual(bridge.calls[0].args.property, ["ADBE Transform Group", "ADBE Position"]);
    await transport.terminateSession();
    const removed = await fetch(url, { method: "GET", headers: { "mcp-session-id": sid } });
    assert.equal(removed.status, 400);
    assert.match(await removed.text(), /Invalid or missing MCP session/);
  } finally {
    await client.close();
    httpServer.closeAllConnections();
    await new Promise(resolve => httpServer.close(resolve));
  }
});
