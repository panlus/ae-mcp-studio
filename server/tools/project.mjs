import { z } from "zod";
import { createSnapshotCopy, listSnapshots, resolveSnapshotPath } from "../services/snapshots.mjs";
import { wrapHandler } from "./util.mjs";

export function registerProjectTool(server, bridge) {
  server.registerTool(
    "ae_project",
    {
      description:
        "Manage the After Effects project safely. Actions: info, save, snapshot (Node copies saved .aep without hijacking AE's active file path), snapshots_list, revert, reload_jsx.",
      inputSchema: {
        action: z
          .enum(["info", "save", "snapshot", "snapshots_list", "revert", "reload_jsx"])
          .describe("Project operation."),
        limit: z.number().int().positive().optional().describe("Max project items for action=info (default 500)."),
        saveAsPath: z.string().optional().describe("Explicit Save As path for action=save."),
        name: z.string().optional().describe("Snapshot label for action=snapshot."),
        saveFirst: z.boolean().optional().describe("Save dirty project in place before copying snapshot (default true)."),
        snapshotDir: z.string().optional().describe("Override snapshot directory."),
        snapshot: z.string().optional().describe("Snapshot file path or name for action=revert."),
        saveCurrentFirst: z.boolean().optional().describe("Save current project in place before reverting (default false).")
      }
    },
    wrapHandler(async (args) => {
      switch (args.action) {
        case "info":
          return await bridge.callOp("project_info", { limit: args.limit });

        case "save":
          return await bridge.callOp("project_save", { saveAsPath: args.saveAsPath });

        case "snapshot": {
          const prep = await bridge.callOp("project_snapshot_prep", {
            saveFirst: args.saveFirst !== false
          });
          const snap = createSnapshotCopy(prep.file, args.name || "snapshot", args.snapshotDir || null);
          return {
            ...snap,
            activeProjectFileUnchanged: prep.file
          };
        }

        case "snapshots_list": {
          const st = await bridge.callOp("status", {});
          return listSnapshots(st.projectFile, args.snapshotDir || null);
        }

        case "revert": {
          if (!args.snapshot) {
            throw new Error("action=revert requires 'snapshot' (path or snapshot filename)");
          }
          const st = await bridge.callOp("status", {});
          const target = resolveSnapshotPath(args.snapshot, st.projectFile, args.snapshotDir || null);
          return await bridge.callOp("project_open", {
            path: target,
            saveCurrentFirst: Boolean(args.saveCurrentFirst)
          });
        }

        case "reload_jsx":
          return await bridge.reloadJsx();

        default:
          throw new Error(`Unsupported ae_project action: ${args.action}`);
      }
    })
  );
}
