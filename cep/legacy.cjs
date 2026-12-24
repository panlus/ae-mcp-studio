"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { isDeepStrictEqual } = require("util");
const data = require("./user-data.cjs");

// The tag and later source builds have the same version and bundle ID.
// A downloaded tag may not have Adobe's CSInterface.js yet.
function inspectInstallation(input) {
  const selected = fs.realpathSync(input);
  const cep = fs.existsSync(path.join(selected, "CSXS", "manifest.xml")) ? selected : path.join(selected, "cep");
  const root = path.dirname(cep);
  const read = name => fs.readFileSync(path.join(cep, name), "utf8");
  const manifest = read("CSXS/manifest.xml");
  if (!/ExtensionBundleId="com\.aemcp\.studio"/.test(manifest)) throw new Error("不是 AE MCP Studio 扩展");
  const html = read("index.html");
  const panel = read("panel.js");
  const version = (manifest.match(/ExtensionBundleVersion="([^"]+)"/) || [])[1];
  const complete = fs.existsSync(path.join(root, "server", "index.mjs")) && fs.existsSync(path.join(root, "package.json"));
  if (complete) {
    const pkg = data.readRecord(path.join(root, "package.json"));
    if (pkg.name !== "ae-mcp-studio" || pkg.version !== version) throw new Error("面板与服务端版本不一致，请核对目录。");
  } else if (selected !== cep) {
    throw new Error("缺少服务端入口或 package.json，请核对旧安装。");
  }
  if (!version || !/^\d+\.\d+\.\d+$/.test(version)) throw new Error("请检查面板版本号。");
  let variant;
  if (["0.3.1", "0.3.2"].includes(version) && html.includes("lib/CSInterface.js") && /new\s+CSInterface\(/.test(panel)) variant = "legacy-cep";
  else if (panel.includes("window.__adobe_cep__") && !html.includes("lib/CSInterface.js")) {
    variant = complete && fs.existsSync(path.join(root, "runtime", "node.exe")) ? "bundled-node" : "native-cep";
  } else throw new Error("不能识别这份面板，未迁移。");
  return { variant, version, complete, legacy: userDirectory(cep, complete) };
}

// The same selection rules apply to both in-place upgrades and the drag-and-drop tool.
function userDirectory(cep, complete) {
  const root = path.dirname(cep);
  const embedded = path.join(cep, "library", "user");
  const adjacent = path.join(root, "library", "user");
  if (complete === undefined) {
    complete = fs.existsSync(path.join(root, "server", "index.mjs")) && fs.existsSync(path.join(root, "package.json"));
  }
  if (!complete || !fs.existsSync(adjacent)) return embedded;
  if (!fs.existsSync(embedded)) return adjacent;
  const hasData = dir => fs.readdirSync(dir).some(name => /\.json$/i.test(name) &&
    (name.toLowerCase() !== "asset-index.json" || isSnippetIndex(path.join(dir, name))));
  if (!hasData(embedded)) return adjacent;
  if (!hasData(adjacent)) return embedded;
  throw new Error("旧安装有两份用户数据，请核对 library/user 与 cep/library/user 后重试。");
}

function isSnippetIndex(file) {
  const stat = fs.lstatSync(file);
  if (!stat.isFile()) throw new Error("索引不是普通文件，请核对原件");
  // Normal asset indexes can be many megabytes. Recognize the writer's header first.
  const fd = fs.openSync(file, "r");
  const head = Buffer.alloc(1024);
  let header;
  try { header = head.toString("utf8", 0, fs.readSync(fd, head, 0, head.length, 0)); }
  finally { fs.closeSync(fd); }
  if (/^\s*\{\s*"indexedAt"\s*:[^,]+,\s*"rootsScanned"\s*:\s*\[/.test(header)) return false;
  if (stat.size > 2 * 1024 * 1024) throw new Error("大型文件不符合旧版索引格式，请核对原件");
  let value;
  try { value = JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "")); }
  catch (e) { if (e instanceof SyntaxError) return /"(?:kind|code)"\s*:/.test(header); throw e; }
  return !!value && (typeof value.code === "string" || ["jsx", "expression"].includes(value.kind));
}

function migrate(legacy, destination, apply = false) {
  const result = { state: "empty", snippets: 0, roots: false, skippedIndex: false, unchanged: 0, conflicts: [] };
  if (!fs.existsSync(legacy)) return result;
  const dir = fs.realpathSync(legacy);
  const key = crypto.createHash("sha256").update(process.platform === "win32" ? dir.toLowerCase() : dir).digest("hex");
  const receipt = path.join(destination.base, "imports", key + ".json");
  const previous = fs.existsSync(receipt) ? data.readRecord(receipt) : null;
  // A 01B-1 test receipt only recorded a count. Never guess which files were deleted.
  if (previous && !Array.isArray(previous.files)) {
    if (Number.isInteger(previous.count) && previous.importedAt) return { ...result, state: "already-imported", oldReceipt: true };
    throw new Error("无法读取旧版导入记录，请核对 " + receipt);
  }
  const done = new Set(previous ? previous.files : []);
  const imported = new Set(done);
  const files = fs.readdirSync(dir).filter(f => /\.json$/i.test(f)).sort();
  const plan = [], seen = new Set();
  for (const name of files) {
    const src = path.join(dir, name);
    const filename = name.normalize("NFC").toLowerCase();
    if (imported.has(filename)) continue;
    try {
      if (filename === "asset-index.json") {
        if (isSnippetIndex(src)) throw new Error("疑似片段与索引重名，请核对原件并更改片段 ID 和文件名");
        result.skippedIndex = true;
        continue;
      }
      const roots = filename === "asset-roots.json";
      const value = roots ? data.readRoots(src) : data.readSnippet(src, true);
      const file = roots ? destination.roots : path.join(destination.snippets, value.id + ".json");
      if (roots) result.roots = true;
      else result.snippets++;
      if (seen.has(file)) throw new Error("两个旧文件会使用同一个目标名称，请先改名");
      seen.add(file);
      if (fs.existsSync(file)) {
        const existing = roots ? data.readRoots(file) : data.readSnippet(file);
        if (!isDeepStrictEqual(value, existing)) throw new Error("与已有数据不同，未覆盖");
        result.unchanged++;
      } else plan.push({ file, value });
      done.add(filename);
    } catch (error) { result.conflicts.push({ name, reason: error.message }); }
  }
  if (result.conflicts.length) {
    if (apply) throw new Error("迁移中止，原件未改动。请核对 " + result.conflicts.map(c => c.name + " / " + c.reason).join(", "));
    return { ...result, state: "conflict" };
  }
  if (!seen.size) return { ...result, state: previous ? "already-imported" : "empty" };
  if (!apply) return { ...result, state: "ready" };

  // Only acknowledge a complete batch. An interrupted import can be retried
  // because identical copies are accepted and different records never overwritten.
  result.written = 0;
  try {
    for (const entry of plan) {
      try { data.writeRecord(entry.file, entry.value, true); }
      catch (error) { if (error.code !== "EEXIST") throw error; }
      const stored = entry.file === destination.roots ? data.readRoots(entry.file) : data.readSnippet(entry.file);
      if (!isDeepStrictEqual(stored, entry.value)) throw new Error("目标已改变，请核对后重试：" + entry.file);
      result.written++;
    }
    data.writeRecord(receipt, { importedAt: new Date().toISOString(), count: done.size, files: Array.from(done) });
  } catch (cause) {
    const error = new Error("本轮已回读确认 " + result.written + " 份。原件已保留，解决问题后重新运行可继续导入。" + cause.message);
    error.written = result.written;
    throw error;
  }
  return { ...result, state: "imported" };
}

module.exports = { inspectInstallation, userDirectory, migrate };
