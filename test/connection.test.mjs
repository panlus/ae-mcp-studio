import { tempRoot, permitNode } from "./support/isolation.mjs";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import test from "node:test";
import connection from "../cep/connection.cjs";

const nodeName = process.platform === "win32" ? "node.exe" : "node";
function fixture() {
  const dir = fs.mkdtempSync(path.join(tempRoot, "安装 目录 (A) #"));
  const put = (rel, content = "") => {
    const target = path.join(dir, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
    return target;
  };
  put("cep/CSXS/manifest.xml", '<ExtensionManifest ExtensionBundleId="com.aemcp.studio" ExtensionBundleVersion="0.4.0"/>');
  put("package.json", JSON.stringify({ name: "ae-mcp-studio", version: "0.4.0" }));
  const entry = put("server/index.mjs");
  return { dir, entry, put };
}

test("installer and CEP panel emit identical stdio settings without bridge details", () => {
  const { dir, entry, put } = fixture();
  const command = put("runtime/" + nodeName);
  const link = path.join(dir, "cep");
  const result = connection.createConnection(dir);
  assert.deepEqual(connection.createConnection(link), result);
  assert.equal(result.kind, "bundled");
  assert.deepEqual(JSON.parse(result.json), { mcpServers: {
    "ae-studio": { command, args: ["--no-global-search-paths", entry] }
  } });
  assert.ok(result.prompt.endsWith(result.json));
  assert.match(result.prompt, /备份.*恢复/);
  assert.match(result.prompt, /ae_status/);
  assert.doesNotMatch(result.prompt, /token|127\.0\.0\.1|bridge\.json/i);
  const en = connection.createConnection(link, { lang: "en" });
  assert.equal(en.json, result.json);
  assert.match(en.prompt, /Back up.*restore/);
});

test("a linked CEP extension resolves to its real installation root", t => {
  const { dir } = fixture();
  const link = path.join(tempRoot, "com.aemcp.studio");
  try { fs.symlinkSync(path.join(dir, "cep"), link, process.platform === "win32" ? "junction" : "dir"); }
  catch (error) {
    if (error.code === "EPERM") return t.skip("Link creation is restricted on this host");
    throw error;
  }
  assert.equal(connection.resolveInstallation(link, { env: {} }).root, dir);
});

test("source settings resolve PATH, worktree metadata and client-side fallback without using the host process", () => {
  const { dir, entry, put } = fixture();
  const node = put("bin/" + nodeName);
  const zip = connection.resolveInstallation(dir, { env: { PATH: path.dirname(node) } });
  assert.deepEqual(zip, { root: dir, kind: "zip", command: node, entry, args: [entry] });
  put(".git", "gitdir: elsewhere");
  const git = connection.createConnection(path.join(dir, "cep"), { env: { PATH: "." } });
  assert.equal(git.kind, "git");
  assert.equal(git.command, "node");
  assert.match(git.prompt, /20\.9\.0/);
});

test("a missing runtime, unrelated package, mismatched versions or a panel alone never produce launch settings", () => {
  const { dir, entry, put } = fixture();
  put("install-manifest.json", "{}");
  assert.throws(() => connection.createConnection(dir), /内置 Node/);
  put("runtime/LICENSE");
  assert.throws(() => connection.createConnection(dir), /内置 Node/);
  put("runtime/" + nodeName);
  put("package.json", '{"name":"other","version":"0.4.0"}');
  assert.throws(() => connection.createConnection(dir), /版本/);
  put("package.json", '{"name":"ae-mcp-studio","version":"0.3.2"}');
  assert.throws(() => connection.createConnection(dir), /版本/);
  put("package.json", '{"name":"ae-mcp-studio","version":"0.4.0"}');
  fs.unlinkSync(entry);
  assert.throws(() => connection.createConnection(dir), /index\.mjs/);
  fs.unlinkSync(path.join(dir, "package.json"));
  assert.throws(() => connection.createConnection(path.join(dir, "cep")), /完整/);
});

test("CLI emits exact UTF-8 configuration or instructions with no log text", async () => {
  const { dir } = fixture();
  const script = fileURLToPath(new URL("../cep/connection.cjs", import.meta.url));
  const expected = connection.createConnection(dir, { lang: "en", env: {} });
  for (const flag of ["--json", "--en"]) {
    const args = [script, dir, flag];
    permitNode(args);
    const child = spawn(process.execPath, args, { env: { PATH: "" }, windowsHide: true, timeout: 10000 });
    let stdout = "", stderr = "";
    child.stdout.setEncoding("utf8").on("data", chunk => { stdout += chunk; });
    child.stderr.setEncoding("utf8").on("data", chunk => { stderr += chunk; });
    const code = await new Promise((resolve, reject) => {
      child.once("close", resolve);
      child.once("error", reject);
    });
    assert.equal(code, 0, stderr);
    assert.equal(stderr, "");
    assert.equal(stdout, flag === "--json" ? expected.json : expected.prompt);
  }
});
