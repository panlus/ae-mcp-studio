import { z } from "zod";
import { wrapHandler } from "./util.mjs";

const ref = z.union([z.string(), z.number()]);

export function registerTextTool(server, bridge) {
  server.registerTool(
    "ae_text",
    {
      description:
        "TextDocument content/styling, variable font axes (AE 26+), and Text Animators supporting ALL 3 selectors (range, wiggly, expression). Actions: get, set, axis_add, animator_list, animator_add, selector_set.",
      inputSchema: {
        action: z.enum(["get", "set", "axis_add", "animator_list", "animator_add", "selector_set"]),
        comp: ref.optional(),
        layer: ref,
        text: z.string().optional(),
        font: z.string().optional(),
        fontSize: z.number().positive().optional(),
        applyFill: z.boolean().optional(),
        fillColor: z.array(z.number()).optional(),
        applyStroke: z.boolean().optional(),
        strokeColor: z.array(z.number()).optional(),
        strokeWidth: z.number().min(0).optional(),
        strokeOverFill: z.boolean().optional(),
        tracking: z.number().optional(),
        leading: z.number().optional(),
        baselineShift: z.number().optional(),
        justification: z.enum(["left", "center", "right"]).optional(),
        allCaps: z.boolean().optional(),
        smallCaps: z.boolean().optional(),
        tag: z.string().length(4).optional().describe("4-char variable font axis tag (e.g. 'wght', 'wdth')."),
        value: z.number().optional(),
        name: z.string().optional(),
        properties: z.record(z.string(), z.unknown()).optional().describe("Animator props, e.g. { position: [0, 40], opacity: 0 }."),
        selectorType: z.enum(["range", "wiggly", "expression"]).optional(),
        replaceDefaultSelector: z.boolean().optional(),
        selectorParams: z.record(z.string(), z.unknown()).optional().describe("Selector parameters; for selectorType='expression', pass { expression: '...' }."),
        animator: ref.optional(),
        selector: ref.optional(),
        params: z.record(z.string(), z.unknown()).optional()
      }
    },
    wrapHandler(async (args) => {
      const opMap = {
        get: "text_get",
        set: "text_set",
        axis_add: "text_axis_add",
        animator_list: "text_animator_list",
        animator_add: "text_animator_add",
        selector_set: "text_selector_set"
      };
      return await bridge.callOp(opMap[args.action], args);
    })
  );
}
