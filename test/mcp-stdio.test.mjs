import { permitNode, tempRoot } from "./support/isolation.mjs";
import { spawn } from "node:child_process";
import fs from "node:fs";
import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("MCP stdio server completes handshake, exposes v0.3.2 instructions and all 27 tools", async () => {
  const args = [path.join(REPO_ROOT, "test", "support", "stdio-host.mjs")];
  permitNode(args);
  const transport = new StdioClientTransport({
    command: process.execPath,
    args,
    env: { WP00_PARENT_TEMP: tempRoot },
    cwd: REPO_ROOT
  });
  const client = new Client({ name: "ae-mcp-studio-test-client", version: "0.3.2" });

  try {
    await client.connect(transport);
    const instructions = client.getInstructions();
    assert.ok(instructions && instructions.includes("v0.3.2"), "Expected v0.3.2 instructions");
    assert.ok(instructions.includes("Editability first"), "Expected engineering instructions");
    assert.ok(instructions.includes("hybrid_precomp"), "Expected hybrid 3D precomp rule");

    const listed = await client.listTools();
    const names = listed.tools.map((t) => t.name).sort();
    assert.deepEqual(names, [
      "ae_3d",
      "ae_app",
      "ae_assets",
      "ae_audio",
      "ae_batch",
      "ae_comp",
      "ae_dialog",
      "ae_effect",
      "ae_eval_jsx",
      "ae_expression",
      "ae_footage",
      "ae_guide",
      "ae_item",
      "ae_keyframe",
      "ae_layer",
      "ae_library",
      "ae_marker",
      "ae_mask",
      "ae_preset",
      "ae_project",
      "ae_property",
      "ae_render_queue",
      "ae_render_visual",
      "ae_shape",
      "ae_status",
      "ae_task",
      "ae_text"
    ]);
    const result = await client.callTool({ name: "ae_comp", arguments: { action: "time_set", comp: "@id:11", time: 2.5 } });
    assert.deepEqual(JSON.parse(result.content[0].text), { fixture: true, op: "comp_time_set", args: { comp: "@id:11", time: 2.5 }, sequence: 1 });
    const invalid = await client.callTool({ name: "ae_comp", arguments: { action: "time_set", time: -1 } });
    assert.equal(invalid.isError, true);
    const after = await client.callTool({ name: "ae_comp", arguments: { action: "info", comp: "@id:11" } });
    assert.equal(JSON.parse(after.content[0].text).sequence, 2, "Invalid schema must never reach bridge");
  } finally {
    await client.close();
  }
});

test("a different index.mjs can import the factory without taking over stdin or stdout", async () => {
  const folder = fs.mkdtempSync(path.join(tempRoot, "客户端 # "));
  const wrapper = path.join(folder, "index.mjs");
  const url = pathToFileURL(path.join(REPO_ROOT, "server", "index.mjs")).href;
  fs.writeFileSync(wrapper, [
    'const before = process.stdin.listenerCount("data");',
    'const mod = await import(' + JSON.stringify(url) + ');',
    'await new Promise(resolve => setImmediate(resolve));',
    'if (typeof mod.createStudioMcpServer !== "function" || process.stdin.listenerCount("data") !== before) process.exitCode = 1;'
  ].join("\n"));
  permitNode([wrapper]);
  const child = spawn(process.execPath, [wrapper], { cwd: folder, timeout: 15000, windowsHide: true });
  let output = "", errors = "";
  child.stdout.on("data", c => { output += c; });
  child.stderr.on("data", c => { errors += c; });
  child.stdin.end();
  const exit = await new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("close", resolve);
  });
  assert.equal(exit, 0, errors);
  assert.equal(output, "");
  assert.doesNotMatch(errors, /stdio server ready/);
});
