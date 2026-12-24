import "./support/isolation.mjs";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { loadHost } from "./support/production-host.mjs";
import { backgroundRange, prepareAerender, renderBackground, runAerender } from "../server/services/render-background.mjs";
import { verifyRenderOutput } from "../server/services/render-output.mjs";

const meta = {
  id: 17, name: "合成.04", aeVersion: "27.0x78", solo: [{ index: 1, name: "AE" }],
  width: 4096, height: 256, frameRate: 29.9700317382812, frameDuration: 1 / 29.97,
  displayStartFrame: 120, duration: 0.53386720053387
};
const temp = name => path.join(os.tmpdir(), name);

test("aerender preflight is read-only, requires an unambiguous saved comp and reports Solo", () => {
  const { context, run, studio, hostEvents } = loadHost();
  context.CompItem = class CompItem {};
  const comp = Object.assign(new context.CompItem(), meta, {
    numLayers: 1, layer() { return { id: 42, index: 1, name: "测试", solo: true }; }
  });
  const project = context.app.project;
  studio.findComp = () => comp;
  const check = () => run("aerender_preflight", { comp: "@id:17" });
  assert.match(check().error.message, /AERENDER_NEEDS_SAVED_PROJECT/);
  Object.assign(project, { file: { fsName: "test.aep", exists: true, length: 18 }, dirty: true, numItems: 2,
    item: i => i === 1 ? comp : Object.assign(new context.CompItem(), { id: 19, name: comp.name }) });
  assert.match(check().error.message, /AERENDER_NEEDS_SAVE/);
  project.dirty = false;
  assert.match(check().error.message, /AERENDER_AMBIGUOUS_COMP/);
  project.numItems = 1;
  assert.deepEqual(check().data.solo, [{ id: 42, index: 1, name: "测试" }]);
  assert.ok(!hostEvents.includes("beginUndo"));
});

test("background range maps AE, fractional and NTSC clocks to inclusive display-frame arguments", () => {
  assert.equal(backgroundRange(meta, {}).endFrame, 135);
  for (const fps of [meta.frameRate, 29.97, 30000 / 1001]) {
    const range = backgroundRange(meta, { timeSpanStart: 2 / fps, timeSpanDuration: 7 / fps });
    assert.equal(range.startFrame, 122);
    assert.equal(range.endFrame, 128);
  }
  assert.equal(backgroundRange(meta, { timeSpanStart: 1.9 / 29.97 }).startFrame, 121);
  assert.throws(() => backgroundRange(meta, { timeSpanDuration: 1 }), /interval/);
});

test("aerender checks project identity before and after resolving the matching installation", async () => {
  const projectPath = temp("中文工程.aep");
  fs.writeFileSync(projectPath, "memory");
  const bridge = { callOp: async () => ({ ...meta, projectPath, fileLength: 6 }) };
  const prepare = (previous, resolve) => prepareAerender(bridge, "@id:17", previous, resolve);
  await assert.rejects(prepare({ ...meta, id: 19 }), { code: "AERENDER_COMP_CHANGED" });
  const ctx = await prepare(meta, async () => ({ aerenderPath: "fixture" }));
  fs.appendFileSync(projectPath, "modified");
  assert.throws(ctx.checkSource, { code: "AERENDER_SOURCE_CHANGED" });
  await assert.rejects(prepare(meta), { code: "AERENDER_NEEDS_SAVE" });
});

test("private render uses a fresh path, preserves existing files, and publishes only a verified result", async () => {
  const outputPath = temp("最终版.mov");
  const args = { outputPath, comp: "@id:17", omTemplate: "具有 Alpha 的高品质", rsTemplate: "最佳设置" };
  const deps = {
    prepare: async () => ({ ...meta, projectPath: temp("测试.aep"), aerenderPath: "fixture" }),
    run: async (command, argv) => {
      assert.equal(command, "fixture");
      assert.equal(argv.includes("-reuse"), false);
      assert.equal(argv[argv.indexOf("-e") + 1], "135");
      assert.equal(argv[argv.indexOf("-OMtemplate") + 1], args.omTemplate);
      assert.notEqual(argv.at(-1), outputPath);
      fs.writeFileSync(argv.at(-1), "new video");
      return { exitCode: 0 };
    },
    verify: async () => ({ verified: true })
  };
  const result = await renderBackground(args, {}, deps);
  assert.equal(result.verification.verified, true);
  assert.equal(fs.readFileSync(outputPath, "utf8"), "new video");
  await assert.rejects(renderBackground(args, {}, deps), { code: "OUTPUT_EXISTS" });
  fs.unlinkSync(outputPath);
  await assert.rejects(renderBackground(args, {}, { ...deps, verify: async () => { throw new Error("bad last frame"); } }), err => {
    assert.match(err.message, /bad last frame/);
    assert.equal(fs.readFileSync(err.details.recoveryPath, "utf8"), "new video");
    return true;
  });
  assert.equal(fs.existsSync(outputPath), false);
  await assert.rejects(renderBackground(args, {}, {
    ...deps, verify: async () => { fs.writeFileSync(outputPath, "old video"); return { verified: true }; }
  }), { code: "OUTPUT_EXISTS" });
  assert.equal(fs.readFileSync(outputPath, "utf8"), "old video");
});

test("aerender cancellation and timeout stop only the launched worker and report byte progress", async () => {
  const file = temp("partial.mov");
  for (const code of ["TASK_CANCELLED", "AERENDER_TIMEOUT"]) {
    const controller = new AbortController();
    const child = Object.assign(new EventEmitter(), {
      pid: 1234, exitCode: null, signalCode: null, stdout: new EventEmitter(), stderr: new EventEmitter()
    });
    const events = [], stopped = [];
    const render = runAerender("fixture", ["-output", file], {
      signal: controller.signal, timeoutMs: 30, launch: () => child, progress: evt => events.push(evt),
      terminate: target => { stopped.push(target); child.emit("close", 3); }
    });
    fs.writeFileSync(file, "partial video");
    if (code === "TASK_CANCELLED") controller.abort();
    await assert.rejects(render, { code });
    assert.deepEqual(stopped, [child]);
    assert.equal(events.at(-1).bytesWritten, 13);
    await assert.rejects(runAerender("fixture", [], {
      signal: AbortSignal.abort(), launch: () => { throw new Error("unexpected dispatch"); }
    }), { name: "AbortError" });
  }
});

test("video verification uses decoded frames and stream timing, including alpha and fractional fps", async () => {
  const file = temp("decoded.mov");
  fs.writeFileSync(file, "simulated");
  const stream = { width: 4096, height: 256, avg_frame_rate: "30000/1001", pix_fmt: "yuva444p10le", duration: "0.533867" };
  const check = (frames, end, overrides = {}) => verifyRenderOutput(file, meta, {
    ffmpegPath: temp("ffmpeg"),
    run: async (cmd, argv) => argv.includes("-show_entries")
      ? { stdout: JSON.stringify({ streams: [{ ...stream, ...overrides }] }) }
      : { stdout: "frame=" + frames + "\r\nprogress=" + end + "\r\n" }
  });
  const result = await check(16, "end");
  assert.equal(result.alpha, true);
  assert.equal(result.lastFrameDecoded, true);
  for (const avg_frame_rate of [undefined, null, "", "0/0", "30/0", "N/A"]) {
    await assert.rejects(check(16, "end", { avg_frame_rate }), { code: "RENDER_OUTPUT_INVALID" });
  }
  await assert.rejects(check(15, "end"), { code: "RENDER_OUTPUT_INVALID" });
  await assert.rejects(check(16, "continue"), { code: "RENDER_OUTPUT_INVALID" });
  await assert.rejects(check(16, "end", { width: 4095 }), { code: "RENDER_OUTPUT_INVALID" });
  await assert.rejects(check(16, "end", { duration: "0.8" }), { code: "RENDER_OUTPUT_INVALID" });
});
