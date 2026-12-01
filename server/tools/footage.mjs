import { z } from "zod";
import { wrapHandler } from "./util.mjs";

const ref = z.union([z.string(), z.number()]);

export function registerFootageTool(server, bridge) {
  server.registerTool(
    "ae_footage",
    {
      description:
        "Manage project footage, image sequences, missing items, interpretation, and proxies. Actions: import, import_folder, missing, reload, replace, interpret, proxy.",
      inputSchema: {
        action: z.enum(["import", "import_folder", "missing", "reload", "replace", "interpret", "proxy"]),
        path: z.string().optional(),
        folderPath: z.string().optional(),
        targetFolder: z.string().optional(),
        folder: z.string().optional(),
        item: ref.optional(),
        comp: ref.optional(),
        layer: ref.optional(),
        sequence: z.boolean().optional(),
        forceAlphabetical: z.boolean().optional(),
        importAs: z.enum(["footage", "comp", "comp_cropped_layers", "project"]).optional(),
        fixExpressions: z.boolean().optional(),
        conformFrameRate: z.number().positive().optional(),
        loop: z.number().int().positive().optional(),
        invertAlpha: z.boolean().optional(),
        alphaMode: z.enum(["ignore", "straight", "premultiplied"]).optional(),
        remove: z.boolean().optional(),
        solidColor: z.array(z.number()).optional(),
        solidName: z.string().optional(),
        width: z.number().int().positive().optional(),
        height: z.number().int().positive().optional()
      }
    },
    wrapHandler(async (args) => {
      const opMap = {
        import: "footage_import",
        import_folder: "footage_import_folder",
        missing: "footage_missing",
        reload: "footage_reload",
        replace: "footage_replace",
        interpret: "footage_interpret",
        proxy: "footage_proxy"
      };
      return await bridge.callOp(opMap[args.action], args);
    })
  );
}
