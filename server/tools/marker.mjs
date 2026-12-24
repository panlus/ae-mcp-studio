import { z } from "zod";
import { wrapHandler } from "./util.mjs";

const ref = z.union([z.string(), z.number()]);

export function registerMarkerTool(server, bridge) {
  server.registerTool(
    "ae_marker",
    {
      description:
        "Manage composition and layer timeline markers. Actions: list, add, remove, nearest, snap. For remove give either an exact time in seconds or a 1-based index. Negative times are valid. Use the actual time returned by add or list, since AE rounds times.",
      inputSchema: {
        action: z.enum(["list", "add", "remove", "nearest", "snap"]),
        comp: ref.optional(),
        layer: ref.optional(),
        time: z.number().optional(),
        index: z.number().int().positive().optional(),
        comment: z.string().optional(),
        duration: z.number().min(0).optional(),
        chapter: z.string().optional(),
        url: z.string().optional(),
        label: z.number().int().min(0).max(16).optional(),
        dir: z.enum(["nearest", "next", "prev"]).optional(),
        set: z.boolean().optional()
      }
    },
    wrapHandler(async (args) => {
      const opMap = {
        list: "marker_list",
        add: "marker_add",
        remove: "marker_remove",
        nearest: "marker_nearest",
        snap: "marker_snap"
      };
      return await bridge.callOp(opMap[args.action], args);
    })
  );
}
