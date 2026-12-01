import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("MCP stdio server completes handshake, exposes v0.3.1 instructions and all 26 tools", async () => {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [path.join(REPO_ROOT, "server", "index.mjs")],
    cwd: REPO_ROOT
  });
  const client = new Client({ name: "ae-mcp-studio-test-client", version: "0.3.1" });

  try {
    await client.connect(transport);
    const instructions = client.getInstructions();
    assert.ok(instructions && instructions.includes("v0.3.1"), "Expected v0.3.1 instructions");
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
      "ae_text"
    ]);
  } finally {
    await client.close();
  }
});
