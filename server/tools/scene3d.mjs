import { z } from "zod";
import { wrapHandler } from "./util.mjs";

const ref = z.union([z.string(), z.number()]);

export function registerScene3dTool(server, bridge) {
  server.registerTool(
    "ae_3d",
    {
      description:
        "Inspect and configure 3D comp renderer (Classic / Advanced 3D / Cinema 4D), cameras, lights, 3D materials, and cross-comp hybrid 3D workflows. Actions: info, renderer_set, camera_set, light_set, material_set, link_camera, hybrid_precomp.",
      inputSchema: {
        action: z.enum([
          "info",
          "renderer_set",
          "camera_set",
          "light_set",
          "material_set",
          "link_camera",
          "hybrid_precomp"
        ]),
        comp: ref.optional().describe("Target comp (or master comp for hybrid_precomp, child comp for link_camera)."),
        layer: ref.optional(),
        renderer: z.string().optional().describe("Friendly ('classic', 'advanced', 'c4d') or exact renderer matchName."),
        lightType: z.enum(["point", "spot", "parallel", "ambient", "environment"]).optional(),
        params: z.record(z.string(), z.unknown()).optional(),
        masterComp: ref.optional().describe("Source master comp containing masterCamera (for action='link_camera')."),
        masterCamera: ref.optional().describe("Master camera layer ref (auto-detected if omitted)."),
        targetCamera: ref.optional().describe("Existing camera layer inside child comp to drive (optional)."),
        precompLayerName: z.string().optional().describe("Precomp layer name in masterComp for startTime alignment (auto-detected if omitted)."),
        forceWorldSpace: z.boolean().optional().describe("Always use toWorld() world-space sync even if masterCamera has no parent."),
        syncLights: z.boolean().optional().describe("Also create and sync matching world-space lights from masterComp into child comp."),
        layers: z.array(ref).optional().describe("Layer refs to isolate into hybrid 3D precomp (for action='hybrid_precomp')."),
        name: z.string().optional().describe("New precomp or linked camera name."),
        masterRenderer: z.string().optional().describe("Optionally set master comp renderer during hybrid_precomp (e.g. 'classic')."),
        moveAllAttributes: z.boolean().optional()
      }
    },
    wrapHandler(async (args) => {
      const opMap = {
        info: "scene3d_info",
        renderer_set: "scene3d_renderer_set",
        camera_set: "scene3d_camera_set",
        light_set: "scene3d_light_set",
        material_set: "scene3d_material_set",
        link_camera: "scene3d_link_camera",
        hybrid_precomp: "scene3d_hybrid_precomp"
      };
      return await bridge.callOp(opMap[args.action], args);
    })
  );
}
