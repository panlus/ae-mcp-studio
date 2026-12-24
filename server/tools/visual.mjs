import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { findFfmpeg, getClipboardImagePath } from "../../platform/index.mjs";
import { frameBoundary, prepareAerender } from "../services/render-background.mjs";
import { publishNewVideo, requireNewVideo, verifyRenderOutput } from "../services/render-output.mjs";
import {
  buildAlphaView,
  buildContactSheet,
  buildCrops,
  buildOnionSkin,
  buildPreviewVideo,
  buildRefComparison,
  renderFramesWithAerender,
  resolveFrameTime,
  samplePixels,
  waitForFileStable
} from "../services/visual.mjs";
import { wrapHandler } from "./util.mjs";

function defaultOutDir() {
  const dir = path.join(os.tmpdir(), "ae-mcp-studio-visuals");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function fmtSec(t) {
  return `${Number(t).toFixed(2)}s`;
}

function removeTempDir(dir, priorError) {
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (err) {
    if (!priorError) throw err;
    priorError.message += `; TEMP_CLEANUP_FAILED: ${err.message}`;
  }
}

export function registerVisualTool(server, bridge) {
  server.registerTool(
    "ae_render_visual",
    {
      description:
        "Multi-modal visual verification loop. Actions: frame (single PNG), contact_sheet (multi-timestamp grid), crop (1:1 detail crops), sample_pixels (RGBA sampling), preview_video (lightweight H.264 MP4 via frame sequence or background aerender), onion_skin (motion trail composite), alpha_view (checkerboard RGB + Alpha grayscale), compare_ref (side-by-side / 50% overlay / diff heatmap vs reference or clipboard), clipboard (extract image from OS clipboard).",
      inputSchema: {
        action: z
          .enum([
            "frame",
            "contact_sheet",
            "crop",
            "sample_pixels",
            "preview_video",
            "onion_skin",
            "alpha_view",
            "compare_ref",
            "clipboard"
          ])
          .describe("Visual verification action."),
        comp: z.union([z.string(), z.number()]).optional().describe("Comp name or '@id:N' (defaults to active comp)."),
        time: z.number().min(0).optional().describe("Comp-relative seconds for frame/crop/sample_pixels/alpha_view/compare_ref; defaults to current CTI, clamped to a visible frame."),
        times: z.array(z.number().min(0)).optional().describe("Array of timestamps in seconds for contact_sheet or onion_skin."),
        startTime: z.number().min(0).optional().describe("Range start time in seconds (for preview_video / onion_skin)."),
        endTime: z.number().min(0).optional().describe("Range end in comp-relative seconds (exclusive for preview_video)."),
        count: z.number().int().min(2).max(48).optional().describe("Sample count when 'times' is omitted."),
        outPath: z.string().optional().describe("Destination output path (auto-generated under temp dir if omitted). preview_video requires a new filename."),
        imagePath: z.string().optional().describe("Existing PNG path to reuse instead of rendering at 'time'."),
        referencePath: z.string().optional().describe("Reference image path for action='compare_ref'."),
        fromClipboard: z.boolean().optional().describe("Use OS clipboard image as referencePath in compare_ref."),
        compareMode: z.enum(["side_by_side", "overlay", "diff", "all"]).optional().describe("Comparison layout mode."),
        opacity: z.number().min(0).max(1).optional().describe("Current render opacity in compareMode='overlay' (default 0.5)."),
        tint: z.boolean().optional().describe("Tint earlier frames in onion_skin cyan->violet to show motion direction (default true)."),
        baseOpacity: z.number().min(0.05).max(1).optional().describe("Oldest frame opacity in onion_skin (default 0.22)."),
        columns: z.number().int().min(1).max(6).optional().describe("Grid columns for contact_sheet (default 2)."),
        tileWidth: z.number().int().min(160).max(2560).optional().describe("Width per tile in contact_sheet (default 720)."),
        maxWidth: z.number().int().min(160).max(2560).optional().describe("Max width for preview_video/onion_skin/alpha_view/compare_ref."),
        previewMode: z.enum(["auto", "frames", "aerender"]).optional().describe("preview_video mode (default 'auto')."),
        fps: z.number().positive().max(60).optional().describe("Target preview sampling fps (default 8); frames mode reduces output fps to preserve duration at maxFrames, and has no audio."),
        maxFrames: z.number().int().min(2).max(120).optional().describe("Max frames sampled in frames-mode preview_video (default 40)."),
        rsTemplate: z.string().optional().describe("Render Settings template name for aerender mode."),
        omTemplate: z.string().optional().describe("Output Module template name for aerender mode."),
        regions: z
          .array(
            z.object({
              x: z.number(),
              y: z.number(),
              width: z.number().positive(),
              height: z.number().positive(),
              label: z.string().optional()
            })
          )
          .optional()
          .describe("1:1 crop regions for action=crop."),
        stitch: z.boolean().optional().describe("Stitch multiple crops into one labeled sheet (default true)."),
        points: z
          .array(
            z.object({
              x: z.number(),
              y: z.number()
            })
          )
          .optional()
          .describe("Pixel coordinates for action=sample_pixels."),
        timeoutMs: z.number().int().positive().max(300000).optional().describe("Wait timeout in ms (default 60000)."),
        thirdPartyPolicy: z
          .enum(["aerender", "auto", "block", "bypass", "unsuppressed", "allow"])
          .optional()
          .describe(
            "Handling of third-party effects in the render tree (default 'aerender'). Red Giant Universe hung AE in the GUI, so comps containing active Universe effects are rendered out-of-process with aerender (project must be saved); other third-party plugins (Deep Glow 2, BCC, Sapphire...) render in the GUI with dialog suppression lifted. 'auto' = same but blocks Universe instead of using aerender; 'block' refuses any third-party effect; 'bypass' switches Universe off for a GUI layout preview; 'unsuppressed' / 'allow' render everything in the GUI (may hang)."
          )
      }
    },
    wrapHandler(async (args) => {
      const policy = args.thirdPartyPolicy || "aerender";
      const state = { bypassed: [], engine: null, thirdParty: [], cache: new Map(), tempDirs: [] };
      let actionError;
      try {
        const res = await handleVisual(args, policy, state);
        if (res && typeof res === "object") {
          if (state.bypassed.length) res.thirdPartyBypassed = Array.from(new Set(state.bypassed));
          if (state.engine) res.renderEngine = state.engine;
          if (state.thirdParty.length) res.thirdPartyEffects = Array.from(new Set(state.thirdParty));
        }
        return res;
      } catch (err) {
        actionError = err;
        throw err;
      } finally {
        for (const dir of state.tempDirs) removeTempDir(dir, actionError);
      }
    })
  );

  async function decideEngine(args, policy, state) {
    if (state.engine) return state.engine;
    state.engine = "gui";
    if (policy === "aerender") {
      const scan = await bridge.callOp("render_risk_scan", { comp: args.comp });
      const active = (scan?.effects || []).filter((e) => e.enabled && e.layerEnabled && e.hazard);
      if (active.length > 0) {
        state.engine = "aerender";
        state.thirdParty = active.map((e) => e.matchName);
      }
    }
    return state.engine;
  }

  async function compContext(args, state) {
    if (!state.compMeta) state.compMeta = await bridge.callOp("comp_time_get", { comp: args.comp });
    return state.compMeta;
  }

  async function aerenderContext(args, state) {
    const meta = await compContext(args, state);
    const ctx = await prepareAerender(bridge, `@id:${meta.id}`, meta);
    state.engine = "aerender";
    return ctx;
  }

  // Render several frames in one aerender pass when the comp needs it; GUI comps are rendered lazily.
  async function prefetchFrames(args, policy, state, times, flushTimeout) {
    if (!times || times.length === 0) return;
    const meta = await compContext(args, state);
    if ((await decideEngine({ ...args, comp: `@id:${meta.id}` }, policy, state)) !== "aerender") return;
    const ctx = await aerenderContext(args, state);
    const dir = fs.mkdtempSync(path.join(defaultOutDir(), "aer_"));
    state.tempDirs.push(dir);
    const items = times.map((t, i) => ({ time: resolveFrameTime(ctx, t).time, path: path.join(dir, `p_${String(i).padStart(3, "0")}.png`) }));
    await renderFramesWithAerender({
      ffmpegPath: await findFfmpeg(),
      ...ctx,
      items,
      timeoutMs: args.timeoutMs || 300000
    });
    for (const it of items) state.cache.set(resolveFrameTime(ctx, it.time).frameIndex, it.path);
  }

  async function renderFrame(args, policy, state, time, outPath, flushTimeout) {
    const compMeta = await compContext(args, state);
    const frame = resolveFrameTime(compMeta, time);
    const pinnedArgs = { ...args, comp: `@id:${compMeta.id}` };
    const engine = await decideEngine(pinnedArgs, policy, state);
    const guiPolicy = policy === "aerender" ? "auto" : policy;
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    const tmpDir = fs.mkdtempSync(path.join(path.dirname(outPath), ".ae-frame-"));
    const tmpPath = path.join(tmpDir, "frame.png");
    const requestId = crypto.randomUUID();
    let renderError;
    let result;
    try {
      let res;
      if (engine === "aerender") {
        if (!state.cache.has(frame.frameIndex)) await prefetchFrames(pinnedArgs, policy, state, [frame.time], flushTimeout);
        fs.copyFileSync(state.cache.get(frame.frameIndex), tmpPath);
        res = { thirdPartyEffects: state.thirdParty };
      } else {
        res = await bridge.callOp("render_frame", { comp: pinnedArgs.comp, time: frame.time, path: tmpPath, thirdPartyPolicy: guiPolicy, requestId });
        if (res?.bypassedEffects?.length) state.bypassed.push(...res.bypassedEffects);
        if (res?.savedSyncResult === false) throw new Error("saveFrameToPng returned false");
      }
      // This request's aerender cache is populated only after full PNG validation.
      // Its synchronous copy needs neither flush polling nor a second decode.
      const sizeBytes = engine === "aerender" ? fs.statSync(tmpPath).size : await waitForFileStable(tmpPath, flushTimeout);
      try {
        fs.renameSync(tmpPath, outPath);
      } catch (err) {
        if (!["EPERM", "EACCES", "EBUSY"].includes(err.code)) throw err;
        // Windows may deny rename-overwrite but allow copying. Never unlink the
        // destination; a locked target must still surface the copy error.
        fs.copyFileSync(tmpPath, outPath);
      }
      result = { ...res, engine, time: frame.time, path: outPath, sizeBytes };
      return result;
    } catch (err) {
      renderError = err;
      throw err;
    } finally {
      try {
        if (engine === "gui" && guiPolicy === "bypass") {
          try {
            const restored = await bridge.callOp("render_bypass_restore", { requestId });
            if (!restored || restored.failed?.length) throw new Error(JSON.stringify(restored));
            if (result) result.pendingBypassRestore = restored.pendingBypassRestore;
          } catch (err) {
            const failure = new Error(`${renderError ? renderError.message + "; " : ""}BYPASS_RESTORE_FAILED: ${err.message}`);
            failure.details = { requestId, renderError: renderError?.message, restoreError: err.message };
            renderError = failure;
            throw failure;
          }
        }
      } finally {
        removeTempDir(tmpDir, renderError);
      }
    }
  }

  async function handleVisual(args, policy, state) {
      const slug = crypto.randomBytes(4).toString("hex");
      const flushTimeout = args.timeoutMs || 60000;

      if (args.action === "clipboard") {
        const dest = args.outPath || path.join(defaultOutDir(), `clipboard_${slug}.png`);
        return await getClipboardImagePath(dest);
      }

      if (args.action === "frame") {
        const outPath = args.outPath || path.join(defaultOutDir(), `frame_${slug}.png`);
        return await renderFrame(args, policy, state, args.time, outPath, flushTimeout);
      }

      if (args.action === "contact_sheet") {
        let times = args.times;
        if (!times || times.length === 0) {
          const compInfo = await compContext(args, state);
          const n = args.count || 4;
          const dur = compInfo.duration || 10;
          times = [];
          for (let i = 0; i < n; i++) {
            const frac = n === 1 ? 0 : i / (n - 1);
            times.push(Number((dur * frac * 0.95).toFixed(3)));
          }
        }

        await prefetchFrames(args, policy, state, times, flushTimeout);
        const frames = [];
        const tmpDir = path.join(defaultOutDir(), `sheet_${slug}`);
        fs.mkdirSync(tmpDir, { recursive: true });

        for (let i = 0; i < times.length; i++) {
          const t = times[i];
          const framePath = path.join(tmpDir, `t_${String(i).padStart(2, "0")}.png`);
          await renderFrame(args, policy, state, t, framePath, flushTimeout);
          frames.push({ path: framePath, time: t, label: `@ ${fmtSec(t)}` });
        }

        const outPath = args.outPath || path.join(defaultOutDir(), `contact_sheet_${slug}.png`);
        const sheet = await buildContactSheet(frames, {
          columns: args.columns || 2,
          tileWidth: args.tileWidth || 720,
          outPath
        });
        return {
          ...sheet,
          frames: frames.map((f) => ({ time: f.time, path: f.path }))
        };
      }

      if (args.action === "onion_skin") {
        let times = args.times;
        if (!times || times.length === 0) {
          const compInfo = await compContext(args, state);
          const n = args.count || 5;
          const st = args.startTime !== undefined ? args.startTime : 0;
          const en = args.endTime !== undefined ? args.endTime : Math.min(compInfo.duration || 4, st + 2.0);
          times = [];
          for (let i = 0; i < n; i++) {
            const frac = n === 1 ? 0 : i / (n - 1);
            times.push(Number((st + (en - st) * frac).toFixed(3)));
          }
        }
        await prefetchFrames(args, policy, state, times, flushTimeout);
        const tmpDir = path.join(defaultOutDir(), `onion_${slug}`);
        fs.mkdirSync(tmpDir, { recursive: true });
        const items = [];
        for (let i = 0; i < times.length; i++) {
          const t = times[i];
          const framePath = path.join(tmpDir, `o_${String(i).padStart(2, "0")}.png`);
          await renderFrame(args, policy, state, t, framePath, flushTimeout);
          items.push({ path: framePath, label: fmtSec(t) });
        }
        const outPath = args.outPath || path.join(defaultOutDir(), `onion_skin_${slug}.png`);
        return await buildOnionSkin(items, {
          outPath,
          tint: args.tint !== false,
          baseOpacity: args.baseOpacity || 0.22,
          maxWidth: args.maxWidth || 1280
        });
      }

      if (args.action === "alpha_view") {
        let srcPath = args.imagePath;
        if (!srcPath) {
          srcPath = path.join(defaultOutDir(), `alphasrc_${slug}.png`);
          await renderFrame(args, policy, state, args.time, srcPath, flushTimeout);
        }
        const outPath = args.outPath || path.join(defaultOutDir(), `alpha_view_${slug}.png`);
        return await buildAlphaView(srcPath, {
          outPath,
          maxWidth: args.maxWidth || 960
        });
      }

      if (args.action === "compare_ref") {
        let refPath = args.referencePath;
        if (args.fromClipboard || !refPath) {
          const clip = await getClipboardImagePath(path.join(defaultOutDir(), `clipref_${slug}.png`));
          if (clip?.hasImage && clip.path) {
            refPath = clip.path;
          }
        }
        if (!refPath) {
          throw new Error("compare_ref requires 'referencePath' or clipboard image (fromClipboard: true)");
        }
        let curPath = args.imagePath;
        if (!curPath) {
          curPath = path.join(defaultOutDir(), `cur_${slug}.png`);
          await renderFrame(args, policy, state, args.time, curPath, flushTimeout);
        }
        const outPath = args.outPath || path.join(defaultOutDir(), `compare_${slug}.png`);
        return await buildRefComparison(curPath, refPath, {
          outPath,
          compareMode: args.compareMode || "side_by_side",
          opacity: args.opacity !== undefined ? args.opacity : 0.5,
          maxWidth: args.maxWidth || 960
        });
      }

      if (args.action === "preview_video") {
        const ffmpegPath = await findFfmpeg();
        if (!ffmpegPath) throw new Error("ffmpeg binary not found; required for preview_video");
        const destination = args.outPath || path.join(defaultOutDir(), `preview_${crypto.randomUUID()}.mp4`);
        requireNewVideo(destination);
        fs.mkdirSync(path.dirname(destination), { recursive: true });
        const staging = fs.mkdtempSync(path.join(path.dirname(destination), ".ae-preview-"));
        state.tempDirs.push(staging);
        const outPath = path.join(staging, "preview" + path.extname(destination));
        const signal = bridge.taskSignal?.();
        async function publish(video, range) {
          signal?.throwIfAborted();
          bridge.reportProgress?.({ outputPath: destination, phase: "verifying" });
          const verification = await verifyRenderOutput(outPath, range, { ffmpegPath, signal });
          signal?.throwIfAborted();
          await publishNewVideo(outPath, destination);
          return { ...video, outPath: destination, width: verification.width, height: verification.height, verification };
        }
        const reqMode = args.previewMode || "auto";
        const compMeta = await compContext(args, state);
        const stSec = Math.max(0, args.startTime ?? 0);
        const enSec = Math.min(compMeta.duration, args.endTime ?? compMeta.duration);
        if (!(enSec > stSec)) throw new Error("preview_video requires a non-empty forward range within the comp");
        const span = enSec - stSec;
        bridge.reportProgress?.({ phase: "preview", outputPath: destination, compId: compMeta.id, startTime: stSec, endTime: enSec });

        if (reqMode === "aerender") {
          const ctx = await aerenderContext(args, state);
          const fd = compMeta.frameDuration || 1 / compMeta.frameRate;
          const lastTime = (Math.ceil(frameBoundary(compMeta, enSec)) - 1) * fd;
          const startFrame = resolveFrameTime(compMeta, stSec).aerenderFrame;
          const endFrame = resolveFrameTime(compMeta, lastTime).aerenderFrame;
          const video = await buildPreviewVideo({
            ffmpegPath,
            aerenderPath: ctx.aerenderPath,
            checkSource: ctx.checkSource,
            signal,
            mode: "aerender",
            projectPath: ctx.projectPath,
            compName: ctx.compName,
            startFrame,
            endFrame,
            rsTemplate: args.rsTemplate,
            omTemplate: args.omTemplate,
            width: args.maxWidth || 960,
            outPath,
            timeoutMs: args.timeoutMs || 180000
          });
          const duration = (endFrame - startFrame + 1) * fd;
          return await publish({ ...video, startFrame, endFrame, duration, comp: ctx.name, solo: ctx.solo,
            sourceWidth: ctx.width, sourceHeight: ctx.height }, { frameRate: ctx.frameRate, duration });
        }

        const fps = args.fps || 8;
        const cap = args.maxFrames || 40;
        const fd = compMeta.frameDuration || 1 / compMeta.frameRate;
        const firstFrame = resolveFrameTime(compMeta, stSec).frameIndex;
        const sourceFrames = Math.max(1, Math.ceil(frameBoundary(compMeta, enSec)) - firstFrame);
        const frameCount = Math.max(1, Math.min(cap, Math.ceil(span * fps - 1e-4), sourceFrames));
        const outputFps = frameCount / span;

        const tmpDir = fs.mkdtempSync(path.join(defaultOutDir(), "vidframes_"));
        state.tempDirs.push(tmpDir);
        const vidTimes = [];
        for (let i = 0; i < frameCount; i++) {
          vidTimes.push((firstFrame + Math.floor(sourceFrames * i / frameCount)) * fd);
        }
        await prefetchFrames(args, policy, state, vidTimes, flushTimeout);
        for (let i = 0; i < frameCount; i++) {
          const t = vidTimes[i];
          const frameFile = path.join(tmpDir, `f_${String(i + 1).padStart(4, "0")}.png`);
          signal?.throwIfAborted();
          await renderFrame(args, policy, state, t, frameFile, flushTimeout);
          bridge.reportProgress?.({ framesReady: i + 1, totalFrames: frameCount });
        }

        const res = await buildPreviewVideo({
          ffmpegPath,
          signal,
          mode: "frames",
          framePattern: path.join(tmpDir, "f_%04d.png"),
          fps: outputFps,
          width: args.maxWidth || 960,
          outPath,
          timeoutMs: args.timeoutMs || 120000
        });
        return await publish({ ...res, frameCount, duration: span, hasAudio: false, startTime: stSec, endTime: enSec,
          comp: compMeta.name }, { frameRate: outputFps, duration: span });
      }

      if (args.action === "crop") {
        let srcPath = args.imagePath;
        if (!srcPath) {
          srcPath = path.join(defaultOutDir(), `src_${slug}.png`);
          await renderFrame(args, policy, state, args.time, srcPath, flushTimeout);
        }
        const outPath = args.outPath || path.join(defaultOutDir(), `crops_${slug}.png`);
        return await buildCrops(srcPath, args.regions, {
          outPath,
          stitch: args.stitch !== false
        });
      }

      if (args.action === "sample_pixels") {
        let srcPath = args.imagePath;
        if (!srcPath) {
          srcPath = path.join(defaultOutDir(), `sample_${slug}.png`);
          await renderFrame(args, policy, state, args.time, srcPath, flushTimeout);
        }
        return await samplePixels(srcPath, args.points);
      }

      throw new Error(`Unsupported ae_render_visual action: ${args.action}`);
  }
}
