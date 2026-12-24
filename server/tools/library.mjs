import data from "../../cep/user-data.cjs";
import { z } from "zod";
import {
  getLibraryItem,
  listLibrary,
  removeLibraryItem,
  renderSnippetCode,
  saveLibraryItem
} from "../services/library.mjs";
import { getRecentExecutions } from "./eval_jsx.mjs";
import { wrapHandler } from "./util.mjs";

const ref = z.union([z.string(), z.number()]);

export function registerLibraryTool(server, bridge) {
  server.registerTool(
    "ae_library",
    {
      description:
        "Personal reusable Expression & ES3 ExtendScript snippet library (bundled MIT starters + user snippets). Supports parameter substitution ({{param}}) and promoting recent successful ae_eval_jsx executions into reusable templates. Actions: list, search, get, save, promote_recent, apply, remove.",
      inputSchema: {
        action: z.enum(["list", "search", "get", "save", "promote_recent", "apply", "remove"]),
        id: z.string().optional().describe("Use the exact ID from list, including Chinese characters. Omit id on save to derive it from the name. asset-roots and asset-index are reserved."),
        kind: z.enum(["all", "expression", "jsx"]).optional(),
        query: z.string().optional(),
        tag: z.string().optional(),
        source: z.enum(["all", "bundled", "user"]).optional(),
        name: z.string().optional(),
        description: z.string().optional(),
        tags: z.array(z.string()).optional(),
        params: z.record(z.string(), z.unknown()).optional().describe("Parameter schema on save OR runtime parameter values on apply."),
        code: z.string().optional().describe("Expression or ES3 ExtendScript snippet code (supports {{param}} placeholders)."),
        recentIndex: z.number().int().min(0).max(19).optional().describe("0 = most recent ae_eval_jsx call (for promote_recent)."),
        listOnly: z.boolean().optional().describe("Return recent ae_eval_jsx history without saving (for promote_recent)."),
        comp: ref.optional(),
        layer: ref.optional().describe("Target layer (required when applying an 'expression' snippet)."),
        property: ref.optional().describe("Target property (required when applying an 'expression' snippet).")
      }
    },
    wrapHandler(async (args) => {
      if (args.action === "list" || args.action === "search") {
        return data.withWarning(listLibrary({
          query: args.query || "",
          kind: args.kind || "all",
          tag: args.tag,
          source: args.source || "all"
        }));
      }

      if (args.action === "get") {
        if (!args.id) throw new Error("ae_library(action='get') requires 'id'");
        return getLibraryItem(args.id);
      }

      if (args.action === "save") {
        return saveLibraryItem({
          id: args.id,
          kind: args.kind === "jsx" || args.kind === "expression" ? args.kind : "expression",
          name: args.name,
          description: args.description,
          tags: args.tags,
          params: args.params,
          code: args.code
        });
      }

      if (args.action === "promote_recent") {
        const recent = getRecentExecutions();
        if (args.listOnly) {
          return {
            count: recent.length,
            recent: recent.map((r, index) => ({
              index,
              ts: r.ts,
              undoName: r.undoName,
              preview: r.code.slice(0, 140)
            }))
          };
        }
        if (recent.length === 0) {
          throw new Error("No recent ae_eval_jsx execution in this session to promote");
        }
        const idx = args.recentIndex || 0;
        const picked = recent[idx];
        if (!picked) {
          throw new Error(`recentIndex ${idx} out of range (count=${recent.length})`);
        }
        const codeToSave = args.code || picked.code;
        return saveLibraryItem({
          id: args.id || `user-jsx-${Date.now()}`,
          kind: "jsx",
          name: args.name || picked.undoName || "Promoted JSX Snippet",
          description: args.description || `Promoted from ae_eval_jsx (${picked.ts})`,
          tags: args.tags || ["promoted", "jsx"],
          params: args.params || {},
          code: codeToSave
        });
      }

      if (args.action === "apply") {
        if (!args.id) throw new Error("ae_library(action='apply') requires 'id'");
        const item = getLibraryItem(args.id);
        const code = renderSnippetCode(item, args.params || {});
        if (item.kind === "expression") {
          if (args.layer === undefined || args.property === undefined) {
            throw new Error("Applying an expression snippet requires 'layer' and 'property'");
          }
          const applied = await bridge.callOp("expression_set", {
            comp: args.comp,
            layer: args.layer,
            property: args.property,
            expression: code,
            enabled: true
          });
          return { id: item.id, kind: "expression", code, applied };
        }
        const out = await bridge.evalJsx(code, {
          undoName: `AE MCP Studio: ${item.name}`
        });
        return { id: item.id, kind: "jsx", code, result: out };
      }

      if (args.action === "remove") {
        if (!args.id) throw new Error("ae_library(action='remove') requires 'id'");
        return removeLibraryItem(args.id);
      }

      throw new Error(`Unsupported ae_library action: ${args.action}`);
    })
  );
}
