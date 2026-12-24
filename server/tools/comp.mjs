import { z } from "zod";
import { wrapHandler } from "./util.mjs";

const compRefSchema = z.union([z.string(), z.number()]).optional().describe("Comp name or '@id:N' (defaults to active comp).");

export function registerCompTool(server, bridge) {
  server.registerTool(
    "ae_comp",
    {
      description:
        "Inspect, create, modify, audit, and slice After Effects compositions. Actions: list, info, create, modify, check, time_get, time_set, slice_screens (stage/LED multi-screen slicing with [0,0] anchor to prevent half-pixel blur).",
      inputSchema: {
        action: z
          .enum(["list", "info", "create", "modify", "check", "time_get", "time_set", "slice_screens"])
          .describe("Composition action."),
        comp: compRefSchema,
        name: z.string().optional(),
        width: z.number().int().positive().optional(),
        height: z.number().int().positive().optional(),
        pixelAspect: z.number().positive().optional(),
        frameRate: z.number().positive().optional().describe("For modify, 1–999 fps. Read back frame rate and work area after changes."),
        duration: z.number().positive().optional(),
        bgColor: z.array(z.number().min(0).max(1)).length(3).optional(),
        motionBlur: z.boolean().optional(),
        workAreaStart: z.number().min(0).optional(),
        workAreaDuration: z.number().positive().optional(),
        time: z.number().min(0).optional(),
        open: z.boolean().optional(),
        masterComp: z.union([z.string(), z.number()]).optional().describe("Master comp reference for slice_screens (defaults to comp/activeComp)."),
        screens: z
          .array(
            z.object({
              name: z.string().min(1),
              x: z.number().default(0),
              y: z.number().default(0),
              width: z.number().int().positive(),
              height: z.number().int().positive()
            })
          )
          .optional()
          .describe("Screen layout array for action=slice_screens."),
        folderName: z.string().optional().describe("Project folder name for slice comps."),
        namePrefix: z.string().optional().describe("Optional prefix for slice comp names."),
        addGuideOverlay: z.boolean().optional().describe("Add non-rendering Guide Layer border + coordinate label (default true)."),
        queueToRender: z.boolean().optional().describe("Add created slice comps to Render Queue (default false).")
      }
    },
    wrapHandler(async (args) => {
      switch (args.action) {
        case "list":
          return await bridge.callOp("comp_list", {});
        case "info":
          return await bridge.callOp("comp_info", { comp: args.comp });
        case "create":
          return await bridge.callOp("comp_create", args);
        case "modify":
          return await bridge.callOp("comp_modify", args);
        case "check":
          return await bridge.callOp("comp_check", { comp: args.comp });
        case "time_get":
          return await bridge.callOp("comp_time_get", { comp: args.comp });
        case "time_set":
          return await bridge.callOp("comp_time_set", { comp: args.comp, time: args.time });
        case "slice_screens":
          return await bridge.callOp("comp_slice_screens", args);
        default:
          throw new Error(`Unsupported ae_comp action: ${args.action}`);
      }
    })
  );
}
