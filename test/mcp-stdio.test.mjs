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

test("Windows setup, panel, JSX and the update download agree with this release", async () => {
  const read = file => fs.readFileSync(path.join(REPO_ROOT, file), "utf8");
  const { version } = JSON.parse(read("package.json"));
  const lock = JSON.parse(read("package-lock.json"));
  assert.equal(lock.version, version);
  assert.equal(lock.packages[""].version, version);
  const manifest = read("cep/CSXS/manifest.xml");
  assert.ok(manifest.includes('ExtensionBundleVersion="' + version + '"'));
  assert.ok(manifest.includes('Id="com.aemcp.studio.panel" Version="' + version + '"'));
  assert.ok(read("cep/index.html").includes(">v" + version + "</button>"));
  assert.ok(read("cep/panel.js").includes('var VERSION = "' + version + '"'));
  assert.ok(read("cep/jsx/host.jsx").includes('AEMCP_STUDIO.version = "' + version + '"'));
  const { actionFor } = await import("../cep/updates.cjs");
  const name = "AE-MCP-Studio-" + version + "-win-x64.exe";
  const update = actionFor({ tag: "v" + version, version, assets: [name] },
    { kind: "bundled", platform: "win32", arch: "x64" });
  assert.equal(update.type, "download");
  assert.equal(update.url, "https://github.com/panlus/ae-mcp-studio/releases/download/v" + version + "/" + name);
});

test("MCP stdio server completes handshake, exposes v0.4.0 instructions and all 27 tools", async () => {
  const args = [path.join(REPO_ROOT, "test", "support", "stdio-host.mjs")];
  permitNode(args);
  const transport = new StdioClientTransport({
    command: process.execPath,
    args,
    env: { WP00_PARENT_TEMP: tempRoot },
    cwd: REPO_ROOT
  });
  const client = new Client({ name: "ae-mcp-studio-test-client", version: "0.4.0" });

  try {
    await client.connect(transport);
    assert.equal(client.getServerVersion().version, "0.4.0");
    const instructions = client.getInstructions();
    assert.ok(instructions && instructions.includes("v0.4.0"), "Expected v0.4.0 instructions");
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
