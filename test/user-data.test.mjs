import { repoRoot, tempRoot, permitNode } from "./support/isolation.mjs";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import assert from "node:assert/strict";
import test from "node:test";
import data from "../cep/user-data.cjs";
import legacy from "../cep/legacy.cjs";
import { getLibraryItem, listLibrary, removeLibraryItem, saveLibraryItem } from "../server/services/library.mjs";

const record = (id, code = "value + 10") => ({ id, code, name: id, kind: "expression", tags: [] });
function fixture() {
  const dir = fs.mkdtempSync(path.join(tempRoot, "旧 安装-"));
  const old = path.join(dir, "library", "user");
  fs.mkdirSync(old, { recursive: true });
  const dest = data.paths({ APPDATA: path.join(dir, "Roaming"), LOCALAPPDATA: path.join(dir, "Local") }, "win32");
  return { dir, old, dest, lib: { userDir: dest.snippets } };
}

test("0.3.2 detection distinguishes tagged, later source and CEP-only installations without git", () => {
  const { dir, old } = fixture();
  const put = (name, value) => {
    const file = path.join(dir, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, value);
  };
  put("cep/CSXS/manifest.xml", '<ExtensionManifest ExtensionBundleId="com.aemcp.studio" ExtensionBundleVersion="0.3.2">');
  put("cep/index.html", '<script src="./lib/CSInterface.js"></script>');
  put("cep/panel.js", "var cs = new CSInterface();");
  assert.equal(legacy.inspectInstallation(path.join(dir, "cep")).complete, false);
  put("server/index.mjs", "");
  put("package.json", JSON.stringify({ name: "ae-mcp-studio", version: "0.3.2" }));
  assert.equal(legacy.inspectInstallation(dir).variant, "legacy-cep");
  put("cep/index.html", '<script src="./panel.js"></script>');
  put("cep/panel.js", "window.__adobe_cep__.getSystemPath('extension')");
  const info = legacy.inspectInstallation(path.join(dir, "cep"));
  assert.equal(info.variant, "native-cep");
  assert.equal(info.legacy, old);
  put("package.json", JSON.stringify({ name: "unrelated", version: "0.3.2" }));
  assert.throws(() => legacy.inspectInstallation(dir));
});

test("read-only inventory, exact Unicode IDs, offline roots, cache separation and deletion after migration", () => {
  const { old, dest, dir, lib } = fixture();
  const roots = { added: [{ label: "离线镜头", path: path.join(dir, "离线硬盘") }], removed: [path.join(dir, "旧素材")] };
  const ids = ["expr", "expr-镜头", "expr-镜头-v2"];
  for (const id of ids) data.saveSnippet(old, record(id, id));
  data.writeRecord(path.join(old, "asset-roots.json"), roots);
  fs.writeFileSync(path.join(old, "asset-index.json"), "discardable stale cache");
  const snapshot = () => fs.readdirSync(old).map(file => fs.readFileSync(path.join(old, file)));
  const original = snapshot();
  assert.equal(legacy.migrate(old, dest).state, "ready");
  assert.ok(!fs.existsSync(dest.base));
  const migrated = legacy.migrate(old, dest, true);
  assert.equal(migrated.snippets, 3);
  assert.equal(migrated.skippedIndex, true);
  assert.deepEqual(data.readRoots(dest.roots), roots);
  assert.equal(fs.existsSync(dest.index), false);
  assert.ok(dest.index.startsWith(path.join(dir, "Local")));
  assert.ok(dest.snippets.startsWith(path.join(dir, "Roaming")));
  assert.notEqual(path.dirname(dest.roots), dest.snippets);
  for (const id of ids) assert.equal(getLibraryItem(id, lib).code, id);
  removeLibraryItem("expr-镜头", lib);
  assert.equal(legacy.migrate(old, dest, true).state, "already-imported");
  assert.throws(() => getLibraryItem("expr-镜头", lib));
  assert.equal(getLibraryItem("expr", lib).code, "expr");
  assert.deepEqual(snapshot(), original);
});

test("migration preflights the entire batch and can resume after an incomplete import", () => {
  const { old, dest, lib } = fixture();
  data.saveSnippet(old, record("a"));
  data.saveSnippet(old, record("z", "old"));
  data.saveSnippet(dest.snippets, record("z", "current"));
  assert.equal(legacy.migrate(old, dest).state, "conflict");
  assert.throws(() => legacy.migrate(old, dest, true), /未覆盖/);
  assert.equal(getLibraryItem("z", lib).code, "current");
  assert.throws(() => getLibraryItem("a", lib));
  data.saveSnippet(dest.snippets, record("z", "old"));
  data.writeRecord(path.join(old, "asset-roots.json"), record("asset-roots"));
  assert.throws(() => legacy.migrate(old, dest, true), /asset-roots/);
  assert.ok(!fs.existsSync(dest.roots));
  fs.unlinkSync(path.join(old, "asset-roots.json"));
  data.writeRecord(path.join(old, "asset-index.json"), record("asset-index"));
  assert.throws(() => legacy.migrate(old, dest, true), /asset-index/);
  assert.throws(() => getLibraryItem("a", lib));
  data.writeRecord(path.join(old, "asset-index.json"), { indexedAt: "today", items: [{ id: "foo" }] });
  const done = legacy.migrate(old, dest, true);
  assert.equal(done.unchanged, 1);
  assert.equal(done.state, "imported");
  assert.equal(getLibraryItem("a", lib).code, "value + 10");
});

test("reserved IDs and mismatched records cannot be overwritten, resolved or deleted", () => {
  const { old } = fixture(), lib = { userDir: old };
  for (const id of ["asset-roots", "asset-index", "ASSET-ROOTS", "../expr", "con", "NUL.txt", "x:y"]) {
    assert.throws(() => saveLibraryItem(record(id), lib));
    assert.throws(() => getLibraryItem(id, lib));
    assert.throws(() => removeLibraryItem(id, lib));
  }
  assert.throws(() => saveLibraryItem({ ...record("expr"), id: "" }, lib));
  const bad = path.join(old, "expr.json");
  data.writeRecord(bad, record("../asset-roots"));
  for (const op of [getLibraryItem, removeLibraryItem]) assert.throws(() => op("expr", lib));
  assert.throws(() => saveLibraryItem(record("expr"), lib));
  assert.equal(listLibrary({ source: "user" }, lib).count, 0);
  const id = "expr-inertial-bounce";
  saveLibraryItem(record(id, "override"), lib);
  assert.equal(getLibraryItem(id, lib).code, "override");
  removeLibraryItem(id, lib);
  assert.equal(getLibraryItem(id, lib).source, "bundled");
});

test("CEP capture, server lookup and CEP delete address the same Chinese snippet", () => {
  const { dest, lib } = fixture();
  saveLibraryItem(record("expr"), lib);
  const elements = new Map(), panelRoot = path.join(repoRoot, "cep");
  const element = () => ({
    value: "", style: {}, handlers: {}, appendChild() {}, querySelectorAll: () => [],
    addEventListener(name, fn) { this.handlers[name] = fn; }
  });
  const get = id => { if (!elements.has(id)) elements.set(id, element()); return elements.get(id); };
  const toasts = [];
  vm.runInNewContext(fs.readFileSync(path.join(panelRoot, "library-ui.js"), "utf8"), {
    window: { addEventListener() {}, AEMCP_PANEL: { realExtRoot:panelRoot, showToast(msg) { toasts.push(msg); } } },
    document: { getElementById:get, querySelectorAll:() => [], createElement:element },
    require(name) {
      if (name === "fs") return fs;
      if (name === "path") return path;
      assert.equal(name, path.join(panelRoot, "user-data.cjs"));
      return { ...data, current:() => dest, paths:() => dest };
    }
  });
  get("capName").value = "镜头 变化";
  get("capCode").value = "time * 10";
  get("btnCapSave").handlers.click();
  assert.equal(getLibraryItem("expr-镜头-变化", lib).code, "time * 10");
  get("capCode").value = "collision";
  get("btnCapSave").handlers.click();
  assert.match(toasts.at(-1), /already exists/);
  assert.equal(getLibraryItem("expr-镜头-变化", lib).code, "time * 10");
  get("btnInspDelete").handlers.click();
  assert.throws(() => getLibraryItem("expr-镜头-变化", lib));
  assert.equal(getLibraryItem("expr", lib).id, "expr");
  for (const [name, id] of [["效果 v1.", "expr-效果-v1"], ["con", "expr-con"], ["asset-roots", "expr-asset-roots"], ["长".repeat(178), "expr-" + "长".repeat(175)]]) {
    get("capName").value = name;
    get("capCode").value = "value + 20";
    get("btnCapSave").handlers.click();
    assert.equal(getLibraryItem(id, lib).name, name);
  }
});

test("an unrelated old JSON file cannot disable personal snippets, built-ins or current asset roots", () => {
  const { dir, old, dest, lib } = fixture();
  fs.mkdirSync(path.join(dir, "server"));
  fs.writeFileSync(path.join(dir, "server", "index.mjs"), "");
  fs.writeFileSync(path.join(dir, "package.json"), "{}");
  data.saveSnippet(old, record("expr-good"));
  data.saveSnippet(dest.snippets, record("expr-现有"));
  data.writeRecord(dest.roots, { added: [{ path: dir }] });
  const bad = path.join(old, "backup-notes.json");
  fs.writeFileSync(bad, "{}");
  const profile = data.prepare(path.join(dir, "cep"), dest);
  assert.match(profile.migrationWarning, /backup-notes\.json/);
  assert.equal(getLibraryItem("expr-inertial-bounce", lib).source, "bundled");
  assert.equal(getLibraryItem("expr-现有", lib).source, "user");
  saveLibraryItem(record("expr-新增"), lib);
  assert.equal(listLibrary({ source: "user" }, lib).count, 2);
  assert.deepEqual(data.readRoots(profile.roots).removed, []);
  removeLibraryItem("expr-新增", lib);
  assert.ok(fs.existsSync(bad));
  assert.ok(!fs.existsSync(path.join(dest.base, "imports")));
  fs.unlinkSync(bad);
  assert.equal(legacy.migrate(old, dest, true).state, "imported");
  assert.equal(getLibraryItem("expr-good", lib).source, "user");
});

test("a second import picks up only new files, without restoring deleted or replacing edited snippets", () => {
  const { old, lib, dest } = fixture();
  for (const id of ["expr-old", "expr-edited"]) data.saveSnippet(old, record(id));
  assert.equal(legacy.migrate(old, dest, true).written, 2);
  removeLibraryItem("expr-old", lib);
  saveLibraryItem(record("expr-edited", "value + 20"), lib);
  data.saveSnippet(old, record("expr-追加"));
  const preview = legacy.migrate(old, dest);
  assert.equal(preview.state, "ready");
  assert.equal(preview.snippets, 1);
  assert.throws(() => getLibraryItem("expr-追加", lib));
  assert.equal(legacy.migrate(old, dest, true).written, 1);
  assert.equal(getLibraryItem("expr-追加", lib).source, "user");
  assert.equal(getLibraryItem("expr-edited", lib).code, "value + 20");
  assert.throws(() => getLibraryItem("expr-old", lib));
  assert.equal(legacy.migrate(old, dest).state, "already-imported");
});

test("0.3.1 with BOM, embedded folder, cache-only alternate and ambiguous legacy directories", () => {
  const { dir, old } = fixture();
  const cep = path.join(dir, "cep");
  const embedded = path.join(cep, "library", "user");
  for (const sub of ["cep/CSXS", "cep/library/user", "server"]) fs.mkdirSync(path.join(dir, sub), { recursive: true });
  fs.writeFileSync(path.join(cep, "CSXS", "manifest.xml"), '<ExtensionManifest ExtensionBundleId="com.aemcp.studio" ExtensionBundleVersion="0.3.1">');
  fs.writeFileSync(path.join(cep, "index.html"), "lib/CSInterface.js");
  fs.writeFileSync(path.join(cep, "panel.js"), "new CSInterface()");
  fs.writeFileSync(path.join(dir, "package.json"), '\uFEFF{"name":"ae-mcp-studio","version":"0.3.1"}');
  fs.writeFileSync(path.join(dir, "server/index.mjs"), "");
  data.saveSnippet(old, record("expr-旧"));
  assert.equal(legacy.inspectInstallation(cep).legacy, old);
  data.writeRecord(path.join(embedded, "asset-index.json"), { indexedAt: "today", rootsScanned: [], items: [] });
  assert.equal(legacy.userDirectory(cep), old);
  data.saveSnippet(embedded, record("expr-另一个"));
  assert.throws(() => legacy.inspectInstallation(dir), /两份/);
  data.removeSnippet(old, "expr-旧");
  assert.equal(legacy.inspectInstallation(dir).legacy, embedded);
  assert.equal(legacy.userDirectory(cep), embedded);
});

test("legacy trailing dots, omitted root fields and JSON key order migrate without rewriting originals", () => {
  const { dir, old, lib, dest } = fixture();
  const filename = path.join(old, "expr-v1..json");
  data.writeRecord(filename, record("expr-v1."));
  const entry = { path: dir, label: "画面" };
  data.writeRecord(path.join(old, "asset-roots.json"), { added: [entry] });
  data.writeRecord(dest.roots, { removed: [], added: [{ label: "画面", path: dir }] });
  assert.equal(legacy.migrate(old, dest, true).unchanged, 1);
  assert.equal(getLibraryItem("expr-v1", lib).name, "expr-v1.");
  assert.equal(JSON.parse(fs.readFileSync(filename, "utf8")).id, "expr-v1.");
  assert.throws(() => removeLibraryItem("expr-v1.", lib));
  assert.equal(data.snippetId("...效果 v1.", true), "效果-v1");
});

test("normalization collisions and disguised snippets named asset-index.json stay visible as conflicts", () => {
  const { old, dest } = fixture();
  data.writeRecord(path.join(old, "asset-index.json"), { name: "笔记".repeat(400), ...record("asset-index") });
  data.writeRecord(path.join(old, "expr-test..json"), record("expr-test."));
  data.saveSnippet(old, record("expr-test"));
  const check = legacy.migrate(old, dest);
  assert.equal(check.state, "conflict");
  assert.equal(check.conflicts.length, 2);
  assert.ok(!fs.existsSync(dest.snippets));
  data.writeRecord(path.join(old, "asset-roots.json"), { note: "not a roots file" });
  assert.equal(legacy.migrate(old, dest).conflicts.length, 3);
});

test("case differences on a Windows volume agree across list, get and remove", { skip: process.platform !== "win32" }, () => {
  const { lib } = fixture();
  data.writeRecord(path.join(lib.userDir, "Expr-Case.JSON"), record("expr-case"));
  assert.equal(listLibrary({ source: "user" }, lib).items[0].id, "expr-case");
  assert.equal(getLibraryItem("expr-case", lib).source, "user");
  removeLibraryItem("expr-case", lib);
  assert.equal(listLibrary({ source: "user" }, lib).count, 0);
});

test("interruption after the first write reports progress, retains both originals and resumes", () => {
  const { old, dest } = fixture();
  for (const id of ["expr-a", "expr-b"]) data.saveSnippet(old, record(id));
  const write = data.writeRecord;
  try {
    data.writeRecord = (file, ...args) => {
      if (file.endsWith("expr-b.json")) throw new Error("disk full");
      return write(file, ...args);
    };
    assert.throws(() => legacy.migrate(old, dest, true), e => e.written === 1 && /disk full/.test(e.message));
  } finally { data.writeRecord = write; }
  assert.equal(fs.readdirSync(old).length, 2);
  assert.ok(!fs.existsSync(path.join(dest.base, "imports")));
  const next = legacy.migrate(old, dest, true);
  assert.equal(next.written, 1);
  assert.equal(next.unchanged, 1);
});

test("a busy Windows rename is retried, and a persistent error leaves the previous record", () => {
  const { dest } = fixture();
  data.writeRecord(dest.roots, { added: [] });
  const rename = fs.renameSync;
  let calls = 0;
  try {
    fs.renameSync = (...args) => {
      calls++;
      if (calls === 1 && process.platform === "win32") throw Object.assign(new Error("busy"), { code: "EBUSY" });
      return rename(...args);
    };
    data.writeRecord(dest.roots, { removed: [] });
    assert.equal(calls, process.platform === "win32" ? 2 : 1);
    fs.renameSync = () => { throw new Error("read only"); };
    assert.throws(() => data.writeRecord(dest.roots, { broken: true }), /read only/);
  } finally { fs.renameSync = rename; }
  assert.deepEqual(JSON.parse(fs.readFileSync(dest.roots, "utf8")), { removed: [] });
  assert.deepEqual(fs.readdirSync(path.dirname(dest.roots)), ["asset-roots.json"]);
});

test("migration CLI --en reports pure English errors for mismatched snippet IDs and invalid asset paths while keeping originals intact", async () => {
  const { dir, old, dest } = fixture();
  const put = (rel, value) => {
    const file = path.join(dir, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, value);
  };
  put("cep/CSXS/manifest.xml", '<ExtensionManifest ExtensionBundleId="com.aemcp.studio" ExtensionBundleVersion="0.3.2">');
  put("cep/index.html", '<script src="./panel.js"></script>');
  put("cep/panel.js", "window.__adobe_cep__.getSystemPath('extension')");
  put("server/index.mjs", "");
  put("package.json", JSON.stringify({ name: "ae-mcp-studio", version: "0.3.2" }));

  // 1. Mismatched snippet ID vs filename
  const badSnippetFile = path.join(old, "wrong-name.json");
  data.writeRecord(badSnippetFile, record("other-id", "value + 1"));
  // 2. Illegal non-absolute asset root path
  const badRootsFile = path.join(old, "asset-roots.json");
  data.writeRecord(badRootsFile, { added: [{ label: "Relative", path: "relative/assets" }], removed: [] });
  // 3. One valid snippet that must also stay untouched because conflict aborts the whole batch
  data.saveSnippet(old, record("expr-valid", "time * 5"));

  const beforeFiles = fs.readdirSync(old).sort();
  const beforeBytes = beforeFiles.map(f => fs.readFileSync(path.join(old, f)));

  const env = {
    ...process.env,
    APPDATA: path.join(dir, "Roaming"),
    LOCALAPPDATA: path.join(dir, "Local")
  };
  delete env.AE_STUDIO_LANG;

  const runCli = args => new Promise((resolve, reject) => {
    permitNode(args);
    const child = spawn(process.execPath, args, { env, windowsHide: true });
    let stdout = "", stderr = "";
    child.stdout.on("data", chunk => { stdout += chunk; });
    child.stderr.on("data", chunk => { stderr += chunk; });
    child.on("error", reject);
    child.on("close", code => resolve({ code, stdout, stderr }));
  });

  const stripDir = text => String(text).split(dir).join("<LEGACY_DIR>");

  // Run real migration CLI with --en (text output)
  const textRun = await runCli([path.join(repoRoot, "scripts", "migrate-user-data.mjs"), "--en", dir]);
  assert.equal(textRun.code, 2);
  const combined = textRun.stdout + "\n" + textRun.stderr;
  assert.doesNotMatch(stripDir(combined), /[\u4e00-\u9fff]/, "CLI --en output leaked Chinese: " + combined);
  assert.match(combined, /Snippet content or filename mismatch/i);
  assert.match(combined, /Invalid asset roots format/i);

  // Run real migration CLI with --en --json
  const jsonRun = await runCli([path.join(repoRoot, "scripts", "migrate-user-data.mjs"), "--en", "--json", dir]);
  assert.equal(jsonRun.code, 2);
  const parsed = JSON.parse(jsonRun.stdout);
  assert.equal(parsed.state, "conflict");
  assert.equal(parsed.conflicts.length, 2);
  for (const c of parsed.conflicts) {
    assert.doesNotMatch(stripDir(c.reason), /[\u4e00-\u9fff]/, "JSON conflict reason leaked Chinese: " + c.reason);
  }

  // Verify originals are byte-for-byte intact and nothing was written to destination
  const afterFiles = fs.readdirSync(old).sort();
  assert.deepEqual(afterFiles, beforeFiles);
  assert.deepEqual(afterFiles.map(f => fs.readFileSync(path.join(old, f))), beforeBytes);
  assert.equal(fs.existsSync(dest.snippets), false);
  assert.equal(fs.existsSync(dest.roots), false);

  // Verify data.prepare(..., { lang: "en" }) also emits pure English migrationWarning
  const profile = data.prepare(path.join(dir, "cep"), { ...dest }, { lang: "en" });
  assert.ok(profile.migrationWarning);
  assert.doesNotMatch(stripDir(profile.migrationWarning), /[\u4e00-\u9fff]/);
  assert.match(profile.migrationWarning, /Migration aborted; originals untouched/i);
});
