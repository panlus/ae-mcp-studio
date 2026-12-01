import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import sharp from "sharp";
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
