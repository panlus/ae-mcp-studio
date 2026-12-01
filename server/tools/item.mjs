import { z } from "zod";
import { wrapHandler } from "./util.mjs";

const ref = z.union([z.string(), z.number()]);

export function registerItemTool(server, bridge) {
  server.registerTool(
    "ae_item",
    {
      description:
        "Organize and manage Project Panel items (comps/folders/footage). Actions: activate (open comp in viewer), organize (move to folder or auto byType), rename, set (comment/label/selected), remove.",
      inputSchema: {
        action: z.enum(["activate", "organize", "rename", "set", "remove"]),
        item: ref.optional(),
        folder: z.string().optional(),
        byType: z.boolean().optional(),
        name: z.string().optional(),
        comment: z.string().optional(),
        label: z.number().int().min(0).max(16).optional(),
        selected: z.boolean().optional()
      }
    },
    wrapHandler(async (args) => {
      const opMap = {
        activate: "item_activate",
        organize: "item_organize",
        rename: "item_rename",
        set: "item_set",
        remove: "item_remove"
      };
      return await bridge.callOp(opMap[args.action], args);
    })
  );
}
