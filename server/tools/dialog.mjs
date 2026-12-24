import { z } from "zod";
import { detectAeDialogs, dismissWhitelistedDialog } from "../../platform/index.mjs";
import { wrapHandler } from "./util.mjs";

export function registerDialogTool(server, bridge) {
  server.registerTool(
    "ae_dialog",
    {
      description:
        "Modal dialog watchdog & queue recovery for AE and third-party plugins (e.g., Trapcode Particular warnings). Actions: detect, policy_get, policy_set, dismiss, reset_queue.",
      inputSchema: {
        action: z
          .enum(["detect", "policy_get", "policy_set", "dismiss", "reset_queue"])
          .describe("Dialog watchdog action to perform."),
        policy: z
          .enum(["notify", "whitelist"])
          .optional()
          .describe("Dialog handling policy for policy_set."),
        handle: z
          .string()
          .optional()
          .describe("Window handle (from action=detect) to dismiss."),
        buttonText: z
          .string()
          .optional()
          .describe("Button label to click on the dialog (default 'OK').")
      }
    },
    wrapHandler(async (args) => {
      switch (args.action) {
        case "detect":
          return await detectAeDialogs();

        case "policy_get": {
          const h = await bridge.getHealth();
          return { dialogPolicy: h.dialogPolicy || "notify" };
        }

        case "policy_set": {
          if (!args.policy) {
            throw new Error("policy_set requires 'policy' ('notify' or 'whitelist')");
          }
          return await bridge.setPolicy(args.policy);
        }

        case "dismiss": {
          let targetHandle = args.handle;
          if (!targetHandle) {
            const probed = await detectAeDialogs();
            if (probed.processCount !== 1 || probed.dialogs?.length !== 1) {
              return { dismissed: false, reason: "Select a specific dialog in a single active AE instance" };
            }
            targetHandle = probed.dialogs[0].handle;
          }
          return await dismissWhitelistedDialog(targetHandle, args.buttonText || "OK");
        }

        case "reset_queue":
          return await bridge.resetQueue();

        default:
          throw new Error(`Unsupported ae_dialog action: ${args.action}`);
      }
    })
  );
}
