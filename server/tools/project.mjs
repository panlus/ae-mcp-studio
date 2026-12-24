import { z } from "zod";
import fs from "node:fs";
import path from "node:path";
import { createRestoreCopy, createSnapshotCopy, isSnapshotFile, listSnapshots, resolveSnapshotPath, sameProjectFile } from "../services/snapshots.mjs";
import { wrapHandler } from "./util.mjs";

function checkSaveTarget(current, target, snapshotDir) {
  if (target && isSnapshotFile(target, snapshotDir)) {
    throw new Error("Snapshots are read-only. Choose a working path outside the snapshots folder.");
  }
  if (isSnapshotFile(current, snapshotDir) && (!target || fs.lstatSync(target, { throwIfNoEntry: false }))) {
    throw new Error("A snapshot is open. Use save with saveAsPath pointing to a new working file first.");
  }
}

export function registerProjectTool(server, bridge) {
  server.registerTool(
    "ae_project",
    {
      description:
        "Manage the After Effects project safely. Actions: info, save, snapshot (Node copies saved .aep without hijacking AE's active file path), snapshots_list, revert (open an independent working copy), reload_jsx.",
      inputSchema: {
        action: z
          .enum(["info", "save", "snapshot", "snapshots_list", "revert", "reload_jsx"])
          .describe("Project operation."),
        limit: z.number().int().positive().optional().describe("Max project items for action=info (default 500)."),
        saveAsPath: z.string().optional().describe("For save, the Save As path. An open snapshot requires a new working file outside snapshot storage. For revert with saveCurrentFirst=true on an untitled dirty project, supply an unused absolute .aep path for the current project."),
        name: z.string().optional().describe("Snapshot label for action=snapshot."),
        saveFirst: z.boolean().optional().describe("Save dirty project in place before copying snapshot (default true)."),
        snapshotDir: z.string().optional().describe("Override snapshot directory."),
        snapshot: z.string().optional().describe("For revert use an exact snapshotId, filename or absolute path from snapshots_list. Repeat snapshotDir for custom directories."),
        saveCurrentFirst: z.boolean().optional().describe("Revert only after saving pending changes. Use saveAsPath for an untitled project. Without this flag, unsaved changes block revert.")
      }
    },
    wrapHandler(async (args) => {
      switch (args.action) {
        case "info":
          return await bridge.callOp("project_info", { limit: args.limit });

        case "save": {
          const st = await bridge.callOp("status", {});
          checkSaveTarget(st.projectFile, args.saveAsPath, args.snapshotDir);
          return await bridge.callOp("project_save", {
            saveAsPath: args.saveAsPath, expectedProjectFile: st.projectFile || null
          });
        }

        case "snapshot": {
          const st = await bridge.callOp("status", {});
          if (args.saveFirst !== false) checkSaveTarget(st.projectFile, null, args.snapshotDir);
          const prep = await bridge.callOp("project_snapshot_prep", {
            saveFirst: args.saveFirst !== false, expectedProjectFile: st.projectFile || null
          });
          if (prep.dirty && args.saveFirst !== false) {
            throw new Error("AE still reports unsaved changes. Save the project before creating a snapshot.");
          }
          const snap = createSnapshotCopy(prep.file, args.name || "snapshot", args.snapshotDir || null);
          return {
            ...snap,
            activeProjectFileUnchanged: prep.file,
            dirty: !!prep.dirty,
            savedRevision: "last-on-disk",
            warning: prep.dirty ? "This snapshot contains the last saved file only. Unsaved changes remain in AE." : undefined
          };
        }

        case "snapshots_list": {
          const st = await bridge.callOp("status", {});
          return listSnapshots(st.projectFile, args.snapshotDir || null);
        }

        case "revert": {
          if (!args.snapshot) {
            throw new Error("action=revert requires 'snapshot' (exact snapshotId, name or path)");
          }
          const st = await bridge.callOp("status", {});
          if (st.dirty && !args.saveCurrentFirst) {
            throw new Error("Save changes first or use saveCurrentFirst=true. For an untitled project provide a new saveAsPath.");
          }
          if (args.saveAsPath !== undefined && (!st.dirty || st.projectFile)) {
            throw new Error("On revert, saveAsPath is only for an untitled project with unsaved changes.");
          }
          if (st.dirty && !st.projectFile) {
            if (!args.saveAsPath || !path.isAbsolute(args.saveAsPath) || !/\.aep$/i.test(args.saveAsPath)
              || fs.lstatSync(args.saveAsPath, { throwIfNoEntry: false })) {
              throw new Error("Untitled project has unsaved changes. Provide an unused absolute .aep saveAsPath. Existing files will not be overwritten.");
            }
            if (!st.canSaveUntitledOnRevert) {
              throw new Error("Reload JSX in the AE MCP Studio panel before restoring an untitled project.");
            }
          }
          if (st.dirty) checkSaveTarget(st.projectFile, args.saveAsPath, args.snapshotDir);
          const snapshotPath = resolveSnapshotPath(args.snapshot, st.projectFile, args.snapshotDir || null);
          if (st.dirty && st.projectFile && sameProjectFile(st.projectFile, snapshotPath)) {
            throw new Error("Save the open snapshot under a different name before reverting.");
          }
          const workingCopyPath = createRestoreCopy(snapshotPath, st.projectFile);
          const copy = fs.lstatSync(workingCopyPath);
          try {
            const opened = await bridge.callOp("project_open", {
              path: workingCopyPath,
              verifyPathInNode: true,
              expectedProjectFile: st.projectFile || null,
              saveAsPath: args.saveAsPath,
              saveCurrentFirst: Boolean(args.saveCurrentFirst)
            });
            if (!opened?.file || !sameProjectFile(opened.file, workingCopyPath)) {
              throw new Error("AE did not open the requested working copy. Check the active file before retrying.");
            }
            return { ...opened, snapshotPath, workingCopyPath };
          } catch (error) {
            // Only the JSX pre-open guard can confirm that AE never attempted to open this copy.
            // Keep the file on timeout, failure inside app.open, or an uncertain path result.
            error.details = { ...error.details, snapshotPath, workingCopyPath };
            if (["EXTENDSCRIPT_ERROR", "PROJECT_CHANGED", "PROJECT_UNCONFIRMED"].includes(error.code) && error.details.details?.openAttempted === false) {
              try {
                const now = fs.lstatSync(workingCopyPath);
                if (now.isFile() && copy.dev === now.dev && copy.ino === now.ino &&
                    copy.size === now.size && copy.mtimeMs === now.mtimeMs) {
                  fs.unlinkSync(workingCopyPath);
                  error.details.workingCopyRemoved = true;
                }
              } catch (cleanup) {
                error.details.cleanupError = cleanup.message;
              }
            }
            throw error;
          }
        }

        case "reload_jsx":
          return await bridge.reloadJsx();

        default:
          throw new Error(`Unsupported ae_project action: ${args.action}`);
      }
    })
  );
}
