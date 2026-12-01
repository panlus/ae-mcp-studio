import { z } from "zod";
import { wrapHandler } from "./util.mjs";

const ref = z.union([z.string(), z.number()]);

export function registerGuideTool(server, bridge) {
  server.registerTool(
    "ae_guide",
    {
      description:
        "Manage composition or layer guides (AE 26.5+). Actions: list, add, set, remove.",
      inputSchema: {
        action: z.enum(["list", "add", "set", "remove"]),
        comp: ref.optional(),
        layer: ref.optional(),
        orientation: z.enum(["horizontal", "vertical"]).optional(),
        positionType: z.enum(["pixel", "percentage"]).optional(),
        position: z.number().optional(),
        index: z.number().int().min(0).optional()
      }
    },
    wrapHandler(async (args) => {
      const opMap = {
        list: "guide_list",
        add: "guide_add",
        set: "guide_set",
        remove: "guide_remove"
      };
      return await bridge.callOp(opMap[args.action], args);
    })
  );
}
