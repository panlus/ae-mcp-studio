import { z } from "zod";
import { wrapHandler } from "./util.mjs";

export function registerBatchTool(server, bridge) {
  server.registerTool(
    "ae_batch",
    {
      description:
        "Execute multiple internal host ops sequentially inside a single AE Undo group, returning per-step results. A failed parameter counts as a failed step. onError='stop' (default) skips later steps, 'continue' attempts them unless recovery is uncertain. Call project save, snapshot, revert, frame rendering and app restart separately via their dedicated tools. No automatic batch rollback. Inspect results and unexecuted before retrying.",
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
