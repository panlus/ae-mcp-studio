import crypto from "node:crypto";
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { findAePresetDirs, findDefaultAssetRoots } from "../../platform/index.mjs";
import { buildContactSheet } from "./visual.mjs";

const execFileAsync = promisify(execFile);
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const USER_DIR = path.join(REPO_ROOT, "library", "user");
const ROOTS_FILE = path.join(USER_DIR, "asset-roots.json");
const INDEX_FILE = path.join(USER_DIR, "asset-index.json");

const ASSET_EXTS = {
  ".aep": "aep",
  ".aet": "aep",
  ".mogrt": "mogrt",
  ".ffx": "ffx",
  ".wav": "audio",
  ".mp3": "audio",
  ".aif": "audio",
  ".aiff": "audio",
  ".m4a": "audio",
  ".mp4": "video",
  ".mov": "video",
  ".webm": "video",
  ".png": "image",
  ".jpg": "image",
  ".jpeg": "image",
  ".svg": "image",
  ".psd": "image",
  ".ai": "image"
};

const SKIP_DIRS = new Set(["(preview)", "(assets)", ".settings", "node_modules", ".git"]);
const PREVIEW_EXTS = [".mp4", ".mov", ".gif", ".png", ".jpg", ".jpeg"];

function ensureUserDir() {
  fs.mkdirSync(USER_DIR, { recursive: true });
}

function makeAssetId(absPath) {
  return crypto.createHash("sha1").update(absPath.toLowerCase()).digest("hex").slice(0, 12);
}

function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return fallback;
  }
}

export async function getAssetRoots({ rootsFile = ROOTS_FILE } = {}) {
  const defaults = await findDefaultAssetRoots();
  const saved = readJsonSafe(rootsFile, { added: [], removed: [] });
  const removedSet = new Set((saved.removed || []).map((p) => path.resolve(p).toLowerCase()));
  const byPath = new Map();

  for (const d of defaults) {
    const norm = path.resolve(d.path);
    if (!removedSet.has(norm.toLowerCase()) && fs.existsSync(norm)) {
      byPath.set(norm.toLowerCase(), { label: d.label, path: norm, source: "auto" });
    }
  }
  for (const u of saved.added || []) {
    const norm = path.resolve(u.path);
    if (fs.existsSync(norm)) {
      byPath.set(norm.toLowerCase(), { label: u.label || path.basename(norm), path: norm, source: "user" });
    }
  }
  return Array.from(byPath.values());
}

export async function addAssetRoot(dirPath, label, { rootsFile = ROOTS_FILE } = {}) {
  if (!dirPath) throw new Error("addAssetRoot requires dirPath");
  const norm = path.resolve(dirPath);
  if (!fs.existsSync(norm)) throw new Error(`Asset root directory does not exist: ${norm}`);
  ensureUserDir();
  const saved = readJsonSafe(rootsFile, { added: [], removed: [] });
  saved.removed = (saved.removed || []).filter((p) => path.resolve(p).toLowerCase() !== norm.toLowerCase());
  const existing = (saved.added || []).find((u) => path.resolve(u.path).toLowerCase() === norm.toLowerCase());
  if (!existing) {
    saved.added.push({ label: label || path.basename(norm), path: norm });
  } else if (label) {
    existing.label = label;
  }
  fs.writeFileSync(rootsFile, JSON.stringify(saved, null, 2), "utf8");
  return await getAssetRoots({ rootsFile });
}

export async function removeAssetRoot(dirPath, { rootsFile = ROOTS_FILE } = {}) {
  if (!dirPath) throw new Error("removeAssetRoot requires dirPath");
  const norm = path.resolve(dirPath);
  ensureUserDir();
  const saved = readJsonSafe(rootsFile, { added: [], removed: [] });
  saved.added = (saved.added || []).filter((u) => path.resolve(u.path).toLowerCase() !== norm.toLowerCase());
  if (!saved.removed.some((p) => path.resolve(p).toLowerCase() === norm.toLowerCase())) {
    saved.removed.push(norm);
  }
  fs.writeFileSync(rootsFile, JSON.stringify(saved, null, 2), "utf8");
  return await getAssetRoots({ rootsFile });
}

function resolveRelocatedPath(rawPath, packDir, relFallbackDirs = []) {
  if (!rawPath) return null;
  if (fs.existsSync(rawPath)) return rawPath;
  const base = path.basename(rawPath);
  for (const d of relFallbackDirs) {
    const candidate = path.join(d, base);
    if (fs.existsSync(candidate)) return candidate;
  }
  const direct = path.join(packDir, base);
  if (fs.existsSync(direct)) return direct;
  return null;
}

function parseMotionBroPack(packJsonPath) {
  const packDir = path.dirname(packJsonPath);
  const raw = JSON.parse(fs.readFileSync(packJsonPath, "utf8"));
  const packName = raw.packName || path.basename(packDir);
  const items = [];

  function walkNode(node, catTrail) {
    if (!node) return;
    if (Array.isArray(node.children)) {
      const nextTrail = node.name ? [...catTrail, node.name] : catTrail;
      for (const ch of node.children) walkNode(ch, nextTrail);
      return;
    }
    if (!node.path) return;
    const catDir = catTrail.length > 0 ? path.join(packDir, ...catTrail) : packDir;
    const resolvedFile = resolveRelocatedPath(node.path, packDir, [
      catDir,
      catTrail[0] ? path.join(packDir, catTrail[0]) : packDir
    ]);
    const finalPath = resolvedFile || node.path;
    const ext = path.extname(finalPath).toLowerCase();
    const type = ASSET_EXTS[ext] || (node.type ? String(node.type).toLowerCase() : "other");
    const previewCandidate = node.preview
      ? resolveRelocatedPath(node.preview, packDir, [
          path.join(catDir, "(Preview)"),
          catTrail[0] ? path.join(packDir, catTrail[0], "(Preview)") : packDir
        ]) || (fs.existsSync(node.preview) ? node.preview : null)
      : null;

    items.push({
      id: makeAssetId(finalPath),
      name: node.name || path.basename(finalPath, ext),
      packName,
      category: catTrail.join(" / "),
      type,
      ext,
      path: finalPath,
      exists: fs.existsSync(finalPath),
      previewPath: previewCandidate,
      source: "motion_bro"
    });
  }

  for (const cat of raw.categories || []) {
    walkNode(cat, []);
  }
  return { packName, items };
}

function findSiblingPreview(filePath) {
  const dir = path.dirname(filePath);
  const stem = path.basename(filePath, path.extname(filePath));
  const previewDir = path.join(dir, "(Preview)");
  for (const ext of PREVIEW_EXTS) {
    const p1 = path.join(previewDir, stem + ext);
    if (fs.existsSync(p1)) return p1;
    if (ext !== path.extname(filePath).toLowerCase()) {
      const p2 = path.join(dir, stem + ext);
      if (fs.existsSync(p2)) return p2;
    }
  }
  return null;
}

function walkGenericFolder(rootDir, packName, maxDepth = 6) {
  const items = [];
  const PRIMARY_EXTS = new Set([".aep", ".aet", ".mogrt", ".ffx", ".wav", ".mp3", ".aif", ".aiff", ".m4a"]);

  function walk(dir, depth, relTrail) {
    if (depth > maxDepth) return;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    const primaryStems = new Set();
    for (const ent of entries) {
      if (!ent.isFile()) continue;
      const ext = path.extname(ent.name).toLowerCase();
      if (PRIMARY_EXTS.has(ext)) {
        primaryStems.add(path.basename(ent.name, ext).toLowerCase());
      }
    }
    for (const ent of entries) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (SKIP_DIRS.has(ent.name.toLowerCase())) continue;
        walk(full, depth + 1, [...relTrail, ent.name]);
      } else if (ent.isFile()) {
        const ext = path.extname(ent.name).toLowerCase();
        const type = ASSET_EXTS[ext];
        if (!type) continue;
        const stemLower = path.basename(ent.name, ext).toLowerCase();
        if (!PRIMARY_EXTS.has(ext) && primaryStems.has(stemLower)) {
          /* Skip sibling preview image/video when a matching primary asset exists */
          continue;
        }
        items.push({
          id: makeAssetId(full),
          name: path.basename(ent.name, ext),
          packName,
          category: relTrail.join(" / "),
          type,
          ext,
          path: full,
          exists: true,
          previewPath: findSiblingPreview(full),
          source: "folder"
        });
      }
    }
  }
  walk(rootDir, 0, []);
  return items;
}

export async function indexAssetRoots({
  roots,
  rootsFile = ROOTS_FILE,
  indexFile = INDEX_FILE,
  maxDepth = 6
} = {}) {
  const activeRoots = roots || (await getAssetRoots({ rootsFile }));
  const items = [];
  const packsMap = new Map();

  for (const root of activeRoots) {
    const rootPath = typeof root === "string" ? root : root.path;
    const rootLabel = typeof root === "string" ? path.basename(rootPath) : root.label || path.basename(rootPath);
    if (!fs.existsSync(rootPath)) continue;

    const directPackJson = path.join(rootPath, "pack.json");
    if (fs.existsSync(directPackJson)) {
      const { packName, items: pItems } = parseMotionBroPack(directPackJson);
      items.push(...pItems);
      packsMap.set(packName, (packsMap.get(packName) || 0) + pItems.length);
      continue;
    }

    const entries = fs.readdirSync(rootPath, { withFileTypes: true });
    let foundSubPack = false;
    for (const ent of entries) {
      if (!ent.isDirectory()) continue;
      if (SKIP_DIRS.has(ent.name.toLowerCase())) continue;
      const subDir = path.join(rootPath, ent.name);
      const subPackJson = path.join(subDir, "pack.json");
      if (fs.existsSync(subPackJson)) {
        foundSubPack = true;
        const { packName, items: pItems } = parseMotionBroPack(subPackJson);
        items.push(...pItems);
        packsMap.set(packName, (packsMap.get(packName) || 0) + pItems.length);
      } else {
        const subItems = walkGenericFolder(subDir, `${rootLabel} / ${ent.name}`, maxDepth);
        if (subItems.length > 0) {
          items.push(...subItems);
          packsMap.set(ent.name, (packsMap.get(ent.name) || 0) + subItems.length);
        }
      }
    }
    if (!foundSubPack) {
      /* Scan loose files directly under rootPath */
      for (const ent of entries) {
        if (!ent.isFile()) continue;
        const ext = path.extname(ent.name).toLowerCase();
        const type = ASSET_EXTS[ext];
        if (!type) continue;
        const full = path.join(rootPath, ent.name);
        items.push({
          id: makeAssetId(full),
          name: path.basename(ent.name, ext),
          packName: rootLabel,
          category: "",
          type,
          ext,
          path: full,
          exists: true,
          previewPath: findSiblingPreview(full),
          source: "folder"
        });
        packsMap.set(rootLabel, (packsMap.get(rootLabel) || 0) + 1);
      }
    }
  }

  const payload = {
    indexedAt: new Date().toISOString(),
    rootsScanned: activeRoots.map((r) => (typeof r === "string" ? r : r.path)),
    totalItems: items.length,
    packCount: packsMap.size,
    packs: Array.from(packsMap.entries()).map(([name, count]) => ({ name, count })),
    items
  };
  fs.mkdirSync(path.dirname(indexFile), { recursive: true });
  fs.writeFileSync(indexFile, JSON.stringify(payload), "utf8");
  return {
    indexedAt: payload.indexedAt,
    rootsScanned: payload.rootsScanned,
    totalItems: payload.totalItems,
    packCount: payload.packCount,
    packs: payload.packs
  };
}

export async function searchAssets({
  query = "",
  type = "all",
  pack,
  limit = 25,
  autoIndex = true,
  indexFile = INDEX_FILE,
  rootsFile = ROOTS_FILE
} = {}) {
  let idx = readJsonSafe(indexFile, null);
  if (!idx && autoIndex) {
    await indexAssetRoots({ indexFile, rootsFile });
    idx = readJsonSafe(indexFile, { items: [] });
  }
  const all = idx?.items || [];
  const tokens = String(query || "")
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  const typeLower = String(type || "all").toLowerCase();
  const packLower = pack ? String(pack).toLowerCase() : null;

  const scored = [];
  for (const it of all) {
    if (typeLower !== "all" && it.type !== typeLower) continue;
    if (packLower && !it.packName.toLowerCase().includes(packLower)) continue;
    const hay = `${it.name} ${it.packName} ${it.category} ${it.ext}`.toLowerCase();
    if (tokens.length > 0 && !tokens.every((t) => hay.includes(t))) continue;

    let score = 0;
    const nameLower = it.name.toLowerCase();
    if (tokens.length > 0) {
      if (nameLower === tokens.join(" ")) score += 100;
      else if (tokens.every((t) => nameLower.includes(t))) score += 40;
      if (it.previewPath) score += 5;
      if (it.exists) score += 5;
    }
    scored.push({ score, item: it });
  }

  scored.sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name));
  const cap = Math.max(1, Math.min(200, Number(limit) || 25));
  return {
    totalMatched: scored.length,
    returned: Math.min(cap, scored.length),
    items: scored.slice(0, cap).map((s) => s.item)
  };
}

export function findAssetByIdOrPath({ id, path: assetPath, indexFile = INDEX_FILE } = {}) {
  if (assetPath) return { path: assetPath };
  if (!id) throw new Error("Requires asset 'id' or 'path'");
  const idx = readJsonSafe(indexFile, { items: [] });
  const hit = (idx.items || []).find((it) => it.id === id);
  if (!hit) throw new Error(`Asset id '${id}' not found in index (run ae_assets index first)`);
  return hit;
}

export async function buildAssetPreviewStrip(previewPath, { ffmpegPath, outPath, count = 4 } = {}) {
  if (!previewPath || !fs.existsSync(previewPath)) {
    throw new Error(`Preview file not found: ${previewPath}`);
  }
  const ext = path.extname(previewPath).toLowerCase();
  if ([".png", ".jpg", ".jpeg", ".webp"].includes(ext)) {
    return { type: "image", path: previewPath };
  }
  if (!ffmpegPath) {
    throw new Error("ffmpeg binary not found; cannot extract video preview frames");
  }
  const dest = outPath || path.join(os.tmpdir(), "ae-mcp-studio-visuals", `asset_preview_${Date.now()}.png`);
  const tmpDir = path.join(os.tmpdir(), "ae-mcp-studio-visuals", `aprev_${Date.now()}`);
  fs.mkdirSync(tmpDir, { recursive: true });

  /* Probe duration via ffmpeg stderr or sample evenly with select / seek */
  let duration = 2.0;
  try {
    await execFileAsync(ffmpegPath, ["-i", previewPath], { windowsHide: true, timeout: 5000 });
  } catch (err) {
    const stderr = String(err?.stderr || "");
    const m = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
    if (m) {
      duration = Math.max(0.4, Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]));
    }
  }

  const n = Math.max(2, Math.min(8, Number(count) || 4));
  const frames = [];
  for (let i = 0; i < n; i++) {
    const t = Number((duration * ((i + 0.5) / n)).toFixed(3));
    const frameFile = path.join(tmpDir, `p_${i}.png`);
    await execFileAsync(
      ffmpegPath,
      ["-y", "-ss", String(t), "-i", previewPath, "-frames:v", "1", frameFile],
      { windowsHide: true, timeout: 10000 }
    );
    if (fs.existsSync(frameFile)) {
      frames.push({ path: frameFile, label: `@ ${t.toFixed(2)}s` });
    }
  }
  if (frames.length === 0) throw new Error(`Failed to extract frames from preview: ${previewPath}`);
  const sheet = await buildContactSheet(frames, {
    columns: Math.min(4, frames.length),
    tileWidth: 360,
    outPath: dest
  });
  return { type: "contact_strip", previewSource: previewPath, duration, ...sheet };
}

export async function listPresets({
  query = "",
  source = "all",
  category,
  dir,
  limit = 50,
  presetDirsOverride
} = {}) {
  const dirs = [];
  if (dir) {
    dirs.push({ source: "custom", label: path.basename(dir), path: dir });
  } else {
    const discovered = presetDirsOverride || (await findAePresetDirs());
    for (const d of discovered) {
      if (source === "all" || d.source === source) dirs.push(d);
    }
  }

  const results = [];
  const qTokens = String(query || "").toLowerCase().split(/\s+/).filter(Boolean);
  const catFilter = category ? String(category).toLowerCase() : null;

  function walkPresetDir(baseDir, curDir, srcKind, relCats) {
    let entries;
    try {
      entries = fs.readdirSync(curDir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      const full = path.join(curDir, ent.name);
      if (ent.isDirectory()) {
        walkPresetDir(baseDir, full, srcKind, [...relCats, ent.name]);
      } else if (ent.isFile() && /\.ffx$/i.test(ent.name)) {
        const cat = relCats.join(" / ");
        const name = path.basename(ent.name, path.extname(ent.name));
        if (catFilter && !cat.toLowerCase().includes(catFilter)) continue;
        const hay = `${name} ${cat} ${srcKind}`.toLowerCase();
        if (qTokens.length > 0 && !qTokens.every((t) => hay.includes(t))) continue;
        results.push({ name, category: cat, source: srcKind, path: full });
      }
    }
  }

  for (const d of dirs) {
    if (fs.existsSync(d.path)) {
      walkPresetDir(d.path, d.path, d.source, []);
    }
  }

  results.sort((a, b) => a.name.localeCompare(b.name));
  const cap = Math.max(1, Math.min(200, Number(limit) || 50));
  return {
    totalMatched: results.length,
    returned: Math.min(cap, results.length),
    searchedDirs: dirs.map((d) => ({ source: d.source, path: d.path })),
    presets: results.slice(0, cap)
  };
}
