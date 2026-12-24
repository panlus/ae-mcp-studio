import { z } from "zod";
import { wrapHandler } from "./util.mjs";

const ref = z.union([z.string(), z.number()]);

export function registerMaskTool(server, bridge) {
  server.registerTool(
    "ae_mask",
    {
      description:
        "Manage layer masks, paths, and mask keyframes (rotoscoping/morphing). Actions: list, add, set, path_get, path_set, keyframes, remove.",
      inputSchema: {
        action: z.enum(["list", "add", "set", "path_get", "path_set", "keyframes", "remove"]),
        comp: ref.optional(),
        layer: ref,
        mask: ref.optional().describe("Keyframes require the exact mask name or 1-based index. Prefer an index for duplicate names."),
        name: z.string().optional(),
        mode: z.enum(["add", "subtract", "intersect", "lighten", "darken", "difference", "none"]).optional(),
        inverted: z.boolean().optional(),
        locked: z.boolean().optional(),
        rotoBezier: z.boolean().optional(),
        color: z.array(z.number()).optional(),
        shape: z.unknown().optional(),
        feather: z.union([z.number(), z.array(z.number())]).optional(),
        opacity: z.number().optional(),
        expansion: z.number().optional(),
        atTime: z.number().optional(),
        property: z.enum(["path", "feather", "opacity", "expansion"]).optional(),
        keys: z.array(z.object({ t: z.number(), v: z.unknown() })).optional(),
        clearExisting: z.boolean().optional().describe("For an animated mask explicitly choose true to replace or false to merge. keys must be non-empty.")
      }
    },
    wrapHandler(async (args) => {
      const opMap = {
        list: "mask_list",
        add: "mask_add",
        set: "mask_set",
        path_get: "mask_path_get",
        path_set: "mask_path_set",
        keyframes: "mask_keyframes",
        remove: "mask_remove"
      };
      return await bridge.callOp(opMap[args.action], args);
    })
  );
}
