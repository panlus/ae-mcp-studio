import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import platform, { findAerender } from "../../platform/index.mjs";
import { publishNewVideo, requireNewVideo, verifyRenderOutput } from "./render-output.mjs";

const execute = promisify(execFile);
const failure = (code, message, details) => Object.assign(new Error(message), { code, details });

async function matchingRenderer({ startup, aeVersion }, signal) {
  // Prefer the running app's own installation over the newest AE on the machine.
  const windows = process.platform === "win32";
  const root = startup?.split(/[/\\][^/\\]+\.app(?:[/\\]|$)/i)[0];
  const local = root && path.join(root, windows ? "aerender.exe" : "aerender");
  const executable = local && fs.existsSync(local) ? local : await findAerender();
  if (!executable) throw failure("AERENDER_MISSING", "Cannot find aerender for AE " + aeVersion);
  signal?.throwIfAborted();
  const options = { signal, windowsHide: true, timeout: 8000 };
  let version;
  if (windows) {
    const info = await execute(platform.windowsPowerShellPath(), ["-NoProfile", "-NonInteractive", "-Command",
      "(Get-Item -LiteralPath $env:AE_STUDIO_RENDERER).VersionInfo.FileVersion"], {
      ...options, env: { ...process.env, AE_STUDIO_RENDERER: executable }
    });
    version = info.stdout.trim();
  } else {
    const folder = path.dirname(executable);
    const app = fs.readdirSync(folder).find(name => /^Adobe After Effects.*\.app$/i.test(name));
    if (!app) throw failure("AERENDER_VERSION_UNKNOWN", "Cannot identify the matching After Effects application.");
    const info = await execute("/usr/libexec/PlistBuddy", ["-c", "Print :CFBundleShortVersionString",
      path.join(folder, app, "Contents", "Info.plist")], options);
    version = info.stdout.trim();
  }
  const majorMinor = value => /^\d+\.\d+/.exec(value)?.[0];
  if (!majorMinor(version) || majorMinor(version) !== majorMinor(aeVersion)) {
    throw failure("AERENDER_VERSION_MISMATCH", "aerender and the active AE release do not match.", { executable, version, aeVersion });
  }
  return { aerenderPath: executable, aerenderVersion: version };
}

export async function prepareAerender(bridge, comp, previous, resolve = matchingRenderer) {
  const signal = bridge.taskSignal?.();
  signal?.throwIfAborted();
  const meta = await bridge.callOp("aerender_preflight", { comp });
  if (!meta?.projectPath || !meta.name || !meta.id || !meta.aeVersion ||
      !(meta.width > 0 && meta.height > 0 && meta.frameRate > 0 && meta.duration > 0)) {
    throw failure("AERENDER_NEEDS_SAVE", "Could not confirm the saved composition.");
  }
  if (previous && ["id", "name", "duration", "frameRate", "displayStartFrame", "displayStartTime"]
    .some(key => previous[key] !== meta[key])) {
    throw failure("AERENDER_COMP_CHANGED", "Composition identity or timing changed. Read the composition again.");
  }
  const original = fs.statSync(meta.projectPath);
  if (!original.isFile() || !original.size || (meta.fileLength > 0 && original.size !== meta.fileLength)) {
    throw failure("AERENDER_NEEDS_SAVE", "The saved project is missing or changed.");
  }
  function checkSource() {
    signal?.throwIfAborted();
    const file = fs.statSync(meta.projectPath, { throwIfNoEntry: false });
    if (!file || file.ino !== original.ino || file.mtimeMs !== original.mtimeMs || file.size !== original.size) {
      throw failure("AERENDER_SOURCE_CHANGED", "The saved project changed during rendering. Check it before retrying.");
    }
  }
  signal?.throwIfAborted();
  const renderer = await resolve(meta, signal);
  checkSource();
  return { ...meta, ...renderer, compName: meta.name, checkSource, signal };
}

function stopRenderer(child) {
  if (process.platform === "win32") {
    execFile(path.join(process.env.SystemRoot || "C:\\Windows", "System32", "taskkill.exe"),
      ["/PID", String(child.pid), "/T", "/F"],
      { windowsHide: true, timeout: 5000 }, err => { if (err && child.exitCode === null) child.kill(); });
  } else {
    try { process.kill(-child.pid, "SIGKILL"); } catch { child.kill(); }
  }
}

// Only launch a new renderer. -reuse could put unrelated desktop work at risk.
// Keep draining both pipes even on long renders. Retain just a short diagnostic tail.
export async function runAerender(executable, argv, {
  signal, timeoutMs, checkSource, progress, launch = spawn, terminate = stopRenderer
}) {
  checkSource?.();
  signal?.throwIfAborted();
  const windows = process.platform === "win32";
  const child = launch(executable, argv, { windowsHide: true, detached: !windows, stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "", stderr = "", stopped, lastSize = 0;
  child.stdout.on("data", data => { stdout = (stdout + data).slice(-1200); });
  child.stderr.on("data", data => { stderr = (stderr + data).slice(-1200); });
  function measure() {
    if (!progress) return;
    let size;
    try { size = fs.statSync(argv.at(-1)).size; } catch { return; }
    if (size > lastSize) {
      lastSize = size;
      progress({ phase: "rendering", bytesWritten: size });
    }
  }
  function stop(code) {
    if (stopped || !child.pid || child.exitCode !== null || child.signalCode !== null) return;
    stopped = code;
    terminate(child);
  }
  const onAbort = () => stop("TASK_CANCELLED");
  const deadline = setTimeout(() => stop("AERENDER_TIMEOUT"), timeoutMs);
  const poll = progress && setInterval(measure, 400);
  signal?.addEventListener("abort", onAbort, { once: true });
  try {
    const closed = new Promise((resolve, reject) => {
      child.once("error", reject);
      child.once("close", resolve);
    });
    progress?.({ phase: "started", pid: child.pid });
    if (signal?.aborted) onAbort();
    const exitCode = await closed;
    measure();
    if (stopped || exitCode !== 0) {
      throw failure(stopped || "AERENDER_FAILED", "Background render did not complete.", {
        exitCode, timeoutMs, bytesWritten: lastSize, stdout, stderr
      });
    }
    signal?.throwIfAborted();
    checkSource?.();
    return { exitCode, stdout, stderr };
  } finally {
    clearTimeout(deadline);
    if (poll) clearInterval(poll);
    signal?.removeEventListener("abort", onAbort);
  }
}

// AE reports 29.9700317382812 with a frame duration of 1/29.97. Snap a
// boundary expressed with either clock, without shifting ordinary subframes.
export function frameBoundary(meta, seconds) {
  const frame = seconds / (meta.frameDuration || 1 / (meta.frameRate || 30));
  if (Math.abs(frame - Math.round(frame)) <= 1e-4) return Math.round(frame);
  const aliases = [meta.frameRate, Math.round(meta.frameRate * 1001 / 1000) * 1000 / 1001];
  for (const fps of aliases) {
    if (Math.abs(fps - meta.frameRate) > 0.0001) continue;
    const candidate = Math.round(seconds * fps);
    if (Math.abs(candidate - frame) < 0.5 && Math.abs(candidate - seconds * fps) <= 1e-4) return candidate;
  }
  return frame;
}

export function backgroundRange(meta, { timeSpanStart = 0, timeSpanDuration = meta.duration - timeSpanStart }) {
  const fd = meta.frameDuration || 1 / meta.frameRate;
  const start = Math.floor(frameBoundary(meta, timeSpanStart));
  const boundary = frameBoundary(meta, timeSpanStart + timeSpanDuration);
  const end = Math.ceil(boundary);
  if (!(timeSpanStart >= 0 && timeSpanDuration > 0 && start < end &&
      boundary <= frameBoundary(meta, meta.duration))) {
    throw failure("INVALID_RENDER_RANGE", "Specify a nonempty forward interval within the composition.");
  }
  const offset = meta.displayStartFrame ?? Math.round((meta.displayStartTime || 0) / fd);
  return { startFrame: offset + start, endFrame: offset + end - 1, timeSpanStart: start * fd, duration: (end - start) * fd };
}

export async function renderBackground(args, bridge, {
  prepare = prepareAerender, run = runAerender, verify = verifyRenderOutput
} = {}) {
  const { outputPath, comp, rsTemplate, omTemplate, timeoutMs = 600000 } = args;
  if (!comp || !outputPath || !path.isAbsolute(outputPath) ||
      !/\.(mp4|mov|m4v|avi|mxf|webm)$/i.test(outputPath) || /\[#+\]/.test(outputPath)) {
    throw failure("INVALID_RENDER_TARGET", "Specify a composition and an absolute single-video outputPath.");
  }
  requireNewVideo(outputPath);
  const ctx = await prepare(bridge, comp);
  const { signal, checkSource, aerenderPath, aerenderVersion, projectPath, id, name, width, height, frameRate, solo } = ctx;
  const range = backgroundRange(ctx, args);
  const expected = { width, height, frameRate, duration: range.duration };
  signal?.throwIfAborted();
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  const dir = fs.mkdtempSync(path.join(path.dirname(outputPath), ".ae-render-"));
  const staged = path.join(dir, "video" + path.extname(outputPath));
  const progress = update => bridge.reportProgress?.({ outputPath, ...update });
  let recoveryPath;
  try {
    const argv = ["-project", projectPath, "-comp", name, "-s", String(range.startFrame), "-e", String(range.endFrame)];
    if (rsTemplate) argv.push("-RStemplate", rsTemplate);
    if (omTemplate) argv.push("-OMtemplate", omTemplate);
    argv.push("-output", staged);
    const result = await run(aerenderPath, argv, { timeoutMs, signal, checkSource, progress });
    // Keep a completed render available for inspection if verification or
    // publication fails, without claiming the requested destination is ready.
    if (!fs.statSync(staged, { throwIfNoEntry: false })?.size) {
      throw failure("RENDER_OUTPUT_MISSING", "No matching video. Check the output module template and file extension.", result);
    }
    recoveryPath = staged;
    signal?.throwIfAborted();
    progress({ phase: "verifying", bytesWritten: fs.statSync(staged).size });
    const verification = await verify(staged, expected, { signal });
    signal?.throwIfAborted();
    checkSource?.();
    await publishNewVideo(staged, outputPath);
    recoveryPath = undefined;
    return { engine: "aerender", outputPath, projectPath, compId: id, compName: name, width, height,
      frameRate, solo, ...range, aerenderPath, aerenderVersion, exitCode: result.exitCode, verification };
  } catch (err) {
    err.details = { ...err.details, outputPath, recoveryPath };
    throw err;
  } finally {
    if (!recoveryPath) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 2 });
  }
}
