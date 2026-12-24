import fs from "node:fs";
import path from "node:path";
import data from "../../cep/user-data.cjs";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const BUNDLED_DIR = path.join(REPO_ROOT, "library", "bundled");
function readSnippetsFromDir(dir, source) {
  if (!fs.existsSync(dir)) return [];
  const files = fs.readdirSync(dir).filter((f) => /\.json$/i.test(f) && !["asset-roots.json", "asset-index.json"].includes(f.toLowerCase()));
  const out = [];
  for (const f of files) {
    try {
      const parsed = data.readSnippet(path.join(dir, f));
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
  { bundledDir = BUNDLED_DIR, userDir } = {}
) {
  const bundled = source === "user" ? [] : readSnippetsFromDir(bundledDir, "bundled");
  const user = source === "bundled" ? [] : readSnippetsFromDir(userDir || data.current().snippets, "user");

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

export function getLibraryItem(id, { bundledDir = BUNDLED_DIR, userDir = data.current().snippets } = {}) {
  const safeId = data.snippetId(id);
  const userPath = path.join(userDir, `${safeId}.json`);
  if (fs.existsSync(userPath)) {
    return { ...data.readSnippet(userPath), source: "user" };
  }
  const bundledPath = path.join(bundledDir, `${safeId}.json`);
  if (fs.existsSync(bundledPath)) {
    return { ...data.readSnippet(bundledPath), source: "bundled" };
  }
  throw new Error(`Library snippet not found: ${id}`);
}

export function saveLibraryItem(
  { id, kind, name, description = "", tags = [], params = {}, code },
  { userDir = data.current().snippets } = {}
) {
  if (!code || !String(code).trim()) throw new Error("saveLibraryItem requires non-empty code");
  if (!["expression", "jsx"].includes(kind)) {
    throw new Error("saveLibraryItem kind must be 'expression' or 'jsx'");
  }
  const safeId = data.snippetId(id === undefined ? name : id, id === undefined);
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
  const outPath = data.saveSnippet(userDir, record, id === undefined);
  return { ...record, source: "user", path: outPath };
}

export function removeLibraryItem(id, { userDir = data.current().snippets } = {}) {
  const safeId = data.snippetId(id);
  const userPath = path.join(userDir, `${safeId}.json`);
  if (!fs.existsSync(userPath)) {
    throw new Error(`User snippet not found (bundled snippets cannot be deleted): ${id}`);
  }
  data.removeSnippet(userDir, safeId);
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
