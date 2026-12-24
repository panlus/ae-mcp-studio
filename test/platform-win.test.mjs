import "./support/isolation.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { platformFixture } from "./support/platform-fixture.mjs";
import * as macAdapter from "../platform/mac.mjs";

test("production Windows adapter under recorded fake OS returns structured outputs; mac exports remain present", async () => {
  const { adapter, events } = platformFixture();
  const { detectAeDialogs, findAePresetDirs, findAerender, findDefaultAssetRoots, findFfmpeg, getClipboardImagePath } = adapter;
  const d = await detectAeDialogs();
  assert.equal(typeof d.supported, "boolean");
  assert.ok(Array.isArray(d.dialogs));
  assert.equal(d.dialogs[0].title, "Fixture dialog");
  assert.equal(events.find(e => e.kind === "exec").command,
    "E:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe");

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
  assert.equal(clip.hasImage, true);
  assert.equal(clip.width, 1);
  assert.equal(events.filter(e => e.kind === "exec").length, 3);

  assert.equal(typeof macAdapter.getClipboardImagePath, "function");
  assert.equal(typeof macAdapter.findAePresetDirs, "function");
  assert.equal(typeof macAdapter.findDefaultAssetRoots, "function");
});
