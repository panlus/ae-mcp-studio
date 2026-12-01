import { z } from "zod";
import { listPresets } from "../services/assets.mjs";
import { wrapHandler } from "./util.mjs";

const ref = z.union([z.string(), z.number()]);

export function registerPresetTool(server, bridge) {
  server.registerTool(
    "ae_preset",
    {
      description:
        "Browse, search, and apply After Effects animation presets (.ffx) from User Presets, AE Built-in Presets, or custom folders. Actions: list, search, apply.",
      inputSchema: {
        action: z.enum(["list", "search", "apply"]),
        query: z.string().optional().describe("Keyword filter for preset name/category."),
        source: z.enum(["all", "user", "builtin", "custom"]).optional().describe("Preset directory source (default 'all')."),
        category: z.string().optional().describe("Subfolder category filter."),
        dir: z.string().optional().describe("Custom preset folder path."),
        limit: z.number().int().min(1).max(200).optional(),
        comp: ref.optional().describe("Comp name or '@id:N' for action='apply'."),
        layer: ref.optional().describe("Target layer name, index, or '@id:N' for action='apply'."),
        path: z.string().optional().describe("Exact .ffx file path (or provide 'name' / 'query' to auto-resolve top match)."),
        name: z.string().optional().describe("Preset name to look up if 'path' is omitted."),
        atTime: z.number().min(0).optional().describe("Timeline timestamp in seconds at which the preset is applied.")
      }
    },
    wrapHandler(async (args) => {
      if (args.action === "list" || args.action === "search") {
        return await listPresets({
          query: args.query || args.name || "",
          source: args.source || "all",
          category: args.category,
          dir: args.dir,
          limit: args.limit || 50
        });
      }

      if (args.action === "apply") {
        if (args.layer === undefined) {
          throw new Error("ae_preset(action='apply') requires 'layer'");
        }
        let ffxPath = args.path;
        if (!ffxPath) {
          const q = args.name || args.query;
          if (!q) throw new Error("ae_preset(action='apply') requires 'path' or 'name'/'query'");
          const found = await listPresets({
            query: q,
            source: args.source || "all",
            category: args.category,
            dir: args.dir,
            limit: 5
          });
          if (!found.presets.length) {
            throw new Error(`No .ffx preset matched '${q}'`);
          }
          const exact = found.presets.find((p) => p.name.toLowerCase() === q.toLowerCase());
          ffxPath = (exact || found.presets[0]).path;
        }
        return await bridge.callOp("preset_apply", {
          comp: args.comp,
          layer: args.layer,
          path: ffxPath,
          atTime: args.atTime
        });
      }

      throw new Error(`Unsupported ae_preset action: ${args.action}`);
    })
  );
}
