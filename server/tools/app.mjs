import { z } from "zod";
import { wrapHandler } from "./util.mjs";

export function registerAppTool(server, bridge) {
  server.registerTool(
    "ae_app",
    {
      description:
        "Host application utilities: cache/memory control, viewer options, menu executeCommand escape hatch, app.settings, and restart (AE 25.4+). Actions: cache, viewer, command, settings, restart.",
      inputSchema: {
        action: z.enum(["cache", "viewer", "command", "settings", "restart"]),
        mode: z.string().optional(),
        imageCachePercent: z.number().optional(),
        memoryPercent: z.number().optional(),
        maximized: z.boolean().optional(),
        activeViewIndex: z.number().int().min(0).optional(),
        zoom: z.number().positive().optional(),
        checkerboards: z.boolean().optional(),
        exposure: z.number().optional(),
        command: z.union([z.string(), z.number()]).optional(),
        section: z.string().optional(),
        key: z.string().optional(),
        value: z.string().optional(),
        saveToDisk: z.boolean().optional(),
        confirm: z.boolean().optional()
      }
    },
    wrapHandler(async (args) => {
      const opMap = {
        cache: "app_cache",
        viewer: "app_viewer",
        command: "app_command",
        settings: "app_settings",
        restart: "app_restart"
      };
      return await bridge.callOp(opMap[args.action], args);
    })
  );
}
