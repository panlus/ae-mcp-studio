import { z } from "zod";
import { wrapHandler } from "./util.mjs";

const ref = z.union([z.string(), z.number()]);

export function registerExpressionTool(server, bridge) {
  server.registerTool(
    "ae_expression",
    {
      description:
        "Manage AE expressions. Actions: set (raw expression or cross-layer link), clear, validate (scan comp or project for reported errors, including disabled expressions), autofix (app.project.autoFixExpressions).",
      inputSchema: {
        action: z.enum(["set", "clear", "validate", "autofix"]),
        comp: ref.optional(),
        layer: ref.optional(),
        property: z.union([z.string(), z.array(ref)]).optional(),
        expression: z.string().optional(),
        enabled: z.boolean().optional(),
        link: z
          .object({
            comp: z.string().optional(),
            layer: ref,
            property: z.string()
          })
          .optional()
          .describe("Source comp (default destination comp), layer and property alias or dot path. @id:N resolves at creation. AE expressions use names or explicit numeric layer indices, not persistent IDs. Use unique names and recheck after renaming or reordering."),
        from: z.string().optional(),
        to: z.string().optional()
      }
    },
    wrapHandler(async (args) => {
      const opMap = {
        set: "expression_set",
        clear: "expression_clear",
        validate: "expression_validate",
        autofix: "expression_autofix"
      };
      return await bridge.callOp(opMap[args.action], args);
    })
  );
}
