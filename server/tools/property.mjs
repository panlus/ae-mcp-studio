import { z } from "zod";
import { wrapHandler } from "./util.mjs";

const ref = z.union([z.string(), z.number()]);

export function registerPropertyTool(server, bridge) {
  server.registerTool(
    "ae_property",
    {
      description:
        "Inspect and edit layer properties using friendly aliases, dotted paths (including multi-level ADBE matchNames and Effects.<fx>.<param>), or explicit path arrays. Actions: get, set, tree, separate.",
      inputSchema: {
        action: z.enum(["get", "set", "tree", "separate"]),
        comp: ref.optional(),
        layer: ref,
        property: z.union([z.string(), z.array(ref)]).optional().describe("Use opacity or ADBE Transform Group.ADBE Opacity. Use a path array for names containing dots."),
        value: z.unknown().optional(),
        root: z.union([z.string(), z.array(ref)]).optional(),
        maxDepth: z.number().int().min(1).max(10).optional(),
        maxNodes: z.number().int().min(10).max(2000).optional(),
        includeValues: z.boolean().optional(),
        separated: z.boolean().optional()
      }
    },
    wrapHandler(async (args) => {
      const opMap = {
        get: "property_get",
        set: "property_set",
        tree: "property_tree",
        separate: "property_separate"
      };
      return await bridge.callOp(opMap[args.action], args);
    })
  );
}
