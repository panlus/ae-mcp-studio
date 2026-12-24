import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { createTaskStore } from "./tools/task.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { AsyncLocalStorage } from "node:async_hooks";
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
  // One binding per MCP session. Freeze it at tool entry, before any awaits:
  // a simultaneous status read must not retarget the rest of a running tool.
  const calls = new AsyncLocalStorage();
  let binding = null;
  let revision = 0;

  const tasks = createTaskStore();

  function runTool(name, args, run, peer, signal) {
    const previous = binding;
    const confirm = name === "ae_status" || (name === "ae_project" && args.action === "info");
    if (confirm) {
      binding = null;
      revision++;
    }
    const client = [peer?.name, peer?.version].filter(Boolean).join(" ").slice(0, 128);
    const call = { binding: previous, revision, confirm, client };
    return calls.run(call, () => confirm || name === "ae_dialog" ? run() : tasks.run(call, name, args, run, signal));
  }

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
      throw new BridgeError(`Invalid bridge file (${bridgeFile}). Reopen the AE MCP Studio panel.`, "BRIDGE_INVALID");
    }
  }

  async function requestJson(urlPath, { method = "GET", body = null, auth = true, timeoutMs = 30000, useWatchdog = false, opLabel = urlPath, info = readBridgeInfo() } = {}) {
    const url = `http://${info.host || "127.0.0.1"}:${info.port}${urlPath}`;
    const headers = { "Content-Type": "application/json" };
    if (auth) headers["X-AE-Studio-Token"] = info.token;

    const controller = new AbortController();
    let blockedError = null;
    let dismissedOnce = false;
    let settled = false;
    let probing = false;
    let pollTimer = null;
    let initialTimer = null;

    const reqTimeout = setTimeout(() => {
      controller.abort();
    }, timeoutMs + 2000);

    const runWatchdogCheck = async () => {
      try {
        if (settled || controller.signal.aborted || probing) return;
        probing = true;
        const probe = await detectFn();
        probing = false;
        if (settled || controller.signal.aborted || calls.getStore()?.task?.cancelRequested) return;
        const dialogs = probe?.dialogs || [];
        if (dialogs.length === 0) return;

        const policy = info.dialogPolicy || "notify";
        if (policy === "whitelist" && probe.processCount === 1 && dialogs.length === 1 && !dismissedOnce && isWhitelistedDialog(dialogs[0], whitelistPatterns)) {
          dismissedOnce = true;
          if ((await dismissFn(dialogs[0].handle, "OK"))?.dismissed) return;
        }
        blockedError = new DialogBlockedError(dialogs, opLabel);
        controller.abort();
      } catch (_) {
        probing = false;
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
      settled = true;
      clearTimeout(reqTimeout);
      if (initialTimer) clearTimeout(initialTimer);
      if (pollTimer) clearInterval(pollTimer);
    }
  }

  async function dispatch(info, route, op, body, opts, task) {
    const timeoutMs = opts.timeoutMs || 30000;
    const send = ticket => requestJson(route, {
      method: "POST", info, opLabel: op, useWatchdog: opts.useWatchdog !== false, timeoutMs,
      body: { ...body, ticket, undoName: opts.undoName, suppressDialogs: opts.suppressDialogs, timeoutMs }
    });
    if (!task) return send();
    const restore = op === "render_bypass_restore";
    const { signal } = task.controller;
    const { progress } = task;
    if (!restore && (signal.aborted || task.waitExpired)) {
      progress.unexecuted.push(op);
      throw signal.reason || new BridgeError("Stopped after a late callback. Inspect results before continuing.", "TIMEOUT");
    }
    if (info.taskProtocol !== 1 && (task.requestKey || task.background || op === "rq_start" || op === "aerender_preflight")) {
      throw new BridgeError("Reopen the updated AE MCP Studio panel before starting a tracked job.", "TASK_PROTOCOL_UNAVAILABLE");
    }
    const ticket = info.taskProtocol === 1 ? randomUUID() : undefined;
    const query = flags => requestJson("/task", {
      method: "POST", body: { ticket, ...flags }, timeoutMs: 3000, info
    });
    const receiptFor = async () => {
      for (let attempt = 0; attempt < 3; attempt++) {
        if (attempt) await delay(100 * attempt);
        try {
          // A reconnect or an explicit missing receipt is final.
          if (readBridgeInfo().token !== info.token) return null;
          return await query({ result: true });
        } catch (err) {
          if (!["BRIDGE_UNREACHABLE", "TIMEOUT"].includes(err.code)) return null;
        }
      }
      return null;
    };
    const stop = async () => {
      // A cancel can overtake the initial POST. Never re-submit the operation.
      for (let i = 0; i < 4 && task.inspectHost === query; i++) {
        const state = await query({ cancel: true }).catch(() => null);
        if (state && state.state !== "missing") return;
        await delay(50);
      }
    };
    if (ticket && !restore) {
      task.inspectHost = query;
      signal.addEventListener("abort", stop, { once: true });
    }
    progress.op = op;
    progress.pending.push(op);
    let response;
    try {
      try {
        response = await send(ticket);
      } catch (err) {
        if (!ticket) throw err;
        // The original connection may have gone away during AE execution.
        // Poll only its receipt, never the operation. A new panel cannot
        // receive the old request or supply its result.
        let receipt = await receiptFor();
        if (!receipt || receipt.state === "missing") throw err;
        if (receipt.state !== "cancelled") task.expire(err);
        if (receipt.state === "running" || receipt.state === "queued") {
          if (receipt.state === "queued") await stop();
          const limit = Date.now() + 2 * 60 * 60 * 1000;
          do {
            await delay(options.receiptIntervalMs || 750);
            receipt = await receiptFor();
          } while (Date.now() < limit && (receipt?.state === "running" || receipt?.state === "queued"));
        }
        if (receipt?.state === "cancelled") {
          progress.pending.pop();
          progress.unexecuted.push(op);
          throw new BridgeError("Request withdrawn before dispatch.", "TASK_CANCELLED");
        }
        if (receipt?.state !== "finished" || !receipt.result) throw err;
        response = receipt.result;
      }
      progress.pending.pop();
      if (response?.error?.code === "TASK_CANCELLED") progress.unexecuted.push(op);
      else if (response?.ok === false) (progress.failed ??= []).push(op);
      else progress.completed.push(op);
      return response;
    } finally {
      delete task.inspectHost;
      if (task.state === "queued") task.state = "running";
      delete progress.host;
      signal.removeEventListener("abort", stop);
      if (task.waitExpired && !signal.aborted) task.controller.abort(task.waitExpired);
    }
  }

  async function hostRequest(route, op, body, opts) {
    const call = calls.getStore();
    // Direct bridge users can confirm with a standalone status/project_info.
    // Internal reads by save, snapshot, revert and preview never change targets.
    const confirm = call ? call.confirm : op === "status" || op === "project_info";
    const current = call ? call.binding : binding;
    const started = call ? call.revision : revision;
    function invalidate() {
      if (revision === started) { binding = null; revision++; }
    }
    let res, info;
    try {
      info = readBridgeInfo();
      if (info.projectGuard !== 1) {
        throw new BridgeError("Reopen the updated AE MCP Studio panel, reload JSX and restart the MCP client. Run ae_status before editing.", "PROJECT_GUARD_UNAVAILABLE");
      }
      if (!confirm && current && current.token !== info.token) {
        throw new BridgeError("Panel reconnected. Read ae_status and verify the project before starting a new operation. Do not replay the old request.", "PROJECT_UNCONFIRMED");
      }
      res = await dispatch(info, route, op, {
        ...body, client: call?.client, expectedProject: confirm ? null : current?.target || null
      }, opts, call?.task);
    } catch (err) {
      if (err.code !== "TASK_CANCELLED") invalidate();
      throw err;
    }
    if (res?.ok === false) {
      const e = res.error || {};
      const lineStr = e.line ? ` (line ${e.line})` : "";
      const srcStr = e.sourceLine ? `\nSource: ${e.sourceLine}` : "";
      const guard = e.code === "PROJECT_CHANGED" || e.code === "PROJECT_UNCONFIRMED";
      if (guard || confirm) invalidate();
      throw new BridgeError(`${e.message || "ExtendScript error"}${lineStr}${srcStr}`, guard || e.code === "TASK_CANCELLED" ? e.code : "EXTENDSCRIPT_ERROR", e);
    }
    if (confirm) {
      if (started !== revision) {
        throw new BridgeError("Project read superseded. Check the latest ae_status before editing.", "PROJECT_UNCONFIRMED");
      }
      const target = res?.projectTarget;
      const file = op === "status" ? res?.data?.projectFile : res?.data?.file;
      if (!target?.id || (typeof file !== "string" && file !== null) || target.file !== file) {
        invalidate();
        throw new BridgeError("Cannot confirm this project. Reload JSX and run ae_status again.", "PROJECT_UNCONFIRMED");
      }
      if (current && (current.token !== info.token || current.target.id !== target.id || current.target.file !== file)) {
        res.data.projectChange = { previousFile: current.target.file,
          message: "The project or panel session changed. Verify the new target and do not replay old edits." };
      }
      binding = { target, token: info.token };
    }
    if (op === "batch_run" && res?.data?.results?.some(row =>
      row?.code === "PROJECT_CHANGED" || row?.code === "PROJECT_UNCONFIRMED")) invalidate();
    if (op === "project_open" || (op === "project_save" && body.args.saveAsPath)) invalidate();
    return res?.data;
  }

  return {
    bridgeFile,
    createSession: () => createBridgeClient(options),
    runTool,
    inspectTask: tasks.inspect,
    closeTasks: tasks.close,
    taskSignal: () => calls.getStore()?.task?.controller?.signal,
    beginVerification() {
      const task = calls.getStore()?.task;
      if (!task) return;
      // A late DONE still needs verification even if the host wait already expired.
      task.verification = new AbortController();
      return task.verification.signal;
    },
    reportProgress(update) {
      const task = calls.getStore()?.task;
      if (task && !task.finishedAt) Object.assign(task.progress, update);
    },
    readBridgeInfo,
    async getHealth() {
      return requestJson("/health", { method: "GET", auth: false, timeoutMs: 5000 });
    },
    async callOp(op, args = {}, opts = {}) {
      return hostRequest("/op", op, { op, args }, opts);
    },
    async evalJsx(code, opts = {}) {
      return hostRequest("/eval", "eval_jsx", { code }, { undoName: "AE MCP Studio: eval_jsx", ...opts });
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
