import path from "node:path";
import fs from "node:fs";
import { z } from "zod";
import { detectAeDialogs, findAerender, findFfmpeg } from "../../platform/index.mjs";
import { wrapHandler } from "./util.mjs";

const SERVER_VERSION = installedVersion() || "0.4.0";

function installedVersion() {
  try { return JSON.parse(fs.readFileSync(new URL("../../package.json", import.meta.url), "utf8")).version; }
  catch { return null; }
}

// Only the standard per-user registration can be checked here.
function userPanel() {
  if (process.platform !== "win32" || !process.env.APPDATA) return null;
  try {
    const manifest = fs.readFileSync(path.join(process.env.APPDATA, "Adobe/CEP/extensions/com.aemcp.studio/CSXS/manifest.xml"), "utf8");
    return manifest.includes('ExtensionBundleId="com.aemcp.studio"') ? true : null;
  } catch (err) { return err.code === "ENOENT" ? false : null; }
}

export function buildDiagnostics({ client = "unknown", diskVersion, panelInstalled, connected, bridgeError, health, hostStatus, dialogs, envTools }) {
  const issues = [];
  const hasDialogs = Boolean(dialogs && Array.isArray(dialogs.dialogs) && dialogs.dialogs.length > 0);
  const scriptingPerm = hostStatus?.scriptingFileNetworkEnabled ?? null;

  const panelVersion = health && health.version ? String(health.version) : null;
  const hostVersion = hostStatus && hostStatus.studioVersion ? String(hostStatus.studioVersion) : null;
  const versionMatch = panelVersion
    ? (panelVersion === SERVER_VERSION && (!hostVersion || hostVersion === SERVER_VERSION))
    : null;

  const projectConfirmed = Boolean(connected && !bridgeError && !health?.busy && !hasDialogs &&
    hostStatus?.aeVersion && hostStatus.projectAvailable === true &&
    (hostStatus.projectFile === null || typeof hostStatus.projectFile === "string"));
  if (connected && !projectConfirmed) {
    const blocked = hasDialogs || bridgeError?.code === "BLOCKED_BY_DIALOG";
    const outdated = bridgeError?.code === "PROJECT_GUARD_UNAVAILABLE";
    issues.push({
      code: blocked ? "HOST_BLOCKED" : health?.busy ? "PANEL_BUSY" : outdated ? bridgeError.code : "PROJECT_UNCONFIRMED",
      severity: "error",
      message: "Panel connected, project unconfirmed. 面板已连接，工程待确认。",
      fix: blocked ? "Handle the AE dialog, then retry ae_status. 处理弹窗后重读。"
        : health?.busy ? "Wait for the panel operation to finish, then retry ae_status. 等待当前操作完成后重读。"
        : outdated ? `Reopen the updated panel, reload JSX and restart ${client}. 重新打开更新后的面板，重载 JSX 并重启对应客户端。`
        : "Check AE and panel logs. Update older panels, reload JSX and retry ae_status. 查看面板日志，更新旧面板并重载 JSX 后重读。"
    });
  } else if (projectConfirmed && !hostStatus.activeComp) {
    issues.push({ code: "NO_ACTIVE_COMP", severity: "info", message: "No active composition.",
      fix: "Open a composition for comp operations. 操作合成前请打开合成。" });
  }

  if (projectConfirmed && hostStatus.projectChange) {
    issues.push({ code: "PROJECT_RESELECTED", severity: "info",
      message: hostStatus.projectChange.message,
      fix: "Verify the file and identify the comp and layers again. 核对工程，重新定位合成和图层。" });
  }

  if (!connected) {
    if (dialogs?.running === false && !dialogs.error && dialogs.supported === true) {
      issues.push({ code: "AE_NOT_RUNNING", severity: "error", message: "AE process not detected.", fix: "Start After Effects. 请启动 AE。" });
    }
    if (panelInstalled === false) {
      issues.push({ code: "USER_PANEL_MISSING", severity: "error", message: "Standard user CEP manifest missing.",
        fix: "Check alternate installations or repair the extension. 核对其他安装位置或修复用户扩展。" });
    }
    issues.push({
      code: "BRIDGE_DISCONNECTED",
      severity: "error",
      message: "CEP panel unreachable. Cause unconfirmed. 面板不可达，原因待确认。",
      fix: "Check AE and open Window -> Extensions -> AE MCP Studio (窗口 -> 扩展 -> AE MCP Studio) and retry ae_status."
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
      message: `${loadErrors.length} ExtendScript module(s) failed to load: ${loadErrors.map(e => e?.module || "unknown").join(", ")}.`,
      fix: "Check loadErrors details and click Reload JSX in the AE MCP Studio panel."
    });
  }

  if (diskVersion && diskVersion !== SERVER_VERSION) {
    issues.push({ code: "SERVER_VERSION_CHANGED", severity: "warn",
      message: `Running server ${SERVER_VERSION}, package on disk ${diskVersion}.`,
      fix: `Restart MCP client / 重启客户端 ${client} and recheck ae_status.` });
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
    ready: projectConfirmed && !hasError,
    projectConfirmed,
    userPanelManifest: panelInstalled ?? null,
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

export function registerStatusTool(server, bridge, { probeDialogs = detectAeDialogs, probePanel = userPanel } = {}) {
  server.registerTool(
    "ae_status",
    {
      description:
        "Check ready before editing. connected only confirms panel reachability. Inspect After Effects MCP Studio connection status and environment health: CEP bridge, AE scripting write/network permission, version sync, queue state, AE version, active composition, loaded ES3 JSX modules, OS-level modal dialogs, and local aerender/ffmpeg availability.",
      inputSchema: {
        includeToolsEnv: z.boolean().optional().describe("Include aerender/ffmpeg binary paths (default true).")
      }
    },
    wrapHandler(async (args) => {
      const started = Date.now();
      const peer = server.server?.getClientVersion?.();
      const client = [peer?.name, peer?.version].filter(Boolean).join(" ").slice(0, 128) || "unknown";
      const dialogs = await probeDialogs();
      let health = null;
      let hostStatus = null;
      let bridgeError = null;

      try {
        health = await bridge.getHealth();
        if (health?.ok !== true || health.plugin !== "ae-mcp-studio") {
          health = null;
          bridgeError = { code: "INVALID_HEALTH", message: "Unexpected panel health response" };
        } else if (!health.busy && !(dialogs.dialogs && dialogs.dialogs.length > 0)) {
          hostStatus = await bridge.callOp("status", {}, { timeoutMs: 8000, useWatchdog: true });
        }
      } catch (err) {
        if (err?.code === "BLOCKED_BY_DIALOG" && Array.isArray(err.details?.dialogs)) {
          dialogs.dialogs = err.details.dialogs.map(({ title, handle }) => ({ title, handle }));
        }
        bridgeError = { code: err?.code || "BRIDGE_ERROR", message: health ? "Host status read failed" : "Panel health check failed" };
      }

      const envTools = args.includeToolsEnv === false
        ? undefined
        : {
            aerender: await findAerender(),
            ffmpeg: await findFfmpeg()
          };

      const connected = Boolean(health);
      const diagnostics = buildDiagnostics({
        client, diskVersion: installedVersion(), panelInstalled: connected ? null : probePanel(),
        connected, bridgeError, health, hostStatus, dialogs, envTools
      });

      return {
        connected,
        ready: diagnostics.ready,
        record: {
          client, request: "ae_status", target: diagnostics.projectConfirmed
            ? (hostStatus.projectFile?.split(/[\\/]/).pop() || "untitled") : connected ? "host" : "panel",
          elapsedMs: Date.now() - started,
          result: diagnostics.ready ? "READY" : diagnostics.issues.find(i => i.severity === "error")?.code,
          errorCode: bridgeError?.code
        },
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
