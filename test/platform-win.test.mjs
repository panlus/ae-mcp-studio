import assert from "node:assert/strict";
import test from "node:test";
import {
  detectAeDialogs,
  findAePresetDirs,
  findAerender,
  findDefaultAssetRoots,
  findFfmpeg,
  getClipboardImagePath
} from "../platform/index.mjs";
import * as macAdapter from "../platform/mac.mjs";

test("platform adapter returns structured outputs for dialogs, binaries, presets, asset roots, clipboard, and mac exports", async () => {
  const d = await detectAeDialogs();
  assert.equal(typeof d.supported, "boolean");
  assert.ok(Array.isArray(d.dialogs));

  const aer = await findAerender();
  assert.ok(aer === null || typeof aer === "string");

  const ff = await findFfmpeg();
  assert.ok(ff === null || typeof ff === "string");

  const presets = await findAePresetDirs();
  assert.ok(Array.isArray(presets));

  const roots = await findDefaultAssetRoots();
  assert.ok(Array.isArray(roots));

  const clip = await getClipboardImagePath();
  assert.equal(typeof clip.hasImage, "boolean");

  assert.equal(typeof macAdapter.getClipboardImagePath, "function");
  assert.equal(typeof macAdapter.findAePresetDirs, "function");
  assert.equal(typeof macAdapter.findDefaultAssetRoots, "function");
});
