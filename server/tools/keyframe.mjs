import { z } from "zod";
import { wrapHandler } from "./util.mjs";

const ref = z.union([z.string(), z.number()]);
const bezierSchema = z.union([
  z.enum(["linear", "ease", "easeIn", "easeOut", "easeInOut", "expoOut", "quintOut", "cubicInOut", "snappy"]),
  z.array(z.number()).length(4)
]);

export function registerKeyframeTool(server, bridge) {
  server.registerTool(
    "ae_keyframe",
    {
      description:
        "Author clean, editable keyframes with Flow-style Cubic-Bezier ([x1,y1,x2,y2] or preset) -> AE speed/influence conversion. Actions: get, set, ease, edit, tangent, copy, offset, reverse, scale_timing, clear. For separated position, get returns axes.x/y (and z in 3D) with independent numKeys and keys, never merged keys. Static axes include currentValue. Check partial and per-axis error before use. Query xPosition, yPosition or zPosition directly for one axis.",
      inputSchema: {
        action: z.enum(["get", "set", "ease", "edit", "tangent", "copy", "offset", "reverse", "scale_timing", "clear"]),
        comp: ref.optional(),
        layer: ref,
        property: z.union([z.string(), z.array(ref)]),
        keys: z
          .array(
            z.object({
              t: z.number(),
              v: z.unknown(),
              bezier: bezierSchema.optional()
            })
          )
          .optional(),
        clearExisting: z.boolean().optional().describe("Set and copy replace existing keys by default. Set resets coincident key labels and interpolation on replacement. Use false to merge. To remove all keys use action=clear, never an empty keys array."),
        bezier: bezierSchema.optional().describe("Cubic-Bezier [x1,y1,x2,y2] or preset name (preferred over dense keyframes)."),
        preset: z.string().optional(),
        interpolation: z.enum(["linear", "bezier", "hold"]).optional(),
        ease: z.unknown().optional(),
        inEase: z.unknown().optional(),
        outEase: z.unknown().optional(),
        keyIndices: z.array(z.number().int().positive()).optional(),
        mode: z.enum(["add", "remove", "set_value", "set_label"]).optional(),
        time: z.number().optional(),
        keyIndex: z.number().int().positive().optional(),
        value: z.unknown().optional(),
        label: z.number().int().min(0).max(16).optional(),
        spatialAutoBezier: z.boolean().optional(),
        spatialContinuous: z.boolean().optional(),
        temporalAutoBezier: z.boolean().optional(),
        temporalContinuous: z.boolean().optional(),
        inSpatialTangent: z.array(z.number()).optional(),
        outSpatialTangent: z.array(z.number()).optional(),
        toComp: ref.optional(),
        toLayer: ref.optional(),
        toProperty: z.union([z.string(), z.array(ref)]).optional(),
        offset: z.number().optional().describe("For copy, destination time in seconds for the first copied key. For action=offset use delta instead."),
        delta: z.number().optional().describe("Seconds to shift existing keys with action=offset. For separated position use position for all axes, or xPosition/yPosition/zPosition for one."),
        factor: z.number().positive().optional().describe("Duration multiplier for scale_timing. 2 doubles duration and halves native Bezier speeds. 0.5 halves duration."),
        pivotTime: z.number().optional().describe("Fixed time in seconds. Defaults to the earliest key across the chosen tracks, shared by separated position axes.")
      }
    },
    wrapHandler(async (args) => {
      const opMap = {
        get: "keyframe_get",
        set: "keyframe_set",
        ease: "keyframe_ease",
        edit: "keyframe_edit",
        tangent: "keyframe_tangent",
        copy: "keyframe_copy",
        offset: "keyframe_offset",
        reverse: "keyframe_reverse",
        scale_timing: "keyframe_scale_timing",
        clear: "keyframe_clear"
      };
      return await bridge.callOp(opMap[args.action], args);
    })
  );
}
