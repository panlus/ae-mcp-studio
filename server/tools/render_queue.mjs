import { z } from "zod";
import path from "node:path";
import { wrapHandler } from "./util.mjs";

const ref = z.union([z.string(), z.number()]);

async function startQueue(args, bridge, verify) {
  if (!args.index || !args.comp || !args.outputPath || !path.isAbsolute(args.outputPath)) {
    throw new Error("Use list first. start requires index, comp and an absolute outputPath.");
  }
  if (args.template || args.omTemplate || args.rsTemplate || args.timeSpanStart !== undefined ||
      args.timeSpanDuration !== undefined || args.render !== undefined || args.all || args.overwrite) {
    throw new Error("Configure the item with add or item_set before start. Use a fresh output file.");
  }
  const expected = await bridge.callOp("rq_preflight", args);
  if (path.resolve(expected.outputPath) !== path.resolve(args.outputPath)) {
    throw new Error("AE resolved a different output file. Use the exact path returned by list.");
  }
  bridge.reportProgress?.({ ...expected, phase: "queue_ready" });
  const result = await bridge.callOp("rq_start", { ...args, expected }, { timeoutMs: args.timeoutMs || 600000 });
  if (result.status !== "DONE") {
    throw Object.assign(new Error("AE Render Queue stopped: " + result.status), {
      code: result.status === "USER_STOPPED" ? "TASK_CANCELLED" : "RENDER_FAILED", details: result
    });
  }
  bridge.reportProgress?.({ ...result, phase: "verifying" });
  const { outputPath, width, height, frameRate, duration } = result;
  const signal = bridge.beginVerification?.();
  try {
    const verification = await verify(outputPath, { width, height, frameRate, duration }, { signal });
    return { ...result, verification };
  } catch (err) {
    if (signal?.aborted) {
      throw Object.assign(new Error("AE finished rendering. Verification was cancelled. The output file was kept."), {
        code: "TASK_CANCELLED", details: { render: result, verified: false }
      });
    }
    throw Object.assign(new Error("AE finished but output verification failed. Inspect the existing file before retrying. " + err.message), {
      code: err.code || "OUTPUT_VERIFICATION_FAILED", details: { render: result, verification: err.details }
    });
  }
}

export function registerRenderQueueTool(server, bridge, services = {}) {
  server.registerTool(
    "ae_render_queue",
    {
      description:
        "Manage AE Render Queue and MOGRT. add and item_set only configure. Use templates for exact local names. For start, list first, then supply index, comp (@id:N) and the exact absolute outputPath of the sole checked item. Starts a blocking AE render to one new video file and verifies it. To stop during AE rendering use the AE UI. aerender runs separately from a saved project, with comp and outputPath.",
      inputSchema: {
        action: z.enum(["list", "add", "item_set", "start", "aerender", "remove", "control", "templates", "mogrt_param", "mogrt_export"]),
        comp: ref.optional(),
        index: z.number().int().positive().optional(),
        all: z.boolean().optional(),
        render: z.boolean().optional(),
        template: z.string().min(1).optional().describe("Legacy output module template for add or item_set."),
        rsTemplate: z.string().min(1).optional(),
        omTemplate: z.string().min(1).optional(),
        outputPath: z.string().optional(),
        timeoutMs: z.number().int().positive().max(86400000).optional(),
        timeSpanStart: z.number().min(0).optional(),
        timeSpanDuration: z.number().positive().optional(),
        controlAction: z.enum(["pause", "resume", "stop"]).optional(),
        layer: ref.optional(),
        property: z.union([z.string(), z.array(ref)]).optional(),
        mode: z.enum(["check", "add", "addAs"]).optional(),
        name: z.string().optional(),
        overwrite: z.boolean().optional()
      }
    },
    wrapHandler(async (args) => {
      if (args.action === "start") {
        const verify = services.verifyRenderOutput || (await import("../services/render-output.mjs")).verifyRenderOutput;
        return startQueue(args, bridge, verify);
      }
      if (args.action === "aerender") {
        const render = services.renderBackground || (await import("../services/render-background.mjs")).renderBackground;
        return render(args, bridge);
      }
      if (args.action === "control") {
        return await bridge.callOp("rq_control", { actionName: args.controlAction });
      }
      const opMap = {
        list: "rq_list",
        add: "rq_add",
        item_set: "rq_item_set",
        remove: "rq_remove",
        templates: "rq_templates",
        mogrt_param: "mogrt_param",
        mogrt_export: "mogrt_export"
      };
      return await bridge.callOp(opMap[args.action], args);
    })
  );
}
