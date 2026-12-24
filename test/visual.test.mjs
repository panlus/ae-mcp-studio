import "./support/isolation.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import sharp from "../server/services/sharp.mjs";
import vm from "node:vm";
import crypto from "node:crypto";
import { promisify } from "node:util";
import { z } from "zod";
import { wrapHandler } from "../server/tools/util.mjs";
import { frameBoundary, prepareAerender } from "../server/services/render-background.mjs";
import { publishNewVideo, requireNewVideo } from "../server/services/render-output.mjs";
import { loadHost } from "./support/production-host.mjs";
import {
  buildAlphaView,
  buildContactSheet,
  buildCrops,
  buildOnionSkin,
  buildRefComparison,
  samplePixels
} from "../server/services/visual.mjs";

test("visual service builds contact sheet, crops, pixel samples, onion skin, alpha view, and ref comparisons", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ae-studio-vis-test-"));
  try {
    const f1 = path.join(tmpDir, "f1.png");
    const f2 = path.join(tmpDir, "f2.png");
    const f3 = path.join(tmpDir, "f3.png");

    await sharp({
      create: { width: 400, height: 100, channels: 4, background: { r: 220, g: 40, b: 60, alpha: 255 } }
    }).png().toFile(f1);

    await sharp({
      create: { width: 400, height: 100, channels: 4, background: { r: 30, g: 180, b: 120, alpha: 255 } }
    }).png().toFile(f2);

    /* Transparent border + opaque center box for alpha_view test */
    const rawAlpha = Buffer.alloc(400 * 100 * 4, 0);
    for (let y = 20; y < 80; y++) {
      for (let x = 100; x < 300; x++) {
        const off = (y * 400 + x) * 4;
        rawAlpha[off] = 40;
        rawAlpha[off + 1] = 200;
        rawAlpha[off + 2] = 255;
        rawAlpha[off + 3] = 255;
      }
    }
    await sharp(rawAlpha, { raw: { width: 400, height: 100, channels: 4 } }).png().toFile(f3);

    const sheetOut = path.join(tmpDir, "sheet.png");
    const sheetInfo = await buildContactSheet(
      [
        { path: f1, label: "@ 0.00s" },
        { path: f2, label: "@ 5.00s" }
      ],
      { columns: 2, tileWidth: 200, outPath: sheetOut }
    );
    assert.equal(fs.existsSync(sheetOut), true);
    assert.equal(sheetInfo.count, 2);
    assert.ok(sheetInfo.width > 400);

    const cropOut = path.join(tmpDir, "crops.png");
    const cropInfo = await buildCrops(
      f2,
      [
        { x: 10, y: 10, width: 50, height: 40, label: "left" },
        { x: 200, y: 20, width: 60, height: 40, label: "mid" }
      ],
      { outPath: cropOut, stitch: true }
    );
    assert.equal(fs.existsSync(cropOut), true);
    assert.equal(cropInfo.crops.length, 2);

    const sampled = await samplePixels(f1, [{ x: 50, y: 50 }, { x: 9999, y: 9999 }]);
    assert.deepEqual(sampled.samples[0].rgba, [220, 40, 60, 255]);
    assert.equal(sampled.samples[0].hex, "#DC283C");
    assert.deepEqual(sampled.samples[1].clamped, { x: 399, y: 99 });

    const onionOut = path.join(tmpDir, "onion.png");
    const onionInfo = await buildOnionSkin(
      [
        { path: f1, label: "0.00s" },
        { path: f2, label: "0.50s" },
        { path: f3, label: "1.00s" }
      ],
      { outPath: onionOut, maxWidth: 400 }
    );
    assert.equal(fs.existsSync(onionOut), true);
    assert.equal(onionInfo.frameCount, 3);

    const alphaOut = path.join(tmpDir, "alpha.png");
    const alphaInfo = await buildAlphaView(f3, { outPath: alphaOut, maxWidth: 400 });
    assert.equal(fs.existsSync(alphaOut), true);
    assert.ok(alphaInfo.stats.transparentRatio > 0.5 && alphaInfo.stats.opaqueRatio > 0.25);

    for (const mode of ["side_by_side", "overlay", "diff", "all"]) {
      const cmpOut = path.join(tmpDir, `cmp_${mode}.png`);
      const cmpInfo = await buildRefComparison(f2, f1, { outPath: cmpOut, compareMode: mode, maxWidth: 400 });
      assert.equal(fs.existsSync(cmpOut), true);
      assert.ok(cmpInfo.metrics.mae > 50);
      assert.equal(cmpInfo.metrics.changedPixelRatio, 1);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// Evaluate the production modules with only process/platform boundaries replaced.
// Actual filesystem I/O remains under WP-00's owned temp root; no binaries are discovered/run.
function visualFixture({ meta = {}, writeFrame, restore, exec, removeTemp, publishFs = {}, hazard = false, dirty = false, saved = true } = {}) {
  const calls = [], commands = [];
  const validation = { decodes: 0, waits: 0 };
  const comp = { id: 11, name: "fixture", duration: 10, frameRate: 24, time: 2.5, displayStartTime: 10, ...meta };
  let now = 0;
  const fakeExec = () => { throw new Error("Callback exec not expected"); };
  fakeExec[promisify.custom] = async (command, args) => {
    commands.push({ command, args });
    if (!exec) throw new Error("Unexpected media process request");
    return await exec(command, args) || { stdout: "", stderr: "" };
  };
  const context = { fs, os, path, sharp(input, options) {
      if (options?.failOn === "warning") validation.decodes++;
      return sharp(input, options);
    }, Buffer, promisify, execFile: fakeExec, runAerender: fakeExec[promisify.custom], frameBoundary,
    Date: class extends Date { static now() { return now; } },
    setTimeout(fn, ms) { validation.waits++; now += ms; queueMicrotask(fn); } };
  function evaluate(file, names, globals) {
    const source = fs.readFileSync(new URL(file, import.meta.url), "utf8")
      .replace(/^import\s[\s\S]*?;\r?\n/gm, "").replace(/\bexport (?=(?:async )?function)/g, "");
    return vm.runInNewContext(source + `\n({${names.join(",")}})`, globals, { filename: file, timeout: 1000 });
  }
  const service = evaluate("../server/services/visual.mjs", ["resolveFrameTime", "waitForFileStable", "renderFramesWithAerender", "buildPreviewVideo"], context);
  const { registerVisualTool } = evaluate("../server/tools/visual.mjs", ["registerVisualTool"], {
    fs: { ...fs, ...(removeTemp ? { rmSync: removeTemp } : {}), ...publishFs }, os, path, crypto, z, wrapHandler, ...service,
    frameBoundary, prepareAerender: (bridge, ref, previous) => prepareAerender(bridge, ref, previous,
      async () => ({ aerenderPath: "fixture-aerender", aerenderVersion: "27.0" })),
    publishNewVideo, requireNewVideo,
    verifyRenderOutput: async () => ({ verified: true, width: 16, height: 16 }),
    findFfmpeg: async () => "fixture-ffmpeg",
    getClipboardImagePath: () => { throw new Error("Clipboard not permitted"); }
  });
  let handler;
  registerVisualTool({ registerTool(name, schema, fn) { assert.equal(name, "ae_render_visual"); handler = fn; } }, {
    async callOp(op, args) {
      calls.push({ op, args });
      if (op === "comp_time_get") return comp;
      if (op === "aerender_preflight") {
        assert.equal(args.comp, "@id:11");
        if (!saved || dirty) throw new Error(!saved ? "AERENDER_NEEDS_SAVED_PROJECT" : "AERENDER_NEEDS_SAVE");
        const projectPath = path.join(os.tmpdir(), "fixture.aep");
        fs.writeFileSync(projectPath, "mock project");
        return { ...comp, projectPath, aeVersion: "27.0", width: 16, height: 16 };
      }
      if (op === "render_risk_scan") return { effects: hazard ? [{ enabled: true, layerEnabled: true, hazard: true, matchName: "Universe_Fixture" }] : [] };
      if (op === "render_frame") return await writeFrame?.(args) || { time: args.time, savedSyncResult: true };
      if (op === "render_bypass_restore") return await restore?.(args) || { restored: 1, failed: [], pendingBypassRestore: 0 };
      throw new Error(`Unexpected host op ${op}`);
    }
  });
  return { service, comp, calls, commands, validation, async run(args) {
    const result = await handler(args);
    return { error: result.isError === true, ...JSON.parse(result.content[0].text) };
  } };
}

function renderHost() {
  const f = loadHost();
  const effects = [
    { name: "Hazard", matchName: "Universe_Fixture", enabled: true },
    { name: "Other", matchName: "Other_Fixture", enabled: true },
    { name: "Off", matchName: "Universe_Off", enabled: false }
  ];
  const layer = { id: 22, name: "fixture", enabled: true, property: () => ({ numProperties: effects.length, property: i => effects[i - 1] }) };
  const comp = { id: 11, name: "fixture", width: 16, height: 16, duration: 10, frameRate: 24, frameDuration: 1 / 24, time: 2.5,
    displayStartTime: 10, displayStartFrame: 240, numLayers: 1, layer: () => layer, saveFrameToPng() {} };
  f.studio.findComp = () => comp;
  f.studio.ensureParentFolder = p => ({ fsName: p });
  f.context.app.project.layerByID = () => layer;
  return { ...f, comp, effects };
}

test("render bypass restores on export/disable failure and retains failed original effect records", () => {
  const f = renderHost();
  const args = { path: "memory.png", thirdPartyPolicy: "bypass", requestId: "one" };
  f.comp.saveFrameToPng = () => {
    assert.deepEqual(f.effects.map(e => e.enabled), [false, true, false]);
    f.comp.time = 8;
    throw new Error("export failed");
  };
  assert.match(f.run("render_frame", args).error.message, /export failed/);
  assert.deepEqual(f.effects.map(e => e.enabled), [true, true, false]);
  assert.equal(f.comp.time, 2.5);
  assert.equal(f.studio.renderBypass.length, 0);

  let enabled = true, refuseRestore = false;
  const second = { name: "Second", matchName: "Universe_Second", get enabled() { return enabled; }, set enabled(v) {
    if (v && refuseRestore) throw new Error("restore denied");
    enabled = v;
    if (!v) throw new Error("disable failed after write");
  } };
  f.effects.push(second);
  assert.match(f.run("render_frame", args).error.message, /disable failed/);
  assert.equal(enabled, true);
  assert.equal(f.effects[0].enabled, true);
  refuseRestore = true;
  const failed = f.run("render_frame", args);
  assert.match(failed.error.message, /BYPASS_RESTORE_FAILED/);
  assert.equal(f.studio.renderBypass.length, 1);
  assert.equal(f.studio.renderBypass[0].effectRef, second);
  assert.equal(enabled, false);
  // Reordering/replacing the old index must never enable an unrelated effect.
  f.effects[3] = { name: "Replacement", matchName: "Universe_Replacement", enabled: false };
  assert.equal(f.run("render_bypass_restore", { requestId: "other" }).data.restored, 0);
  assert.equal(f.run("render_bypass_restore", { requestId: "one" }).data.failed.length, 1);
  refuseRestore = false;
  assert.equal(f.run("render_bypass_restore", { requestId: "one" }).data.restored, 1);
  assert.equal(f.effects[3].enabled, false);
  assert.equal(f.studio.renderBypass.length, 0);
});

test("host render policies remain configurable and successful bypass stays off until PNG flush restore", () => {
  const f = renderHost(), args = { path: "memory.png", requestId: "normal" };
  assert.match(f.run("render_frame", { ...args, thirdPartyPolicy: "auto" }).error.message, /GUI_HAZARD_RENDER_BLOCKED/);
  assert.match(f.run("render_frame", { ...args, thirdPartyPolicy: "block" }).error.message, /THIRD_PARTY_RENDER_BLOCKED/);
  assert.equal(f.run("render_frame", { ...args, thirdPartyPolicy: "allow" }).ok, true);
  assert.equal(f.run("render_frame", { ...args, thirdPartyPolicy: "unsuppressed" }).ok, true);
  const res = f.run("render_frame", { ...args, thirdPartyPolicy: "bypass" });
  assert.equal(res.ok, true, res.error?.message);
  assert.deepEqual(f.effects.map(e => e.enabled), [false, true, false]);
  for (const op of ["project_save", "layer_set", "footage_replace", "rq_start", "aerender_preflight"]) {
    assert.match(f.run(op, {}).error.message, /BYPASS_PENDING/);
  }
  assert.equal(f.run("render_bypass_restore", { requestId: "normal" }).data.restored, 1);
  f.studio.guiHazardPatterns = [];
  assert.equal(f.run("render_frame", { ...args, thirdPartyPolicy: "auto" }).ok, true);
});

test("Node frame export rejects stale/partial/non-PNG output, preserves old destination and always attempts bypass restore", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "frame-failure-")), outPath = path.join(dir, "same.png");
  const png = await sharp({ create: { width: 2, height: 2, channels: 4, background: "red" } }).png().toBuffer();
  const jpeg = await sharp(png).jpeg().toBuffer();
  fs.writeFileSync(outPath, png);
  for (const mode of ["no-write", "partial", "jpeg", "throw", "false", "restore-failure", "restore-throw"]) {
    const f = visualFixture({ writeFrame(args) {
      assert.notEqual(args.path, outPath);
      assert.equal(fs.existsSync(args.path), false);
      if (mode === "partial") fs.writeFileSync(args.path, png.subarray(0, -12));
      if (mode === "jpeg") fs.writeFileSync(args.path, jpeg);
      if (mode === "throw" || mode === "restore-failure") throw new Error("host export failed");
      return { savedSyncResult: mode !== "false" };
    }, restore() {
      if (mode === "restore-failure") return { failed: ["effect still off"], pendingBypassRestore: 1 };
      if (mode === "restore-throw") throw new Error("restore bridge unavailable");
    } });
    const result = await f.run({ action: "frame", outPath, thirdPartyPolicy: "bypass", timeoutMs: 600 });
    assert.equal(result.error, true, mode);
    if (mode === "restore-failure") assert.match(result.message, /host export failed.*BYPASS_RESTORE_FAILED.*effect still off/);
    if (mode === "restore-throw") assert.match(result.message, /Timed out.*BYPASS_RESTORE_FAILED.*restore bridge unavailable/);
    assert.deepEqual(fs.readFileSync(outPath), png);
    assert.deepEqual(fs.readdirSync(dir), ["same.png"]);
    const rendered = f.calls.find(c => c.op === "render_frame");
    const restored = f.calls.find(c => c.op === "render_bypass_restore");
    assert.equal(restored.args.requestId, rendered.args.requestId);
  }
  const fresh = await sharp(png).negate().png().toBuffer();
  const f = visualFixture({ writeFrame(args) { fs.writeFileSync(args.path, fresh); return { bypassedEffects: ["Universe_Fixture"] }; } });
  const result = await f.run({ action: "frame", outPath, thirdPartyPolicy: "bypass" });
  assert.equal(result.error, false, result.message);
  assert.equal(result.path, outPath);
  assert.deepEqual(fs.readFileSync(outPath), fresh);
  assert.deepEqual(fs.readdirSync(dir), ["same.png"]);
  assert.deepEqual(result.thirdPartyBypassed, ["Universe_Fixture"]);
  assert.equal(result.pendingBypassRestore, 0);
  const cleanupFailure = visualFixture({
    writeFrame() { throw new Error("export failed"); },
    restore() { return { failed: ["effect still off"] }; },
    removeTemp() { throw new Error("temporary file locked"); }
  });
  const cleanup = await cleanupFailure.run({ action: "frame", outPath, thirdPartyPolicy: "bypass" });
  assert.match(cleanup.message, /export failed.*BYPASS_RESTORE_FAILED.*effect still off.*TEMP_CLEANUP_FAILED.*temporary file locked/);
  assert.deepEqual(fs.readFileSync(outPath), fresh);
});

test("PNG validation waits through delayed first write and a stable incomplete write", async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "png-flush-")), "frame.png");
  const png = await sharp({ create: { width: 2, height: 2, channels: 4, background: "blue" } }).png().toBuffer();
  const { waitForFileStable } = await import("../server/services/visual.mjs");
  const first = setTimeout(() => fs.writeFileSync(file, png.subarray(0, -12)), 150);
  const last = setTimeout(() => fs.writeFileSync(file, png), 600);
  try {
    assert.equal(await waitForFileStable(file, 3000), png.length);
    assert.deepEqual(fs.readFileSync(file), png);
  } finally { clearTimeout(first); clearTimeout(last); }
});

test("Windows PNG publish copies on rename access errors and surfaces a locked destination", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "publish-png-")), outPath = path.join(dir, "frame.png");
  const old = await sharp({ create: { width: 2, height: 2, channels: 4, background: "red" } }).png().toBuffer();
  const fresh = await sharp(old).negate().png().toBuffer();
  for (const code of ["EPERM", "EACCES", "EBUSY", "EIO"]) {
    for (const locked of [false, true]) {
      fs.writeFileSync(outPath, old);
      let copies = 0;
      const f = visualFixture({ writeFrame(args) { fs.writeFileSync(args.path, fresh); }, publishFs: {
        renameSync() { throw Object.assign(new Error(`rename ${code}`), { code }); },
        copyFileSync(src, dst) {
          copies++;
          if (locked) throw Object.assign(new Error("copy destination locked"), { code: "EBUSY" });
          fs.copyFileSync(src, dst);
        }
      } });
      const result = await f.run({ action: "frame", outPath });
      assert.equal(result.error, locked || code === "EIO");
      assert.equal(copies, code === "EIO" ? 0 : 1);
      if (result.error) assert.match(result.message, code === "EIO" ? /rename EIO/ : /copy destination locked/);
      assert.deepEqual(fs.readFileSync(outPath), result.error ? old : fresh);
      assert.deepEqual(fs.readdirSync(dir), ["frame.png"]);
      assert.equal(f.validation.decodes, 1);
      assert.ok(f.validation.waits >= 2); // New GUI output still waits and decodes.
    }
  }
});

test("GUI and aerender agree on CTI, explicit time, displayed frame offset and last visible frame", async () => {
  const f = renderHost(), service = visualFixture().service;
  for (const fps of [24, 30000 / 1001]) {
    Object.assign(f.comp, { frameRate: fps, frameDuration: 1 / fps, displayStartTime: 1001, displayStartFrame: Math.round(1001 * fps) });
    const meta = f.run("comp_time_get").data;
    assert.equal(meta.displayStartFrame, f.comp.displayStartFrame);
    for (const time of [undefined, 0, 1.123, 10, 100]) {
      let rendered;
      f.comp.saveFrameToPng = t => { rendered = t; };
      const host = f.run("render_frame", { path: "memory.png", time, thirdPartyPolicy: "allow" });
      const resolved = service.resolveFrameTime(meta, time);
      assert.equal(host.ok, true, host.error?.message);
      assert.equal(rendered, resolved.time);
      assert.ok(rendered < meta.duration);
      assert.equal(resolved.aerenderFrame, meta.displayStartFrame + resolved.frameIndex);
    }
  }
  assert.equal(service.resolveFrameTime({ frameRate: 24, duration: 1, displayStartTime: -10 }, 0).aerenderFrame, -240);
  assert.ok(Math.abs(service.resolveFrameTime({ frameRate: 24, duration: 1 }, 1).time - 23 / 24) < 1e-12);
});

test("frames preview preserves 40-frame/10-second duration, short and fractional intervals without repeated endpoints", async () => {
  const png = await sharp({ create: { width: 2, height: 2, channels: 4, background: "green" } }).png().toBuffer();
  for (const [duration, fpsComp, fps, expected] of [[10, 24, 8, 40], [1, 24, 8, 8], [1 / 24, 24, 8, 1], [1, 24000 / 1001, 23.976, 24]]) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "video-preview-"));
    const f = visualFixture({ meta: { duration, frameRate: fpsComp }, writeFrame(args) { fs.writeFileSync(args.path, png); },
      exec(command, args) { assert.equal(command, "fixture-ffmpeg"); fs.writeFileSync(args.at(-1), "mock MP4"); } });
    const result = await f.run({ action: "preview_video", previewMode: "frames", fps, outPath: path.join(dir, "out.mp4") });
    assert.equal(result.error, false, result.message);
    assert.equal(result.frameCount, expected);
    assert.equal(result.duration, duration);
    assert.equal(result.hasAudio, false);
    const command = f.commands[0].args;
    const encodedFps = Number(command[command.indexOf("-framerate") + 1]);
    assert.ok(Math.abs(result.frameCount / encodedFps - duration) < 1e-10);
    const times = f.calls.filter(c => c.op === "render_frame").map(c => c.args.time);
    assert.equal(new Set(times).size, expected);
    assert.ok(times.every(t => t >= 0 && t < duration));
    assert.equal(fs.existsSync(path.dirname(command[command.indexOf("-i") + 1])), false);
  }
  for (const [startTime, endTime] of [[2, 1], [1, 1], [12, 20]]) {
    const f = visualFixture();
    assert.equal((await f.run({ action: "preview_video", startTime, endTime })).error, true);
    assert.equal(f.commands.length, 0);
    assert.equal(f.calls.some(c => c.op === "render_frame"), false);
  }
});

test("preview videos never overwrite an existing or concurrently created file and auto names are fresh", async () => {
  const outPath = path.join(os.tmpdir(), "existing.mp4");
  const png = await sharp({ create: { width: 2, height: 2, channels: 4, background: "red" } }).png().toBuffer();
  let clash = true;
  const f = visualFixture({ meta: { duration: 1 / 24 }, writeFrame(args) { fs.writeFileSync(args.path, png); },
    exec(command, args) {
      fs.writeFileSync(args.at(-1), "preview");
      if (clash) fs.writeFileSync(outPath, "concurrent file");
    }
  });
  fs.writeFileSync(outPath, "first");
  const args = { action: "preview_video", outPath };
  assert.equal((await f.run(args)).code, "OUTPUT_EXISTS");
  assert.equal(f.commands.length, 0);
  assert.equal(fs.readFileSync(outPath, "utf8"), "first");
  fs.unlinkSync(outPath);
  assert.equal((await f.run(args)).code, "OUTPUT_EXISTS");
  assert.equal(fs.readFileSync(outPath, "utf8"), "concurrent file");
  clash = false;
  const first = await f.run({ action: "preview_video" });
  const second = await f.run({ action: "preview_video" });
  assert.notEqual(first.outPath, second.outPath);
  for (const video of [first, second]) assert.equal(fs.readFileSync(video.outPath, "utf8"), "preview");
});

test("explicit and automatic aerender reject dirty/unsaved projects; clean renders use display frames and decoded offsets", async () => {
  for (const [saved, dirty] of [[false, false], [true, true]]) {
    for (const args of [{ action: "frame" }, { action: "preview_video", previewMode: "auto" }, { action: "preview_video", previewMode: "aerender" }]) {
      const f = visualFixture({ saved, dirty, hazard: true });
      const result = await f.run(args);
      assert.equal(result.error, true);
      assert.match(result.message, /AERENDER_NEEDS_SAVE/);
      assert.equal(f.commands.length, 0);
      assert.equal(f.calls.some(c => c.op === "render_frame" || c.op === "project_save"), false);
    }
  }
  const png = await sharp({ create: { width: 2, height: 2, channels: 4, background: "yellow" } }).png().toBuffer();
  const f = visualFixture({ hazard: true, exec(command, args) {
    if (command === "fixture-aerender") fs.writeFileSync(args.at(-1), "mock raw video");
    else if (args.at(-1).endsWith(".png")) {
      const filter = args[args.indexOf("-vf") + 1];
      assert.match(filter, /^select=/);
      assert.equal(args.includes("-ss"), false);
      const count = [...filter.matchAll(/eq\(n,/g)].length;
      for (let i = 1; i <= count; i++) fs.writeFileSync(args.at(-1).replace("%04d", String(i).padStart(4, "0")), png);
    } else fs.writeFileSync(args.at(-1), "mock MP4");
  } });
  const frame = await f.run({ action: "frame" });
  assert.equal(frame.error, false, frame.message);
  assert.equal(f.validation.decodes, 1);
  assert.equal(f.validation.waits, 0);
  assert.equal(frame.time, 2.5);
  assert.equal(f.commands[0].args[f.commands[0].args.indexOf("-s") + 1], "300");
  const video = await f.run({ action: "preview_video", previewMode: "aerender" });
  assert.equal(video.error, false, video.message);
  const ae = f.commands.filter(c => c.command === "fixture-aerender").at(-1).args;
  assert.equal(ae[ae.indexOf("-s") + 1], "240");
  assert.equal(ae[ae.indexOf("-e") + 1], "479");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "decoded-frames-"));
  const items = [0, 1 / 24, 1 / 24, 10].map((time, i) => ({ time, path: path.join(dir, `${i}.png`) }));
  const beforeDecodes = f.validation.decodes;
  await f.service.renderFramesWithAerender({ aerenderPath: "fixture-aerender", ffmpegPath: "fixture-ffmpeg", projectPath: "fixture.aep", compName: "fixture", ...f.comp, items });
  assert.equal(f.validation.decodes - beforeDecodes, 3); // Duplicate picks reuse only this run's validated PNG.
  assert.equal(f.validation.waits, 0);
  assert.match(f.commands.at(-1).args[f.commands.at(-1).args.indexOf("-vf") + 1], /eq\(n,0\)\+eq\(n,1\)\+eq\(n,239\)/);
  assert.ok(f.commands.every(c => !c.args.includes("-reuse")));
  for (const item of items) assert.deepEqual(fs.readFileSync(item.path), png);

  const outPath = path.join(dir, "existing.png");
  fs.writeFileSync(outPath, png);
  for (const partial of [false, true]) {
    const missing = visualFixture({ hazard: true, exec(command, args) {
      if (command === "fixture-aerender") fs.writeFileSync(args.at(-1), "mock video");
      else if (partial) fs.writeFileSync(args.at(-1).replace("%04d", "0001"), png.subarray(0, -12));
    } });
    assert.equal((await missing.run({ action: "frame", outPath })).error, true);
    assert.deepEqual(fs.readFileSync(outPath), png); // Historical output cannot satisfy a fresh render.
  }
});
