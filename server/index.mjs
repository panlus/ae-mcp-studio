#!/usr/bin/env node
import http from "node:http";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { defaultBridge } from "./bridge-client.mjs";
import { registerTaskTool, taskOptions } from "./tools/task.mjs";
import { registerStatusTool } from "./tools/status.mjs";
import { registerDialogTool } from "./tools/dialog.mjs";
import { registerEvalJsxTool } from "./tools/eval_jsx.mjs";
import { registerProjectTool } from "./tools/project.mjs";
import { registerCompTool } from "./tools/comp.mjs";
import { registerEffectTool } from "./tools/effect.mjs";
import { registerVisualTool } from "./tools/visual.mjs";
import { registerLayerTool } from "./tools/layer.mjs";
import { registerPropertyTool } from "./tools/property.mjs";
import { registerKeyframeTool } from "./tools/keyframe.mjs";
import { registerExpressionTool } from "./tools/expression.mjs";
import { registerShapeTool } from "./tools/shape.mjs";
import { registerTextTool } from "./tools/text.mjs";
import { registerMaskTool } from "./tools/mask.mjs";
import { registerScene3dTool } from "./tools/scene3d.mjs";
import { registerFootageTool } from "./tools/footage.mjs";
import { registerItemTool } from "./tools/item.mjs";
import { registerMarkerTool } from "./tools/marker.mjs";
import { registerGuideTool } from "./tools/guide.mjs";
import { registerRenderQueueTool } from "./tools/render_queue.mjs";
import { registerAppTool } from "./tools/app.mjs";
import { registerAssetsTool } from "./tools/assets.mjs";
import { registerAudioTool } from "./tools/audio.mjs";
import { registerBatchTool } from "./tools/batch.mjs";
import { registerLibraryTool } from "./tools/library.mjs";
import { registerPresetTool } from "./tools/preset.mjs";

export const STUDIO_INSTRUCTIONS = [
  "You are operating After Effects through AE MCP Studio (ae-mcp-studio v0.4.0).",
  "1. Editability first. Prefer a few native temporal Bezier keys for transforms, opacity and effect animation. Keep velocity through passing keys. Use expressions for links, procedural motion and bounce. Honor explicit sampling or baking requests. For a visual adjustment, preserve the existing action unless asked to change it.",
  "2. Start editing with ae_status or ae_project(info) to confirm the project. After Save As, restore, reconnect or PROJECT_CHANGED/PROJECT_UNCONFIRMED, stop old edits. Read the project again, verify the intended file and re-identify comp/layers before starting new work. Never automatically replay old requests. After uncertain writes, inspect results first. Inspect properties and the effect stack before adding objects or guessing parameter values.",
  "3. Stateless stable addressing: always pass explicit 'comp' and '@id:<layerId>' across calls; never assume the user kept the active comp or layer indices unchanged.",
  "4. Hybrid 3D Renderer Precomp: NEVER degrade an entire Classic 3D master comp to Cinema 4D just for localized extruded text/shapes; isolate extruded geometry into a child precomp with ae_3d(action='hybrid_precomp') (Collapse Transformations OFF + world-space camera sync).",
  "5. Modal dialog safety: if any tool fails with code BLOCKED_BY_DIALOG, STOP mutating calls, report the dialog title/text (or inspect/dismiss with ae_dialog), and recover cleanly.",
  "6. Safe snapshots & visual stop-on-pass: use ae_project(action='snapshot') before risky edits; verify visual layout with ae_render_visual, and stop re-rendering once verified. Red Giant Universe hung AE in the GUI (add or render): ae_effect refuses it and ae_render_visual renders Universe comps with aerender (save first); apply Universe headless via AfterFX.com -noui -r (hazard list configurable in <userData>/ae-mcp-studio/config.json).",
  "7. Read separated Position with ae_keyframe(get) per axis. Before editing an effect, use ae_effect(list) to check the instance, exact parameter matchName, type, bounds and state. On partial failure, check written/results and read back before retrying failed keys.",
  "8. Name layers by role, group label colors by purpose and add short layer markers at major action boundaries. Set in/out points for actual visibility and dependencies, including holds, trails and precomp handles. Check expression links and errors, including disabled ones.",
  "For long renders/previews or batches, set background:true and a unique requestKey. Poll ae_task(status/result) in this session, cancel by taskId. Never resubmit an unknown or late job. ae_render_queue(add) only queues; start requires the intended index, comp and outputPath. aerender uses the saved project on disk.",
  "9. Prefer domain tools. ae_eval_jsx runs strictly ES3 (var/function only; no let/const/arrow functions/Object.keys/chained ternaries). See skills/ae-mcp-studio/SKILL.md for full compositing craft & AE gotchas."
].join("\n");

export function createStudioMcpServer(transportBridge = defaultBridge) {
  const bridge = transportBridge.createSession?.() ?? transportBridge;
  const mcp = new McpServer(
    {
      name: "ae-mcp-studio",
      version: "0.4.0"
    },
    {
      instructions: STUDIO_INSTRUCTIONS
    }
  );

  const server = {
    server: mcp.server,
    registerTool(name, config, handler) {
      const supportsTasks = ["ae_batch", "ae_render_queue", "ae_render_visual", "ae_eval_jsx"].includes(name);
      if (supportsTasks) config = { ...config, inputSchema: { ...config.inputSchema, ...taskOptions } };
      return mcp.registerTool(name, config, (args, extra) => {
        const { background, requestKey, ...input } = args;
        const run = () => handler(input, extra);
        return bridge.runTool ? bridge.runTool(name, args, run, mcp.server.getClientVersion(), extra.signal) : run();
      });
    }
  };
  registerTaskTool(mcp, bridge);
  const close = mcp.server.onclose;
  mcp.server.onclose = () => { bridge.closeTasks?.(); close?.call(mcp.server); };
  registerStatusTool(server, bridge);
  registerDialogTool(server, bridge);
  registerEvalJsxTool(server, bridge);
  registerProjectTool(server, bridge);
  registerCompTool(server, bridge);
  registerEffectTool(server, bridge);
  registerVisualTool(server, bridge);

  registerLayerTool(server, bridge);
  registerPropertyTool(server, bridge);
  registerKeyframeTool(server, bridge);
  registerExpressionTool(server, bridge);
  registerShapeTool(server, bridge);
  registerTextTool(server, bridge);
  registerMaskTool(server, bridge);
  registerScene3dTool(server, bridge);
  registerFootageTool(server, bridge);
  registerItemTool(server, bridge);
  registerMarkerTool(server, bridge);
  registerGuideTool(server, bridge);
  registerRenderQueueTool(server, bridge);
  registerAppTool(server, bridge);
  registerBatchTool(server, bridge);

  registerAudioTool(server, bridge);
  registerAssetsTool(server, bridge);
  registerPresetTool(server, bridge);
  registerLibraryTool(server, bridge);

  return mcp;
}

function parseCliArgs(argv) {
  const out = { http: false, port: 47930, host: "127.0.0.1" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--http") out.http = true;
    else if (a === "--port" && argv[i + 1]) out.port = Number(argv[++i]) || 47930;
    else if (a === "--host" && argv[i + 1]) out.host = argv[++i];
  }
  return out;
}

async function startStdio() {
  const server = createStudioMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("[ae-mcp-studio] MCP stdio server ready");
}

// Pure construction boundary: tests provide a bridge and own listen/close themselves.
export function createStudioHttpServer(bridge = defaultBridge) {
  const transports = new Map();

  const httpServer = http.createServer(async (req, res) => {
    const urlPath = (req.url || "/").split("?")[0];
    if (urlPath !== "/mcp") {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Not found. Use /mcp" }));
      return;
    }

    const sessionId = req.headers["mcp-session-id"];
    let transport = sessionId && transports.get(sessionId);

    if (!transport && req.method === "POST") {
      const server = createStudioMcpServer(bridge);
      transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => randomUUID(),
        onsessioninitialized: (sid) => {
          transports.set(sid, transport);
        }
      });
      transport.onclose = () => {
        if (transport.sessionId) transports.delete(transport.sessionId);
      };
      await server.connect(transport);
    }

    if (!transport) {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Invalid or missing MCP session" }));
      return;
    }

    try {
      await transport.handleRequest(req, res);
    } catch (err) {
      console.error("[ae-mcp-studio] HTTP handleRequest error:", err);
      if (!res.headersSent) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: err?.message || "Internal error" }));
      }
    }
  });

  return httpServer;
}

async function startHttp(host, port) {
  const httpServer = createStudioHttpServer();
  httpServer.listen(port, host, () => {
    console.error(`[ae-mcp-studio] MCP Streamable HTTP server listening at http://${host}:${port}/mcp`);
  });
}

// A client may import us from its own index.mjs. Never attach to its stdio.
function isEntry() {
  if (typeof import.meta.main === "boolean") return import.meta.main;
  if (!process.argv[1]) return false;
  try { return fs.realpathSync.native(process.argv[1]) === fs.realpathSync.native(fileURLToPath(import.meta.url)); }
  catch { return false; }
}
if (isEntry()) {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.http) {
    startHttp(opts.host, opts.port).catch((err) => {
      console.error(err);
      process.exit(1);
    });
  } else {
    startStdio().catch((err) => {
      console.error(err);
      process.exit(1);
    });
  }
}
