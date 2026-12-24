import { z } from "zod";
import { wrapHandler } from "./util.mjs";

const ref = z.union([z.string(), z.number()]);

export function registerShapeTool(server, bridge) {
  server.registerTool(
    "ae_shape",
    {
      description:
        "Shape layer tools including Explode Shape Layers (explode_groups with automatic geometric anchor centering) and ALL 10 shape modifiers (merge, offset, pucker_bloat, repeater, round_corners, trim, twist, wiggle_paths, wiggle_transform, zig_zag). Actions: inspect, add_group, add_element, path_get, path_set, operator_add, operator_set, explode_groups.",
      inputSchema: {
        action: z.enum([
          "inspect",
          "add_group",
          "add_element",
          "path_get",
          "path_set",
          "operator_add",
          "operator_set",
          "explode_groups"
        ]),
        comp: ref.optional(),
        layer: ref,
        group: z.union([z.string(), z.array(ref)]).optional().describe("Dotted group path inside Contents (omitted = root Contents)."),
        name: z.string().optional(),
        transform: z.record(z.string(), z.unknown()).optional(),
        element: z.enum(["rect", "ellipse", "polystar", "path", "fill", "gradient_fill", "stroke", "gradient_stroke"]).optional(),
        path: ref.optional(),
        shape: z.unknown().optional().describe("Array of [x,y] vertices, {preset, center, size}, or {vertices, inTangents, outTangents, closed}."),
        atTime: z.number().optional(),
        operator: z.enum([
          "merge",
          "offset",
          "pucker_bloat",
          "repeater",
          "round_corners",
          "trim",
          "twist",
          "wiggle_paths",
          "wiggle_transform",
          "zig_zag"
        ]).optional(),
        operatorIndex: z.number().int().positive().optional(),
        params: z.record(z.string(), z.unknown()).optional().describe("Exact child matchNames or names. For stroke width use 'ADBE Vector Stroke Width' (not width or strokeWidth)."),
        moveTo: z.number().int().positive().optional(),
        centerAnchor: z.boolean().optional().describe("Auto-center each exploded layer's anchor point to its geometry bounds (default true)."),
        keepOriginal: z.enum(["hide", "guide", "keep", "delete"]).optional().describe("What to do with original layer after explode_groups (default 'hide')."),
        namePrefix: z.string().optional()
      }
    },
    wrapHandler(async (args) => {
      const opMap = {
        inspect: "shape_inspect",
        add_group: "shape_add_group",
        add_element: "shape_add_element",
        path_get: "shape_path_get",
        path_set: "shape_path_set",
        operator_add: "shape_operator_add",
        operator_set: "shape_operator_set",
        explode_groups: "shape_explode_groups"
      };
      return await bridge.callOp(opMap[args.action], args);
    })
  );
}
