import { z } from "zod";
import { wrapHandler } from "./util.mjs";

export function registerBatchTool(server, bridge) {
  server.registerTool(
    "ae_batch",
    {
      description:
        "Execute multiple internal host ops sequentially inside a single AE Undo group, returning per-step results. Supports onError='stop' (default) or 'continue'.",
      inputSchema: {
        steps: z
          .array(
            z.object({
              op: z.string().min(1),
              args: z.record(z.string(), z.unknown()).optional()
            })
          )
          .min(1),
        onError: z.enum(["stop", "continue"]).optional(),
        undoName: z.string().optional(),
        timeoutMs: z.number().int().positive().max(120000).optional()
      }
    },
    wrapHandler(async (args) => {
      return await bridge.callOp(
        "batch_run",
        { steps: args.steps, onError: args.onError || "stop" },
        { undoName: args.undoName || "AE MCP Studio: batch", timeoutMs: args.timeoutMs }
      );
    })
  );
}
