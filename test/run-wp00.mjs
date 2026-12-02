// Deliberately outside *.test.mjs: orchestration may spawn only the fixed test manifest.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "test/fixtures/wp00-suite.json"), "utf8"));
const requested = process.argv.find(v => v.startsWith("--layer="))?.slice(8) || "all";
const outArg = process.argv.find(v => v.startsWith("--out="))?.slice(6);
const layers = requested === "all" ? Object.keys(manifest) : [requested];
if (layers.some(layer => !manifest[layer])) throw new Error("Unknown WP-00 layer");
const output = outArg ? path.resolve(root, outArg) : null;
if (output && !output.startsWith(path.join(root, "docs/planning/implementation/WP-00") + path.sep)) throw new Error("Evidence output must stay in WP-00 implementation directory");
if (output && fs.existsSync(output)) throw new Error("Evidence directory already exists; choose a new run name");
if (output) fs.mkdirSync(output, { recursive: true });
const sha = p => createHash("sha256").update(fs.readFileSync(p)).digest("hex");
function sourceFiles(dir) {
  return fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap(ent => {
    const p = `${dir}/${ent.name}`;
    if (ent.name === ".tmp") return [];
    return ent.isDirectory() ? sourceFiles(p) : [{ path: p, sha256: sha(path.join(root, p)) }];
  });
}
const report = { startedAt: new Date().toISOString(), command: [process.execPath, "test/run-wp00.mjs", ...process.argv.slice(2)],
  environment: { node: process.version, os: os.type(), release: os.release(), arch: process.arch, cpu: os.cpus()[0]?.model, sdk: JSON.parse(fs.readFileSync(path.join(root, "node_modules/@modelcontextprotocol/sdk/package.json"))).version, sharp: JSON.parse(fs.readFileSync(path.join(root, "node_modules/sharp/package.json"))).version },
  sourceHashes: [...sourceFiles("test"), ...sourceFiles("server"), ...sourceFiles("cep/jsx"), { path: "cep/panel.js", sha256: sha(path.join(root, "cep/panel.js")) }, { path: "package-lock.json", sha256: sha(path.join(root, "package-lock.json")) }],
  aeExecuted: false, externalMediaProcesses: 0, realClipboard: false, userLibrary: false, layers: [] };
let failed = false;
for (const layer of layers) {
  const spec = manifest[layer];
  // Keep each layer in the owned child itself so timeout cannot orphan test workers.
  const args = ["--max-old-space-size=512", "--test", "--experimental-test-isolation=none", "--test-concurrency=1", "--test-reporter=tap", ...spec.files.map(file => `test/${file}`)];
  // Synthetic performance baseline: 61.8s including 30 guarded 10k-file scans.
  // Allow setup/cleanup headroom only for this layer; keep workload assertions.
  const start = performance.now();
  const child = spawnSync(process.execPath, args, { cwd: root, encoding: "utf8", timeout: layer === "performance" ? 120000 : 45000, windowsHide: true, maxBuffer: 8 * 1024 * 1024 });
  const stdout = child.stdout || "", stderr = child.stderr || "";
  const count = name => Number(stdout.match(new RegExp(`^# ${name} (\\d+)$`, "m"))?.[1] ?? -1);
  const known = [...stdout.matchAll(/^not ok .*\[([^\]]+)\].*# TODO expected known failure:/gm)].map(m => m[1]).sort();
  const unexpected = !!child.error || child.signal != null || child.status !== 0 || count("tests") <= 0 || count("fail") !== 0 || count("cancelled") !== 0 || count("todo") !== spec.knownFailures.length || JSON.stringify(known) !== JSON.stringify([...spec.knownFailures].sort());
  const result = { layer, command: [process.execPath, ...args], exitCode: child.status, signal: child.signal, error: child.error?.code || null, elapsedMs: performance.now() - start, tests: count("tests"), passed: count("pass"), failed: count("fail"), cancelled: count("cancelled"), skipped: count("skipped"), knownFailures: known, gatePassed: !unexpected,
    resources: [...stdout.matchAll(/WP00_RESOURCE (\{.*\})/g)].map(m => JSON.parse(m[1])),
    measurements: [...stdout.matchAll(/WP00_PERF (\{.*\})/g)].map(m => JSON.parse(m[1])) };
  report.layers.push(result);
  if (output) { fs.writeFileSync(path.join(output, `${layer}.tap`), stdout); fs.writeFileSync(path.join(output, `${layer}.stderr.txt`), stderr); }
  console.log(JSON.stringify({ layer, exitCode: result.exitCode, tests: result.tests, passed: result.passed, failed: result.failed, skipped: result.skipped, knownFailures: known.length, gatePassed: result.gatePassed }));
  if (unexpected) { failed = true; if (!output) process.stderr.write(stdout + stderr); break; }
}
const tempParent = path.join(root, "test/.tmp");
report.residualTempEntries = fs.existsSync(tempParent) ? fs.readdirSync(tempParent) : [];
if (report.residualTempEntries.length) failed = true;
report.completedAt = new Date().toISOString();
report.exitCode = failed ? 1 : 0;
if (output) fs.writeFileSync(path.join(output, "run.json"), JSON.stringify(report, null, 2) + "\n");
process.exitCode = report.exitCode;
