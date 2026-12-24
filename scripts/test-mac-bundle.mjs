// Run from a mounted image on macOS. No writes to Adobe preferences or real CEP paths.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import assert from "node:assert/strict";

assert.equal(process.platform, "darwin");
assert.equal(process.arch, "arm64");
const bundle = fs.realpathSync(process.argv[2]);
const root = path.join(bundle, "Contents/Resources/studio");
const require = createRequire(import.meta.url);
const { manager, preferences } = require(path.join(root, "scripts/installer/mac-maintain.cjs"));
const prefix = "com.aemcp.studio.test." + randomUUID() + ".";
const prefs = preferences(prefix);
const home = fs.mkdtempSync(path.join(os.tmpdir(), "课堂 (Studio) "));
const options = { home, prefs, en:true };
const first = manager(options);
const cep = path.join(home, "Library/Application Support/Adobe/CEP/extensions/com.aemcp.studio");
const app = path.join(home,"Applications/AE MCP Studio.app");
const installedRoot = path.join(app,"Contents/Resources/studio");
const code = file => execFileSync("/usr/bin/codesign", ["--verify","--strict",file], {stdio:"inherit"});
function launch(file) {
  const raw = execFileSync(path.join(file, "Contents/MacOS/studio"), ["--verify"], {encoding:"utf8",timeout:60000});
  const report = JSON.parse(raw);
  assert(report.ok && report.checks.length === 7 && report.toolCount === 27);
  console.log("Native launcher passed all seven checks at", file);
}
try {
  code(bundle);
  launch(bundle);
  assert.equal(first.installed(),false);
  prefs.set("11",{type:"integer",value:"0"});
  first.install();
  code(app);
  launch(app);
  assert.equal(fs.realpathSync(cep),fs.realpathSync(path.join(installedRoot,"cep")));
  assert(first.prompt().includes(path.join(fs.realpathSync(installedRoot),"runtime/node")));
  assert.equal(prefs.get("11").value,"1");
  const name = path.join(installedRoot, "server/index.mjs");
  fs.unlinkSync(name);
  assert.throws(()=>first.check(),/index.mjs/);
  first.install();
  code(app);
  const copy = require(path.join(installedRoot, "scripts/installer/mac-maintain.cjs")).manager(options);
  assert(copy.sameApp);
  copy.check();
  const before = path.join(home, "Library/Application Support/ae-mcp-studio/snippets/保留.json");
  fs.mkdirSync(path.dirname(before), { recursive:true });
  fs.writeFileSync(before,"{}");
  copy.uninstall();
  assert(!fs.lstatSync(cep, {throwIfNoEntry:false}));
  assert(!fs.existsSync(app));
  assert(!first.installed());
  assert.equal(fs.readFileSync(before,"utf8"),"{}");
  assert.equal(prefs.get("10"),null);
  assert.deepEqual(prefs.get("11"),{type:"integer",value:"0"});
  console.log("Mounted image: installation, signature, repair, runtime checks, links, preferences, uninstall and data retention passed.");
} finally {
  for (const k of ["10", "11", "12"]) {
    try { execFileSync("/usr/bin/defaults", ["delete",prefix+k], {stdio:"ignore"}); } catch {}
  }
  fs.rmSync(home, {recursive:true,force:true});
}
