import "./support/isolation.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { indexAssetRoots, listPresets, searchAssets } from "../server/services/assets.mjs";
import {
  getLibraryItem,
  listLibrary,
  removeLibraryItem,
  renderSnippetCode,
  saveLibraryItem
} from "../server/services/library.mjs";

test("assets indexer parses Motion Bro pack.json (with relocated path fallback) and generic folders + presets", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ae-studio-assets-test-"));
  try {
    const mbPack = path.join(tmpDir, "Roots", "Glitch Pack");
    const catDir = path.join(mbPack, "01. Glitches");
    const prevDir = path.join(catDir, "(Preview)");
    fs.mkdirSync(prevDir, { recursive: true });
    fs.writeFileSync(path.join(catDir, "Glitch_01.aep"), "dummy-aep");
    fs.writeFileSync(path.join(prevDir, "Glitch_01.mp4"), "dummy-mp4");
    fs.writeFileSync(
      path.join(mbPack, "pack.json"),
      JSON.stringify({
        packName: "Glitch Test Pack",
        categories: [
          {
            name: "01. Glitches",
            type: "category",
            children: [
              {
                name: "Glitch 01",
                path: path.join(tmpDir, "MissingDrive", "01. Glitches", "Glitch_01.aep"),
                preview: path.join(tmpDir, "MissingDrive", "01. Glitches", "(Preview)", "Glitch_01.mp4"),
                type: "aep"
              }
            ]
          }
        ]
      })
    );

    const genericPack = path.join(tmpDir, "Roots", "MySFX");
    fs.mkdirSync(genericPack, { recursive: true });
    fs.writeFileSync(path.join(genericPack, "Whoosh_Heavy.wav"), "riff");
    fs.writeFileSync(path.join(genericPack, "Whoosh_Heavy.png"), "png");

    const indexFile = path.join(tmpDir, "index.json");
    const idxRes = await indexAssetRoots({
      roots: [{ label: "TestRoot", path: path.join(tmpDir, "Roots") }],
      indexFile
    });
    assert.equal(idxRes.totalItems, 2);

    const glitchSearch = await searchAssets({ query: "glitch", type: "aep", indexFile, autoIndex: false });
    assert.equal(glitchSearch.totalMatched, 1);
    assert.equal(glitchSearch.items[0].exists, true);
    assert.ok(glitchSearch.items[0].previewPath?.endsWith("Glitch_01.mp4"));

    const sfxSearch = await searchAssets({ query: "whoosh", type: "audio", indexFile, autoIndex: false });
    assert.equal(sfxSearch.totalMatched, 1);
    assert.ok(sfxSearch.items[0].previewPath?.endsWith("Whoosh_Heavy.png"));

    const presetDir = path.join(tmpDir, "Presets", "Transitions");
    fs.mkdirSync(presetDir, { recursive: true });
    fs.writeFileSync(path.join(presetDir, "Industrial_Fade.ffx"), "ffx");
    const presetRes = await listPresets({ query: "industrial", dir: path.join(tmpDir, "Presets") });
    assert.equal(presetRes.totalMatched, 1);
    assert.equal(presetRes.presets[0].name, "Industrial_Fade");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("library lists bundled snippets, renders templates, saves/removes user snippets cleanly", () => {
  const tmpUser = fs.mkdtempSync(path.join(os.tmpdir(), "ae-studio-lib-test-"));
  try {
  const listed = listLibrary({ query: "bounce", kind: "expression" }, { userDir: tmpUser });
  assert.ok(listed.count >= 1);
  const item = getLibraryItem("expr-inertial-bounce", { userDir: tmpUser });
  const code = renderSnippetCode(item, { freq: 4.5 });
  assert.ok(code.includes("var freq = 4.5;"));
  assert.ok(code.includes("var decay = 5.5;"));

    const saved = saveLibraryItem(
      {
        id: "user-test-snap",
        kind: "jsx",
        name: "Test Snap",
        tags: ["test"],
        params: { val: { default: 42 } },
        code: "return {{val}};"
      },
      { userDir: tmpUser }
    );
    assert.equal(saved.id, "user-test-snap");
    const got = getLibraryItem("user-test-snap", { userDir: tmpUser });
    assert.equal(renderSnippetCode(got, {}), "return 42;");
    const removed = removeLibraryItem("user-test-snap", { userDir: tmpUser });
    assert.equal(removed.removed, "user-test-snap");
    assert.throws(() => removeLibraryItem("expr-inertial-bounce", { userDir: tmpUser }));
  } finally {
    fs.rmSync(tmpUser, { recursive: true, force: true });
  }
});
