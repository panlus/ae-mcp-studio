import fs from "node:fs";
import { z } from "zod";
import { detectAeDialogs, findAerender, findFfmpeg } from "../../platform/index.mjs";
import { wrapHandler } from "./util.mjs";

let SERVER_VERSION = "0.3.2";
try {
  const pkg = JSON.parse(fs.readFileSync(new URL("../../package.json", import.meta.url), "utf8"));
  if (pkg && pkg.version) SERVER_VERSION = String(pkg.version);
} catch {
  // Fallback to default version string
}

export function buildDiagnostics({ connected, bridgeError, health, hostStatus, dialogs, envTools }) {
  const issues = [];
  const hasDialogs = Boolean(dialogs && Array.isArray(dialogs.dialogs) && dialogs.dialogs.length > 0);
  const scriptingPerm = hostStatus && hostStatus.scriptingFileNetworkEnabled !== undefined
    ? hostStatus.scriptingFileNetworkEnabled
    : (health && health.jsxStatus && health.jsxStatus.scriptingFileNetworkEnabled !== undefined
      ? health.jsxStatus.scriptingFileNetworkEnabled
      : null);

  const panelVersion = health && health.version ? String(health.version) : null;
  const hostVersion = hostStatus && hostStatus.studioVersion ? String(hostStatus.studioVersion) : null;
  const versionMatch = panelVersion
    ? (panelVersion === SERVER_VERSION && (!hostVersion || hostVersion === SERVER_VERSION))
    : null;

  if (!connected) {
    issues.push({
      code: "BRIDGE_DISCONNECTED",
      severity: "error",
      message: bridgeError?.message || "Cannot connect to the AE MCP Studio CEP panel.",
      fix: "Open After Effects, then open Window -> Extensions -> AE MCP Studio (窗口 -> 扩展 -> AE MCP Studio) and wait until the panel shows READY."
    });
  }

  if (hasDialogs) {
    issues.push({
      code: "MODAL_DIALOG_BLOCKING",
      severity: "error",
      message: `After Effects is blocked by ${dialogs.dialogs.length} modal dialog(s).`,
      fix: "Inspect or dismiss the modal dialog in After Effects (or via ae_dialog) before running editing operations."
    });
  }

  if (scriptingPerm === false) {
    issues.push({
      code: "SCRIPTING_PERMISSION_DISABLED",
      severity: "error",
      message: "After Effects 'Allow Scripts to Write Files and Access Network' is OFF. Exporting frames, saving snapshots, and writing files will fail.",
      fix: "In After Effects, open Preferences -> Scripting & Expressions -> enable 'Allow Scripts to Write Files and Access Network' (首选项 -> 脚本和表达式 -> 勾选「允许脚本写入文件和访问网络」), then click Reload JSX in the panel."
    });
  }

  const loadErrors = hostStatus?.loadErrors || health?.jsxStatus?.loadErrors || [];
  if (Array.isArray(loadErrors) && loadErrors.length > 0) {
    issues.push({
      code: "JSX_LOAD_ERRORS",
      severity: "error",
      message: `${loadErrors.length} ExtendScript module(s) failed to load.`,
      fix: "Check loadErrors details and click Reload JSX in the AE MCP Studio panel."
    });
  }

  if (versionMatch === false) {
    issues.push({
      code: "VERSION_MISMATCH",
      severity: "warn",
      message: `Version mismatch: server=${SERVER_VERSION}, panel=${panelVersion || "unknown"}, jsx=${hostVersion || "unknown"}.`,
      fix: "Click Reload JSX in the AE panel and restart your MCP client so server and panel run the same version."
    });
  }

  if (envTools) {
    if (!envTools.ffmpeg) {
      issues.push({
        code: "FFMPEG_MISSING",
        severity: "warn",
        message: "ffmpeg was not found in PATH.",
        fix: "Basic AE editing and single-frame/contact-sheet previews still work. Install ffmpeg and add it to PATH if you need audio beat analysis or MP4 previews."
      });
    }
    if (!envTools.aerender) {
      issues.push({
        code: "AERENDER_MISSING",
        severity: "warn",
        message: "aerender executable was not automatically detected.",
        fix: "Standard GUI editing still works. Ensure After Effects is installed in a standard location or add aerender to PATH for background previews."
      });
    }
  }

  const hasError = issues.some((i) => i.severity === "error");
  return {
    ready: connected && !hasError,
    serverVersion: SERVER_VERSION,
    panelVersion,
    hostJsxVersion: hostVersion,
    versionMatch,
    nodeVersion: process.version,
    platform: process.platform,
    scriptingFileNetworkEnabled: scriptingPerm,
    issues
  };
}

export function registerStatusTool(server, bridge) {
  server.registerTool(
    "ae_status",
    {
      description:
        "Inspect After Effects MCP Studio connection status and environment health: CEP bridge, AE scripting write/network permission, version sync, queue state, AE version, active composition, loaded ES3 JSX modules, OS-level modal dialogs, and local aerender/ffmpeg availability.",
      inputSchema: {
        includeToolsEnv: z.boolean().optional().describe("Include aerender/ffmpeg binary paths (default true).")
      }
    },
    wrapHandler(async (args) => {
      const dialogs = await detectAeDialogs();
      let health = null;
      let hostStatus = null;
      let bridgeError = null;

      try {
        health = await bridge.getHealth();
        if (!health.busy && !(dialogs.dialogs && dialogs.dialogs.length > 0)) {
          hostStatus = await bridge.callOp("status", {}, { timeoutMs: 8000, useWatchdog: true });
        }
      } catch (err) {
        bridgeError = { code: err?.code || "BRIDGE_ERROR", message: err?.message || String(err) };
      }

      const envTools = args.includeToolsEnv === false
        ? undefined
        : {
            aerender: await findAerender(),
            ffmpeg: await findFfmpeg()
          };

      const connected = Boolean(health && !bridgeError);
      const diagnostics = buildDiagnostics({ connected, bridgeError, health, hostStatus, dialogs, envTools });

      return {
        connected,
        ready: diagnostics.ready,
        diagnostics,
        bridgeHealth: health,
        bridgeError,
        hostStatus,
        modalDialogs: dialogs,
        envTools
      };
    })
  );
}
