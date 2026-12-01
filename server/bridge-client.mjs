import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { detectAeDialogs, dismissWhitelistedDialog } from "../platform/index.mjs";

export const DEFAULT_BRIDGE_FILE = path.join(os.tmpdir(), "ae-mcp-studio-bridge.json");

export const DEFAULT_SAFE_DIALOG_PATTERNS = [
  /sprite.*500/i,
  /exceeds?\s+500/i,
  /particular.*sprite/i
];

export class BridgeError extends Error {
  constructor(message, code = "BRIDGE_ERROR", details = {}) {
    super(message);
    this.name = "BridgeError";
    this.code = code;
    this.details = details;
  }
}

export class DialogBlockedError extends BridgeError {
  constructor(dialogs, op) {
    const first = dialogs[0] || {};
    const summary = [first.title, first.text].filter(Boolean).join(" — ") || "Unknown modal dialog";
    super(
      `After Effects is blocked by a modal dialog during '${op}': ${summary}. Please inspect/dismiss it in AE (or use ae_dialog).`,
      "BLOCKED_BY_DIALOG",
      { op, dialogs }
    );
    this.name = "DialogBlockedError";
  }
}

function isWhitelistedDialog(dialog, patterns) {
  const hay = `${dialog?.title || ""}\n${dialog?.text || ""}`;
  return patterns.some((re) => re.test(hay));
}

export function createBridgeClient(options = {}) {
  const bridgeFile = options.bridgeFile || DEFAULT_BRIDGE_FILE;
  const detectFn = options.detectDialogs || detectAeDialogs;
  const dismissFn = options.dismissDialog || dismissWhitelistedDialog;
  const fetchFn = options.fetchImpl || globalThis.fetch;
  const watchdogDelayMs = Number(options.watchdogDelayMs) > 0 ? Number(options.watchdogDelayMs) : 4000;
  const watchdogIntervalMs = Number(options.watchdogIntervalMs) > 0 ? Number(options.watchdogIntervalMs) : 4000;
  const whitelistPatterns = options.whitelistPatterns || DEFAULT_SAFE_DIALOG_PATTERNS;

  function readBridgeInfo() {
    if (!fs.existsSync(bridgeFile)) {
      throw new BridgeError(
        `AE MCP Studio bridge file not found (${bridgeFile}). Open Window > Extensions > AE MCP Studio in After Effects first.`,
        "BRIDGE_NOT_RUNNING",
        { bridgeFile }
      );
    }
    try {
      const raw = fs.readFileSync(bridgeFile, "utf8");
      const info = JSON.parse(raw);
      if (!info || !info.port || !info.token) {
        throw new Error("Incomplete bridge discovery JSON");
      }
      return info;
    } catch (err) {
      throw new BridgeError(`Invalid bridge file (${bridgeFile}): ${err.message}`, "BRIDGE_INVALID");
    }
  }

  async function requestJson(urlPath, { method = "GET", body = null, auth = true, timeoutMs = 30000, useWatchdog = false, opLabel = urlPath } = {}) {
    const info = readBridgeInfo();
    const url = `http://${info.host || "127.0.0.1"}:${info.port}${urlPath}`;
    const headers = { "Content-Type": "application/json" };
    if (auth) headers["X-AE-Studio-Token"] = info.token;

    const controller = new AbortController();
    let blockedError = null;
    let dismissedOnce = false;
    let pollTimer = null;
    let initialTimer = null;

    const reqTimeout = setTimeout(() => {
      controller.abort();
    }, timeoutMs + 2000);

    const runWatchdogCheck = async () => {
      try {
        const probe = await detectFn();
        const dialogs = probe?.dialogs || [];
        if (dialogs.length === 0) return;

        const policy = info.dialogPolicy || "notify";
        if (policy === "whitelist" && !dismissedOnce && isWhitelistedDialog(dialogs[0], whitelistPatterns)) {
          dismissedOnce = true;
          await dismissFn(dialogs[0].handle, "OK");
          return;
        }
        blockedError = new DialogBlockedError(dialogs, opLabel);
        controller.abort();
      } catch (_) {
        // Watchdog failure must never mask actual transport errors
      }
    };

    if (useWatchdog) {
      initialTimer = setTimeout(() => {
        runWatchdogCheck();
        pollTimer = setInterval(runWatchdogCheck, watchdogIntervalMs);
      }, watchdogDelayMs);
    }

    try {
      const res = await fetchFn(url, {
        method,
        headers,
        body: body !== null ? JSON.stringify(body) : undefined,
        signal: controller.signal
      });
      const text = await res.text();
      let json;
      try {
        json = JSON.parse(text);
      } catch {
        throw new BridgeError(`Non-JSON response from CEP bridge (${res.status}): ${text.slice(0, 200)}`, "BAD_RESPONSE");
      }
      if (!res.ok) {
        throw new BridgeError(json?.error?.message || `Bridge HTTP ${res.status}`, json?.error?.code || "HTTP_ERROR", json);
      }
      return json;
    } catch (err) {
      if (blockedError) {
        throw blockedError;
      }
      if (err?.name === "AbortError") {
        throw new BridgeError(
          `Request '${opLabel}' timed out after ${timeoutMs}ms. Check AE for modal dialogs or run ae_dialog.`,
          "TIMEOUT",
          { op: opLabel, timeoutMs }
        );
      }
      if (err instanceof BridgeError) throw err;
      throw new BridgeError(
        `Cannot reach AE MCP Studio CEP bridge at ${url}: ${err?.message || String(err)}`,
        "BRIDGE_UNREACHABLE",
        { url }
      );
    } finally {
      clearTimeout(reqTimeout);
      if (initialTimer) clearTimeout(initialTimer);
      if (pollTimer) clearInterval(pollTimer);
    }
  }

  return {
    bridgeFile,
    readBridgeInfo,
    async getHealth() {
      return requestJson("/health", { method: "GET", auth: false, timeoutMs: 5000 });
    },
    async callOp(op, args = {}, opts = {}) {
      const res = await requestJson("/op", {
        method: "POST",
        body: {
          op,
          args,
          undoName: opts.undoName,
          suppressDialogs: opts.suppressDialogs,
          timeoutMs: opts.timeoutMs || 30000
        },
        timeoutMs: opts.timeoutMs || 30000,
        useWatchdog: opts.useWatchdog !== false,
        opLabel: op
      });
      if (res && res.ok === false) {
        const e = res.error || {};
        const lineStr = e.line ? ` (line ${e.line})` : "";
        const srcStr = e.sourceLine ? `\nSource: ${e.sourceLine}` : "";
        throw new BridgeError(`${e.message || "ExtendScript error"}${lineStr}${srcStr}`, "EXTENDSCRIPT_ERROR", e);
      }
      return res?.data;
    },
    async evalJsx(code, opts = {}) {
      const res = await requestJson("/eval", {
        method: "POST",
        body: {
          code,
          undoName: opts.undoName || "AE MCP Studio: eval_jsx",
          suppressDialogs: opts.suppressDialogs,
          timeoutMs: opts.timeoutMs || 30000
        },
        timeoutMs: opts.timeoutMs || 30000,
        useWatchdog: opts.useWatchdog !== false,
        opLabel: "eval_jsx"
      });
      if (res && res.ok === false) {
        const e = res.error || {};
        const lineStr = e.line ? ` (line ${e.line})` : "";
        const srcStr = e.sourceLine ? `\nSource: ${e.sourceLine}` : "";
        throw new BridgeError(`${e.message || "ExtendScript error"}${lineStr}${srcStr}`, "EXTENDSCRIPT_ERROR", e);
      }
      return res?.data;
    },
    async reloadJsx() {
      return requestJson("/reload", { method: "POST", body: {}, timeoutMs: 15000 });
    },
    async resetQueue() {
      return requestJson("/reset-queue", { method: "POST", body: {}, timeoutMs: 5000 });
    },
    async setPolicy(dialogPolicy) {
      return requestJson("/policy", { method: "POST", body: { dialogPolicy }, timeoutMs: 5000 });
    }
  };
}

export const defaultBridge = createBridgeClient();
