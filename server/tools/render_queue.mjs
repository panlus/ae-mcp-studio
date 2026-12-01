import { z } from "zod";
import { wrapHandler } from "./util.mjs";

const ref = z.union([z.string(), z.number()]);

export function registerRenderQueueTool(server, bridge) {
  server.registerTool(
    "ae_render_queue",
    {
      description:
        "Manage Render Queue and MOGRT export (non-blocking queuing; actual UI render runs asynchronously or via aerender). Actions: list, add, item_set, remove, control, templates, mogrt_param, mogrt_export.",
      inputSchema: {
        action: z.enum(["list", "add", "item_set", "remove", "control", "templates", "mogrt_param", "mogrt_export"]),
        comp: ref.optional(),
        index: z.number().int().positive().optional(),
        all: z.boolean().optional(),
        render: z.boolean().optional(),
        template: z.string().optional(),
        outputPath: z.string().optional(),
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
