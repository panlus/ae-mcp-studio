import { z } from "zod";
import { wrapHandler } from "./util.mjs";

const RECENT_EXECS = [];
const MAX_RECENT = 20;

export function getRecentExecutions() {
  return [...RECENT_EXECS];
}

export function registerEvalJsxTool(server, bridge) {
  server.registerTool(
    "ae_eval_jsx",
    {
      description:
        "Prefer a domain tool. Custom ES3 ExtendScript runs in an UndoGroup with project, comp, findComp(ref), findLayer(comp, ref), resolveProp(layer, ref), log(...). Returns result and logs. Errors include phase, hint and user line/sourceLine when available. Use var/function only. Inspect changes after runtime errors or timeouts before retrying.",
      inputSchema: {
        code: z.string().min(1).describe("ES3 ExtendScript function body. Use 'return ...;' to return data."),
        undoName: z.string().optional().describe("Custom AE Undo group label."),
        suppressDialogs: z.boolean().optional().describe("Suppress AE native dialogs during execution (default true). Pass false when adding or rendering third-party plugins. Never add/render Red Giant Universe (Universe_*) from the GUI: it hung AE."),
        timeoutMs: z.number().int().positive().max(120000).optional().describe("Timeout in ms (default 30000).")
      }
    },
    wrapHandler(async (args) => {
      const out = await bridge.evalJsx(args.code, {
        undoName: args.undoName,
        suppressDialogs: args.suppressDialogs,
        timeoutMs: args.timeoutMs
      });

      RECENT_EXECS.unshift({
        ts: new Date().toISOString(),
        undoName: args.undoName || null,
        code: args.code
      });
      if (RECENT_EXECS.length > MAX_RECENT) RECENT_EXECS.pop();

      return out;
    })
  );
}
