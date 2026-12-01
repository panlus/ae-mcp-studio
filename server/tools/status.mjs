import { z } from "zod";
import { detectAeDialogs, findAerender, findFfmpeg } from "../../platform/index.mjs";
import { wrapHandler } from "./util.mjs";

export function registerStatusTool(server, bridge) {
  server.registerTool(
    "ae_status",
    {
      description:
        "Inspect After Effects MCP Studio connection status: CEP bridge health, queue state, AE version, active composition, loaded ES3 JSX modules, OS-level modal dialogs, and local aerender/ffmpeg availability.",
      inputSchema: {
        includeToolsEnv: z.boolean().optional().describe("Include aerender/ffmpeg binary paths (default true).")
      }
    },
    wrapHandler(async (args) => {
      const dialogs = await detectAeDialogs();
      let health = null;
      let hostStatus = null;
      let bridgeError = null;

      try {
        health = await bridge.getHealth();
        if (!health.busy && !(dialogs.dialogs && dialogs.dialogs.length > 0)) {
          hostStatus = await bridge.callOp("status", {}, { timeoutMs: 8000, useWatchdog: true });
        }
      } catch (err) {
        bridgeError = { code: err?.code || "BRIDGE_ERROR", message: err?.message || String(err) };
      }

      const envTools = args.includeToolsEnv === false
        ? undefined
        : {
            aerender: await findAerender(),
            ffmpeg: await findFfmpeg()
          };

      return {
        connected: Boolean(health && !bridgeError),
        bridgeHealth: health,
        bridgeError,
        hostStatus,
        modalDialogs: dialogs,
        envTools
      };
    })
  );
}
