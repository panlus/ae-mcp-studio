import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const BUNDLED_DIR = path.join(REPO_ROOT, "library", "bundled");
export const USER_LIB_DIR = path.join(REPO_ROOT, "library", "user");

function sanitizeId(raw) {
  const clean = String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!clean) throw new Error("Snippet id cannot be empty");
  return clean;
}

function readSnippetsFromDir(dir, source) {
  if (!fs.existsSync(dir)) return [];
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".json") && !["asset-roots.json", "asset-index.json"].includes(f));
  const out = [];
  for (const f of files) {
    try {
      const parsed = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
      if (parsed && parsed.id && parsed.code) {
        out.push({ ...parsed, source });
      }
    } catch {
      // skip malformed snippet JSON
    }
  }
  return out;
}

export function listLibrary(
  { query = "", kind = "all", tag, source = "all" } = {},
  { bundledDir = BUNDLED_DIR, userDir = USER_LIB_DIR } = {}
) {
  const bundled = source === "user" ? [] : readSnippetsFromDir(bundledDir, "bundled");
  const user = source === "bundled" ? [] : readSnippetsFromDir(userDir, "user");

  /* User items with same id override bundled */
  const byId = new Map();
  for (const b of bundled) byId.set(b.id, b);
  for (const u of user) byId.set(u.id, u);

  const tokens = String(query || "").toLowerCase().split(/\s+/).filter(Boolean);
  const kindLower = String(kind || "all").toLowerCase();
  const tagLower = tag ? String(tag).toLowerCase() : null;

  const items = [];
  for (const it of byId.values()) {
    if (kindLower !== "all" && it.kind !== kindLower) continue;
    if (tagLower && !(it.tags || []).some((t) => String(t).toLowerCase() === tagLower)) continue;
    if (tokens.length > 0) {
      const hay = `${it.id} ${it.name} ${it.description || ""} ${(it.tags || []).join(" ")}`.toLowerCase();
      if (!tokens.every((tok) => hay.includes(tok))) continue;
    }
    items.push({
      id: it.id,
      kind: it.kind,
      name: it.name,
      description: it.description || "",
      tags: it.tags || [],
      params: it.params || {},
      source: it.source
    });
  }

  items.sort((a, b) => a.id.localeCompare(b.id));
  return { count: items.length, items };
}

export function getLibraryItem(id, { bundledDir = BUNDLED_DIR, userDir = USER_LIB_DIR } = {}) {
  const safeId = sanitizeId(id);
  const userPath = path.join(userDir, `${safeId}.json`);
  if (fs.existsSync(userPath)) {
    return { ...JSON.parse(fs.readFileSync(userPath, "utf8")), source: "user" };
  }
  const bundledPath = path.join(bundledDir, `${safeId}.json`);
  if (fs.existsSync(bundledPath)) {
    return { ...JSON.parse(fs.readFileSync(bundledPath, "utf8")), source: "bundled" };
  }
  throw new Error(`Library snippet not found: ${id}`);
}

export function saveLibraryItem(
  { id, kind, name, description = "", tags = [], params = {}, code },
  { userDir = USER_LIB_DIR } = {}
) {
  if (!code || !String(code).trim()) throw new Error("saveLibraryItem requires non-empty code");
  if (!["expression", "jsx"].includes(kind)) {
    throw new Error("saveLibraryItem kind must be 'expression' or 'jsx'");
  }
  const safeId = sanitizeId(id || name);
  fs.mkdirSync(userDir, { recursive: true });
  const record = {
    id: safeId,
    kind,
    name: String(name || safeId),
    description: String(description || ""),
    tags: Array.isArray(tags) ? tags : [],
    params: params || {},
    code: String(code),
    updatedAt: new Date().toISOString()
  };
  const outPath = path.join(userDir, `${safeId}.json`);
  fs.writeFileSync(outPath, JSON.stringify(record, null, 2), "utf8");
  return { ...record, source: "user", path: outPath };
}

export function removeLibraryItem(id, { userDir = USER_LIB_DIR } = {}) {
  const safeId = sanitizeId(id);
  const userPath = path.join(userDir, `${safeId}.json`);
  if (!fs.existsSync(userPath)) {
    throw new Error(`User snippet not found (bundled snippets cannot be deleted): ${id}`);
  }
  fs.unlinkSync(userPath);
  return { removed: safeId };
}

export function renderSnippetCode(item, paramValues = {}) {
  let rendered = String(item.code || "");
  const schema = item.params || {};
  const keys = new Set([...Object.keys(schema), ...Object.keys(paramValues || {})]);
  for (const k of keys) {
    const val = paramValues[k] !== undefined ? paramValues[k] : schema[k]?.default;
    if (val === undefined) continue;
    rendered = rendered.split(`{{${k}}}`).join(String(val));
  }
  return rendered;
}
