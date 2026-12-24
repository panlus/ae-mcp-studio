// Shared by CEP's embedded Node and the external MCP server. No npm dependencies.
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");

function paths(env = process.env, platform = process.platform) {
  let data, cache;
  if (platform === "win32") {
    const profile = () => env.USERPROFILE || os.homedir();
    data = env.APPDATA || path.join(profile(), "AppData", "Roaming");
    cache = env.LOCALAPPDATA || path.join(profile(), "AppData", "Local");
  } else if (platform === "darwin") {
    data = path.join(os.homedir(), "Library", "Application Support");
    cache = path.join(os.homedir(), "Library", "Caches");
  } else {
    data = env.XDG_DATA_HOME || path.join(os.homedir(), ".local", "share");
    cache = env.XDG_CACHE_HOME || path.join(os.homedir(), ".cache");
  }
  if (!path.isAbsolute(data) || !path.isAbsolute(cache)) throw new Error("User directories must be absolute");
  const base = path.join(data, "ae-mcp-studio");
  return {
    base,
    snippets: path.join(base, "snippets"),
    roots: path.join(base, "settings", "asset-roots.json"),
    index: path.join(cache, "ae-mcp-studio", "cache", "asset-index.json")
  };
}

function useEn(options) {
  if (options && options.lang) return options.lang === "en";
  return /^en\b/i.test(String(process.env.AE_STUDIO_LANG || ""));
}
const msg = (en, zhText, enText) => (en ? enText : zhText);

// Never turn an explicit lookup or deletion into a lossy slug (expr-镜头 vs expr).
function snippetId(raw, fromName = false, prefix = "", options = {}) {
  const en = useEn(options);
  let id = String(raw || "").trim().normalize("NFC").toLowerCase();
  if (fromName) {
    const body = id.replace(/[^\p{L}\p{M}\p{N}._-]+/gu, "-").replace(/^[-.]+|[-.]+$/g, "");
    // Keep the display name intact. Derived IDs are create-only, even after truncation.
    id = body ? (prefix + body).slice(0, 180).replace(/[\uD800-\uDBFF]$/, "").replace(/[-.]+$/, "") : "";
  }
  if (!id || id.length > 180 || !/^[\p{L}\p{M}\p{N}._-]+$/u.test(id) || /[.]$/.test(id) ||
      /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/.test(id) ||
      /^asset-(?:roots|index)(?:\.json)?$/.test(id)) {
    throw new Error(msg(en,
      "片段 ID 无效或已保留，请改用文字、数字、短横线或下划线。Invalid or reserved snippet ID: " + id,
      "Invalid or reserved snippet ID. Use letters, digits, hyphens, or underscores: " + id));
  }
  return id;
}

function readRecord(file) {
  if (!fs.lstatSync(file).isFile()) throw new Error("Expected a regular data file: " + file);
  return JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
}

function readSnippet(file, legacy = false, options = {}) {
  const en = useEn(options);
  const item = readRecord(file);
  const id = item && typeof item.id === "string" ? item.id.normalize("NFC") : "";
  let name = path.basename(file).normalize("NFC");
  if (process.platform === "win32") name = name.toLowerCase();
  if (!id || name !== id + ".json" || !["jsx", "expression"].includes(item.kind) ||
      typeof item.code !== "string" || !item.code.trim() ||
      (item.tags !== undefined && !Array.isArray(item.tags))) {
    throw new Error(msg(en,
      "片段内容或文件名不匹配，原件已保留。Check snippet: " + file,
      "Snippet content or filename mismatch; original preserved. Check snippet: " + file));
  }
  // Earlier builds allowed trailing dots in an ID, before the .json suffix.
  const key = legacy ? id.replace(/\.+$/, "") : id;
  if (snippetId(key, false, "", options) !== key) {
    throw new Error(msg(en, "请检查片段 ID：" + id, "Invalid snippet ID; original preserved: " + id));
  }
  item.id = key;
  return item;
}

function readRoots(file, options = {}) {
  const en = useEn(options);
  const value = readRecord(file);
  if (value && typeof value === "object" && !Array.isArray(value)) {
    if (Array.isArray(value.added) && value.removed === undefined) value.removed = [];
    if (Array.isArray(value.removed) && value.added === undefined) value.added = [];
  }
  const isPath = p => typeof p === "string" && path.isAbsolute(p);
  if (!value || !Array.isArray(value.added) || !Array.isArray(value.removed) ||
      !value.added.every(entry => entry && isPath(entry.path)) || !value.removed.every(isPath)) {
    throw new Error(msg(en,
      "素材来源格式错误，未覆盖原文件。Check asset roots: " + file,
      "Invalid asset roots format; original file untouched. Check asset roots: " + file));
  }
  return value;
}

function retryBusy(operation) {
  for (let n = 0; ; n++) {
    try { return operation(); }
    catch (error) {
      if (process.platform !== "win32" || n >= 3 || !["EPERM", "EBUSY", "EACCES"].includes(error.code)) throw error;
      // CEP can forbid waits on the UI thread. Never spin there.
      try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 15 * (n + 1)); }
      catch (_) { throw error; }
    }
  }
}

function writeRecord(file, value, exclusive = false) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + "." + require("crypto").randomBytes(8).toString("hex") + ".tmp";
  const fd = fs.openSync(tmp, "wx");
  try {
    try { fs.writeFileSync(fd, JSON.stringify(value, null, 2)); }
    finally { fs.closeSync(fd); }
    if (exclusive) {
      try { retryBusy(() => fs.linkSync(tmp, file)); }
      catch (error) {
        if (!["ENOTSUP", "EPERM", "EXDEV", "ENOSYS"].includes(error.code)) throw error;
        fs.copyFileSync(tmp, file, fs.constants.COPYFILE_EXCL);
      }
    } else retryBusy(() => fs.renameSync(tmp, file));
  } finally {
    if (fs.existsSync(tmp)) retryBusy(() => fs.unlinkSync(tmp));
  }
}

function saveSnippet(dir, record, createOnly = false, options = {}) {
  const en = useEn(options);
  const id = snippetId(record.id, false, "", options);
  if (record.id !== id || !["jsx", "expression"].includes(record.kind) || typeof record.code !== "string" || !record.code.trim()) {
    throw new Error("Invalid snippet record: " + id);
  }
  const file = path.join(dir, id + ".json");
  const exists = fs.existsSync(file);
  if (exists) {
    readSnippet(file, false, options);
    if (createOnly) {
      throw new Error(msg(en,
        "同名片段已存在，请更换名称。Snippet already exists: " + id,
        "Snippet already exists; choose a different name: " + id));
    }
  }
  writeRecord(file, record, !exists);
  return file;
}

function removeSnippet(dir, raw, options = {}) {
  const file = path.join(dir, snippetId(raw, false, "", options) + ".json");
  readSnippet(file, false, options);
  fs.unlinkSync(file);
}

function bundledDir(cepRoot) {
  const parent = path.resolve(cepRoot, "..", "library", "bundled");
  return fs.existsSync(parent) ? parent : path.join(cepRoot, "library", "bundled");
}

// Migration is optional. A damaged old file must never disable the current profile.
function prepare(cepRoot, dest, options = {}) {
  const en = useEn(options);
  delete dest.migrationWarning;
  try {
    const old = require("./legacy.cjs");
    const legacy = old.userDirectory(cepRoot, undefined, options);
    if (fs.existsSync(legacy)) old.migrate(legacy, dest, true, options);
  } catch (error) {
    dest.migrationWarning = msg(en,
      "旧数据导入未完成，当前个人库仍可用。请核对旧目录后重新导入或重启面板和服务。" + error.message,
      "Legacy data import did not finish; your current library is still usable. Check the legacy directory and re-import or restart the panel and server. " + error.message);
  }
  return dest;
}

let prepared;
function current() {
  if (!prepared) prepared = prepare(__dirname, paths());
  return prepared;
}

function withWarning(result) {
  return prepared && prepared.migrationWarning ? { ...result, migrationWarning: prepared.migrationWarning } : result;
}

module.exports = { paths, prepare, current, withWarning, readRecord, bundledDir, snippetId, readSnippet, readRoots, writeRecord, saveSnippet, removeSnippet };
