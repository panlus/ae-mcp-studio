import data from "../../cep/user-data.cjs";
import { z } from "zod";
import { findFfmpeg } from "../../platform/index.mjs";
import {
  addAssetRoot,
  buildAssetPreviewStrip,
  findAssetByIdOrPath,
  getAssetRoots,
  indexAssetRoots,
  removeAssetRoot,
  searchAssets
} from "../services/assets.mjs";
import { wrapHandler } from "./util.mjs";

const ref = z.union([z.string(), z.number()]);

export function registerAssetsTool(server, bridge) {
  server.registerTool(
    "ae_assets",
    {
      description:
        "Discover, index, visually preview, and import local After Effects asset packs (Motion Bro pack.json, AEViewer packs, local .aep/.ffx/.wav/.mp3/.mp4 folders). Actions: roots (list/add/remove asset root directories), index (rebuild local index), search (keyword & type search), preview (extract contact strip from asset .mp4/.png preview), import (import .aep/.ffx/audio/footage into project & comp).",
      inputSchema: {
        action: z.enum(["roots", "index", "search", "preview", "import"]),
        mode: z.enum(["list", "add", "remove"]).optional().describe("Sub-action for action='roots' (default 'list')."),
        rootPath: z.string().optional().describe("Folder path for roots add/remove."),
        label: z.string().optional().describe("Display label for added asset root."),
        query: z.string().optional().describe("Search keywords (space-separated AND matching)."),
        type: z.enum(["all", "aep", "audio", "ffx", "video", "image", "mogrt"]).optional(),
        pack: z.string().optional().describe("Filter by pack name substring."),
        limit: z.number().int().min(1).max(200).optional(),
        id: z.string().optional().describe("Asset ID returned by ae_assets search."),
        path: z.string().optional().describe("Direct file path (alternative to id)."),
        outPath: z.string().optional().describe("Destination image path for preview strip."),
        count: z.number().int().min(2).max(8).optional().describe("Preview strip frame count (default 4)."),
        comp: ref.optional().describe("Target comp for action='import'."),
        targetLayer: ref.optional().describe("Target layer when importing an .ffx preset."),
        addToComp: z.boolean().optional().describe("Add imported item to active/specified comp (default true)."),
        atTime: z.number().optional().describe("Timeline start time in seconds for imported layer."),
        folder: z.string().optional().describe("Project bin folder name for organizing imported items."),
        fitToComp: z.boolean().optional().describe("Scale imported comp/footage layer to match target comp dimensions."),
        collapseTransformations: z.boolean().optional().describe("Set Collapse Transformations on imported precomp layer.")
      }
    },
    wrapHandler(async (args) => {
      if (args.action === "roots") {
        const sub = args.mode || "list";
        if (sub === "add") {
          const roots = await addAssetRoot(args.rootPath, args.label);
          return { action: "add", roots };
        }
        if (sub === "remove") {
          const roots = await removeAssetRoot(args.rootPath);
          return { action: "remove", roots };
        }
        return data.withWarning({ action: "list", roots: await getAssetRoots() });
      }

      if (args.action === "index") {
        return data.withWarning(await indexAssetRoots());
      }

      if (args.action === "search") {
        return await searchAssets({
          query: args.query || "",
          type: args.type || "all",
          pack: args.pack,
          limit: args.limit || 25
        });
      }

      if (args.action === "preview") {
        const item = findAssetByIdOrPath({ id: args.id, path: args.path });
        const previewFile = item.previewPath || (item.path && /\.(mp4|mov|gif|png|jpe?g)$/i.test(item.path) ? item.path : null);
        if (!previewFile) {
          return { hasPreview: false, item, note: "No sibling .mp4 or image preview available for this item" };
        }
        const ffmpegPath = await findFfmpeg();
        return await buildAssetPreviewStrip(previewFile, {
          ffmpegPath,
          outPath: args.outPath,
          count: args.count || 4
        });
      }

      if (args.action === "import") {
        const item = findAssetByIdOrPath({ id: args.id, path: args.path });
        return await bridge.callOp("asset_import", {
          path: item.path,
          comp: args.comp,
          targetLayer: args.targetLayer,
          addToComp: args.addToComp,
          atTime: args.atTime,
          folder: args.folder,
          fitToComp: args.fitToComp,
          collapseTransformations: args.collapseTransformations
        });
      }

      throw new Error(`Unsupported ae_assets action: ${args.action}`);
    })
  );
}
