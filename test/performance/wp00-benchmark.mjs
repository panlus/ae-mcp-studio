import { tempRoot } from "../support/isolation.mjs";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { keyFixture } from "../support/production-host.mjs";
import { indexAssetRoots } from "../../server/services/assets.mjs";
import { extractAudioEnvelope } from "../../server/services/audio.mjs";
import { samplePixels, buildContactSheet } from "../../server/services/visual.mjs";
import { checkBudget, measureTree } from "../support/resource-budget.mjs";

test("AC-109 budget refusal is observable before running a workload", () => {
  assert.throws(() => checkBudget({ peakRssKiB: 2, tempBytes: 0, files: 0 }, { rssKiB: 1, tempBytes: 1, files: 1 }), /BUDGET_EXCEEDED/);
  assert.throws(() => checkBudget({ peakRssKiB: 0, tempBytes: 2, files: 0 }, { rssKiB: 1, tempBytes: 1, files: 1 }), /BUDGET_EXCEEDED/);
});

test("AC-109 fixed synthetic tasks: first pass + two warm repetitions", async t => {
  const setupStart = performance.now();
  const assetsRoot = path.join(tempRoot, "ten-thousand");
  fs.mkdirSync(assetsRoot);
  for (let i = 0; i < 10000; i++) fs.writeFileSync(path.join(assetsRoot, `fixture-${i}.wav`), "RIFF-synthetic-placeholder");
  const samples = new Float32Array(44100 * 60);
  for (let beat = 0.5; beat < 60; beat += 0.5) for (let k = 0; k < 4410; k++) samples[Math.floor(beat * 44100) + k] = Math.sin(2 * Math.PI * 80 * k / 44100) * Math.exp(-22 * k / 44100);
  const wide = path.join(tempRoot, "wide.png");
  await sharp({ create: { width: 8192, height: 512, channels: 4, background: { r: 31, g: 107, b: 240, alpha: 1 } } }).png().toFile(wide);
  const frames = [];
  for (const [i, frame] of [0, 107, 2400, 7200].entries()) {
    const file = path.join(tempRoot, `frame-${frame}.png`);
    await sharp({ create: { width: 160, height: 90, channels: 4, background: { r: 40 + i * 40, g: 20, b: 10, alpha: 1 } } }).png().toFile(file);
    frames.push({ path: file, label: `SYNTHETIC frame ${frame}` });
  }
  t.diagnostic(`WP00_PERF_SETUP ${JSON.stringify({ elapsedMs: performance.now() - setupStart, samples: samples.length, assetFiles: 10000 })}`);
  const tasks = {
    smallEdit: async () => { const f = keyFixture(); const before = f.snapshot(); f.studio.applyEasePairBetweenKeys(f.prop, 1, 2, "expoOut"); assert.deepEqual(f.snapshot().keys[2], before.keys[2]); assert.equal(f.keys[0].outE[0].speed, 312.5); },
    assets10000: async () => { const out = await indexAssetRoots({ roots: [assetsRoot], indexFile: path.join(tempRoot, "index.json") }); assert.equal(out.totalItems, 10000); },
    audio60sEnvelope: async () => { const out = extractAudioEnvelope(samples, { sampleRate: 44100, fps: 30, stepFrames: 3, minValue: 0, maxValue: 1 }); assert.ok(out.keyCount >= 590); assert.ok(out.keys.every(k => k.v >= 0 && k.v <= 1)); },
    wide8192: async () => { const out = await samplePixels(wide, [{ x: 0, y: 0 }, { x: 8191, y: 511 }]); for (const sample of out.samples) assert.deepEqual(sample.rgba, [31, 107, 240, 255]); },
    sparseFrameSheet: async () => {
      const outPath = path.join(tempRoot, "sheet.png");
      await buildContactSheet(frames, { columns: 4, tileWidth: 160, outPath });
      const pixels = await samplePixels(outPath, frames.map((_, i) => ({ x: 12 + i * 172 + 80, y: 12 + 28 + 45 })));
      pixels.samples.forEach((sample, i) => assert.deepEqual(sample.rgba, [40 + i * 40, 20, 10, 255]));
    }
  };
  let budgetScanMs = 0;
  for (const [task, run] of Object.entries(tasks)) {
    for (let repetition = 0; repetition < 3; repetition++) {
      let scanStart = performance.now();
      let disk = measureTree(tempRoot);
      budgetScanMs += performance.now() - scanStart;
      checkBudget({ peakRssKiB: process.resourceUsage().maxRSS, tempBytes: disk.bytes, files: disk.files });
      const start = performance.now(); await run(); const elapsedMs = performance.now() - start;
      scanStart = performance.now();
      disk = measureTree(tempRoot);
      budgetScanMs += performance.now() - scanStart;
      const measurement = { task, repetition, cache: repetition === 0 ? "first-process-pass; OS cache uncontrolled" : "warm-same-process", elapsedMs, peakRssKiB: process.resourceUsage().maxRSS, tempBytes: disk.bytes, files: disk.files, operationCalls: 1, renderCalls: 0, failures: 0, model: null, tokens: null, editableNativeAE: null };
      checkBudget(measurement);
      t.diagnostic(`WP00_PERF ${JSON.stringify(measurement)}`);
    }
  }
  t.diagnostic(`WP00_PERF_BUDGET_SCANS ${JSON.stringify({ elapsedMs: budgetScanMs, scans: 30 })}`);
});

test("AC-109 professional short film, true cold/warm AE and native editability", { skip: "Disposable AE/client/model/quality acceptance environment unconfirmed; synthetic timings cannot substitute." }, () => {});
