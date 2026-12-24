import { randomUUID, createHash } from "node:crypto";
import fs from "node:fs";
import { z } from "zod";
import { errResult, okResult, wrapHandler } from "./util.mjs";

// One store per MCP session, independent of the human-readable client name.
// Only the panel knows whether a given host call has crossed the dispatch boundary.
export const taskOptions = {
  background: z.boolean().optional().describe("Return a taskId immediately. Use ae_task status/result/cancel in this session."),
  requestKey: z.string().trim().min(1).max(128).optional().describe("Reuse to look up the same retained request without dispatching again. Use a fresh key for a new job.")
};

function summary(t) {
  const { taskId, tool, action, client, project, requestKey, state, progress, startedAt, finishedAt, cancelRequested } = t;
  if (!finishedAt && tool === "ae_render_queue" && action === "start" && progress?.outputPath) {
    try {
      const bytes = fs.statSync(progress.outputPath).size;
      if (bytes) progress.firstOutputAt ??= Date.now();
      progress.bytesWritten = bytes;
    } catch { /* No output observed yet. */ }
  }
  return { taskId, tool, action, client, project, requestKey, state, progress, startedAt, finishedAt, cancelRequested };
}

function failure(code, message) { return Object.assign(new Error(message), { code }); }

function cancel(t) {
  if (t.finishedAt) return;
  t.cancelRequested = true;
  t.state = "cancelling";
  const reason = failure("TASK_CANCELLED", "Cancelled. Check completed steps before starting a new request.");
  t.controller.abort(reason);
  t.verification?.abort(reason);
}

export function createTaskStore() {
  const tasks = new Map();
  // Bound result history without evicting a job which AE might still complete.
  function prune() {
    let count = 0, bytes = 0;
    for (const t of [...tasks.values()].reverse()) {
      if (!t.finishedAt) continue;
      bytes += t.size;
      if (++count > 48 || (count > 1 && bytes > 16 * 1024 * 1024)) tasks.delete(t.taskId);
    }
  }

  async function inspect({ action, taskId }) {
    if (action === "list") return { tasks: [...tasks.values()].reverse().map(summary) };
    const t = tasks.get(taskId);
    if (!t) throw failure("TASK_NOT_FOUND", "No retained task with this ID in this MCP session.");
    if (action === "cancel") cancel(t);
    if (!t.finishedAt && t.inspectHost && !t.cancelRequested) {
      const current = t.inspectHost;
      const status = await current().catch(() => null);
      if (current === t.inspectHost && !t.finishedAt && !t.cancelRequested && status) {
        t.progress.host = status.state;
        if (!t.waitExpired && ["queued", "running"].includes(status.state)) t.state = status.state;
      }
    }
    if (action === "result" && t.finishedAt) return { ...summary(t), result: t.result };
    return summary(t);
  }

  function run(call, tool, args, execute, signal) {
    const { requestKey, background, ...input } = args;
    const project = call.binding?.target;
    const fingerprint = requestKey && createHash("sha256").update(JSON.stringify([tool, input, project])).digest("hex");
    if (requestKey) {
      const prior = [...tasks.values()].find(t => t.requestKey === requestKey);
      if (prior) return prior.fingerprint === fingerprint ? okResult(summary(prior)) :
        errResult(failure("REQUEST_KEY_CONFLICT", "This key belongs to another request or project. Inspect ae_task(list)."));
    }
    const t = call.task = {
      taskId: randomUUID(), tool, action: args.action, project, client: call.client,
      requestKey, background, fingerprint, state: "running", startedAt: Date.now(),
      controller: new AbortController(), progress: { completed: [], unexecuted: [], pending: [] }
    };
    tasks.set(t.taskId, t);
    const abort = () => cancel(t);
    if (signal?.aborted) abort();
    signal?.addEventListener("abort", abort, { once: true });
    // A transport deadline ends the foreground wait, never a dispatched host
    // operation. Keep the original handler alive for its callback/verification.
    const expired = new Promise(resolve => {
      t.expire = err => {
        t.waitExpired = err;
        if (!t.cancelRequested) t.state = "awaiting_callback";
        resolve(errResult({ code: err.code, message: err.message, details: { ...err.details, taskId: t.taskId } }));
      };
    });
    const complete = async () => {
      let result;
      try {
        t.controller.signal.throwIfAborted();
        result = await execute();
      } catch (err) { result = errResult(err); }
      signal?.removeEventListener("abort", abort);
      const raw = result.content?.[0]?.text;
      try { t.result = JSON.parse(raw); } catch { t.result = result.content; }
      const payload = t.result;
      if (payload?.code === "TASK_CANCELLED" && tool === "ae_batch" && !payload.results && t.progress.unexecuted.includes("batch_run")) {
        t.progress.unexecuted = args.steps.map((_, index) => index);
      }
      const cancelled = payload?.cancelled || payload?.code === "TASK_CANCELLED" ||
        (t.cancelRequested && payload?.code === "ABORT_ERR");
      t.state = t.progress.pending.length ? "unknown" : cancelled ? "cancelled" : result.isError ? "failed" : "completed";
      if (tool === "ae_batch" && Array.isArray(payload?.results)) {
        t.progress.completed = payload.results.filter(r => r.ok).map(r => r.index);
        t.progress.unexecuted = (payload.unexecuted || []).map(r => r.index);
        t.progress.pending = payload.results.filter(r => r.status === "unknown").map(r => r.index);
        t.progress.failed = payload.results.filter(r => !r.ok && r.status !== "unknown").map(r => r.index);
        if (t.progress.pending.length) t.state = "unknown";
      }
      if (payload?.verification?.verified) {
        t.progress.bytesWritten = payload.verification.sizeBytes;
        t.progress.verified = true;
      }
      if (t.progress.phase && t.state === "completed") t.progress.phase = "completed";
      t.finishedAt = Date.now();
      t.size = Buffer.byteLength(raw || "");
      delete t.controller;
      delete t.verification;
      delete t.expire;
      // Retain the last completions, including older jobs that just returned.
      tasks.delete(t.taskId);
      tasks.set(t.taskId, t);
      prune();
      if (result.isError && payload?.ok === false) {
        return { ...result, content: [{ type: "text", text: JSON.stringify({ ...payload, taskId: t.taskId }, null, 2) }] };
      }
      return result;
    };
    const done = complete();
    return background ? okResult(summary(t)) : Promise.race([done, expired]);
  }
  return { run, inspect, close: () => { for (const t of tasks.values()) cancel(t); } };
}

export function registerTaskTool(server, bridge) {
  server.registerTool("ae_task", {
    description: "List this session's active and recent jobs, poll status, cancel a task by ID, or recover its result. No re-execution. Running AE work may finish at a safe boundary. Unknown means inspect the project/output before retrying.",
    inputSchema: {
      action: z.enum(["list", "status", "result", "cancel"]),
      taskId: z.string().optional().describe("Required except for list. Use the same MCP session.")
    }
  }, wrapHandler(args => bridge.inspectTask(args)));
}
