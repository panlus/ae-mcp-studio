import { z } from "zod";
import { wrapHandler } from "./util.mjs";

export function registerEffectTool(server, bridge) {
  server.registerTool(
    "ae_effect",
    {
      description:
        "Inspect and manipulate AE and third-party effects. Use list first for instance matchNames, parameter types, reported bounds, enabled state, keys, values and AE 26+ dropdown text. canSetValue is inferred from type. Actions: list, add, set (per-parameter results, partial writes possible), remove, reorder, copy, probe_enum (tries writes to probe dropdown values and dependencies).",
      inputSchema: {
        action: z
          .enum(["list", "add", "set", "remove", "reorder", "copy", "probe_enum"])
          .describe("Effect action."),
        comp: z.union([z.string(), z.number()]).optional().describe("Comp name or '@id:N' (defaults to active comp)."),
        layer: z.union([z.string(), z.number()]).describe("Layer name, 1-based index, or '@id:N'."),
        effect: z.union([z.string(), z.number()]).optional().describe("Effect matchName, display name, or 1-based index."),
        name: z.string().optional().describe("Optional display name when adding or renaming an effect."),
        enabled: z.boolean().optional().describe("Enable/disable effect for action=set."),
        includeParams: z.boolean().optional().describe("Include parameter list (default true for list, false for add)."),
        includeValues: z.boolean().optional().describe("Include current values in list (default true)."),
        onlyEnabled: z.boolean().optional().describe("Only return currently enabled parameters (default false)."),
        params: z.record(z.string(), z.unknown()).optional().describe("For set, map the exact parameter matchName, name or #index (1-based) to its value. Do not add quotes inside keys. Inspect written and results on failure. Read back unknown writes before retrying."),
        toIndex: z.number().int().positive().optional().describe("Target 1-based stack index for action=reorder."),
        toLayer: z.union([z.string(), z.number()]).optional().describe("Target layer for static parameter copy (defaults to same layer). Animated keys are not copied."),
        enumParam: z.union([z.string(), z.number()]).optional().describe("Dropdown parameter name/matchName for action=probe_enum."),
        min: z.number().int().optional().describe("Min enum integer to probe."),
        max: z.number().int().optional().describe("Max enum integer to probe."),
        watchParams: z.array(z.union([z.string(), z.number()])).optional().describe("Sibling params whose .enabled transitions to watch during probe_enum."),
        allowHazard: z.boolean().optional().describe("action=add or copy: allow adding GUI-hazard plugins (Red Giant Universe) in the GUI. Default false: they hung AE; apply them headless instead.")
      }
    },
    wrapHandler(async (args) => {
      switch (args.action) {
        case "list":
          return await bridge.callOp("effect_list", args);
        case "add":
          return await bridge.callOp("effect_add", args);
        case "set":
          return await bridge.callOp("effect_set", args);
        case "remove":
          return await bridge.callOp("effect_remove", args);
        case "reorder":
          return await bridge.callOp("effect_reorder", args);
        case "copy":
          return await bridge.callOp("effect_copy", args);
        case "probe_enum":
          return await bridge.callOp("effect_probe_enum", args);
        default:
          throw new Error(`Unsupported ae_effect action: ${args.action}`);
      }
    })
  );
}
