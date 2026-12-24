import { z } from "zod";
import { wrapHandler } from "./util.mjs";

const layerRef = z.union([z.string(), z.number()]);

export function registerLayerTool(server, bridge) {
  server.registerTool(
    "ae_layer",
    {
      description:
        "Unified layer operations with native Layer.id support and modern arbitrary-layer Track Matte. Actions: create (solid/null/adjustment/text/shape/av/camera/light/mesh), info, set, track_matte, duplicate, remove, reorder, precompose, stagger, center_anchor, time_remap.",
      inputSchema: {
        action: z.enum([
          "create",
          "info",
          "set",
          "track_matte",
          "duplicate",
          "remove",
          "reorder",
          "precompose",
          "stagger",
          "center_anchor",
          "time_remap"
        ]),
        comp: layerRef.optional().describe("Comp name or '@id:N' (defaults to active comp)."),
        layer: layerRef.optional().describe("Layer name, 1-based index, or '@id:N'."),
        layers: z.array(layerRef).optional().describe("Array of layer refs for remove/precompose/stagger/center_anchor."),
        type: z.enum(["solid", "null", "adjustment", "text", "shape", "av", "camera", "light", "mesh"]).optional(),
        name: z.string().optional(),
        comment: z.string().optional(),
        item: layerRef.optional().describe("Project item ref for type='av'."),
        text: z.string().optional(),
        font: z.string().optional(),
        fontSize: z.number().positive().optional(),
        fillColor: z.array(z.number()).optional(),
        strokeColor: z.array(z.number()).optional(),
        strokeWidth: z.number().min(0).optional(),
        justification: z.enum(["left", "center", "right"]).optional(),
        shapeKind: z.enum(["rect", "ellipse"]).optional(),
        size: z.array(z.number()).optional(),
        color: z.array(z.number()).optional(),
        width: z.number().positive().optional(),
        height: z.number().positive().optional(),
        duration: z.number().positive().optional(),
        centerPoint: z.array(z.number()).optional(),
        zoom: z.number().positive().optional(),
        lightType: z.enum(["point", "spot", "parallel", "ambient", "environment"]).optional(),
        intensity: z.number().optional(),
        meshType: z.enum(["plane", "sphere", "cube", "cylinder", "cone", "torus"]).optional(),
        anchor: z.array(z.number()).optional(),
        position: z.array(z.number()).optional(),
        scale: z.array(z.number()).optional(),
        opacity: z.number().optional(),
        rotation: z.number().optional(),
        xRotation: z.number().optional(),
        yRotation: z.number().optional(),
        zRotation: z.number().optional(),
        orientation: z.array(z.number()).optional(),
        parent: layerRef.nullable().optional(),
        enabled: z.boolean().optional(),
        locked: z.boolean().optional(),
        shy: z.boolean().optional(),
        solo: z.boolean().optional(),
        threeDLayer: z.boolean().optional(),
        guideLayer: z.boolean().optional(),
        adjustmentLayer: z.boolean().optional(),
        collapseTransformation: z.boolean().optional(),
        preserveTransparency: z.boolean().optional(),
        effectsActive: z.boolean().optional(),
        environmentLayer: z.boolean().optional(),
        motionBlur: z.boolean().optional(),
        label: z.number().int().min(0).max(16).optional().describe("Layer label for create and set. Use 0 for None, 1–16 for AE label colors. Omit to keep the default or existing label."),
        inPoint: z.number().optional(),
        outPoint: z.number().optional(),
        startTime: z.number().optional(),
        stretch: z.number().optional(),
        blendMode: z.union([z.string(), z.number()]).optional(),
        matteLayer: layerRef.nullable().optional().describe("Track matte source layer (AE 2023+ supports any layer)."),
        mode: z.enum(["none", "alpha", "alpha_inverted", "luma", "luma_inverted"]).optional(),
        count: z.number().int().positive().optional(),
        targetLayer: layerRef.optional(),
        placement: z.enum(["before", "after", "top", "bottom"]).optional(),
        moveAllAttributes: z.boolean().optional(),
        stepSeconds: z.number().optional(),
        stepFrames: z.number().optional(),
        atTime: z.number().optional()
      }
    },
    wrapHandler(async (args) => {
      const opMap = {
        create: "layer_create",
        info: "layer_info",
        set: "layer_set",
        track_matte: "layer_track_matte",
        duplicate: "layer_duplicate",
        remove: "layer_remove",
        reorder: "layer_reorder",
        precompose: "layer_precompose",
        stagger: "layer_stagger",
        center_anchor: "layer_center_anchor",
        time_remap: "layer_time_remap"
      };
      return await bridge.callOp(opMap[args.action], args);
    })
  );
}
