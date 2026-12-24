// WP-00 test-only boundaries. This is an accidental-I/O guard, not a security sandbox.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import childProcess from "node:child_process";
import { fileURLToPath } from "node:url";
import { syncBuiltinESMExports } from "node:module";
import { after } from "node:test";
import assert from "node:assert/strict";

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const original = Object.fromEntries(Object.entries(fs).filter(([, v]) => typeof v === "function"));
const tempBase = path.join(repoRoot, "test", ".tmp");
const inheritedParent = process.env.WP00_PARENT_TEMP;
if (inheritedParent && (!path.resolve(inheritedParent).startsWith(tempBase + path.sep + "wp00-") || !original.existsSync(inheritedParent))) throw new Error("Invalid owned child temp root");
const parent = inheritedParent ? path.resolve(inheritedParent) : tempBase;
original.mkdirSync(parent, { recursive: true });
export const tempRoot = original.mkdtempSync(path.join(parent, "wp00-"));
const denied = [];
const ports = new Set();
const nodeCommands = new Set();
const nodeCopies = new Map();
export const ioCounts = { reads: 0, writes: 0, connections: 0, children: 0, expectedDenials: 0 };
const inside = (p, root) => p === root || p.startsWith(root + path.sep);
function reject(kind) {
  denied.push(kind);
  throw new Error(`WP00_ISOLATION_DENIED: ${kind}`);
}
function checked(value, write = false) {
  if (typeof value === "number") return; // already-open descriptor
  const p = path.resolve(value instanceof URL ? fileURLToPath(value) : String(value));
  // SDK cross-spawn checks the explicitly authorized Node executable on Windows.
  if (!write && p.toLowerCase() === process.execPath.toLowerCase()) { ioCounts.reads++; return; }
  if (write ? !inside(p, tempRoot) : (!inside(p, repoRoot) || inside(p, path.join(repoRoot, "library", "user")) || inside(p, path.join(repoRoot, ".git")))) {
    reject(write ? "filesystem write outside owned root" : "filesystem read outside fixtures/source");
  }
  // Existing symlinks must not allow a source/fixture read to escape the repository.
  if (original.existsSync(p)) {
    const real = original.realpathSync(p);
    if (!inside(real, write ? tempRoot : repoRoot)) reject("symlink escape");
  }
  ioCounts[write ? "writes" : "reads"]++;
}
for (const name of ["readFileSync", "readdirSync", "existsSync", "statSync", "lstatSync", "accessSync", "realpathSync", "readFile", "readdir", "stat", "lstat", "access", "createReadStream"]) {
  fs[name] = function (p, ...args) { checked(p); return original[name](p, ...args); };
}
for (const name of ["writeFileSync", "appendFileSync", "mkdirSync", "mkdtempSync", "rmSync", "rmdirSync", "unlinkSync", "writeFile", "appendFile", "mkdir", "rm", "unlink", "createWriteStream"]) {
  fs[name] = function (p, ...args) { checked(p, true); return original[name](p, ...args); };
}
for (const name of ["copyFileSync", "copyFile", "renameSync", "rename"]) {
  fs[name] = function (src, dst, ...args) { checked(src, name.startsWith("rename")); checked(dst, true); return original[name](src, dst, ...args); };
}
for (const name of ["openSync", "open"]) {
  fs[name] = function (p, flags, ...args) {
    checked(p, typeof flags === "number" ? flags !== 0 : /[wa+]/.test(flags));
    return original[name](p, flags, ...args);
  };
}
for (const name of ["readFile", "readdir", "stat", "lstat", "access", "realpath", "writeFile", "mkdir", "rm", "unlink", "open"]) {
  const fn = fs.promises[name].bind(fs.promises);
  fs.promises[name] = async (p, ...args) => {
    checked(p, ["writeFile", "mkdir", "rm", "unlink"].includes(name) || (name === "open" && /[wa+]/.test(args[0])));
    return fn(p, ...args);
  };
}
os.tmpdir = () => tempRoot;
os.homedir = () => reject("real user home discovery");
const listen = net.Server.prototype.listen;
net.Server.prototype.listen = function (port, host, ...args) {
  if (port !== 0 || host !== "127.0.0.1") reject("listener must use owned ephemeral loopback");
  this.once("listening", () => ports.add(this.address().port));
  this.once("close", () => ports.delete(this.__wp00Port));
  this.once("listening", () => { this.__wp00Port = this.address().port; });
  return listen.call(this, port, host, ...args);
};
const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const first = Array.isArray(args[0]) ? args[0][0] : args[0];
  const options = typeof first === "object" ? first : { port: first, host: args[1] };
  if (options.path || options.host !== "127.0.0.1" || !ports.has(Number(options.port))) reject("connection outside owned loopback");
  ioCounts.connections++;
  return connect.apply(this, args);
};
const fetchImpl = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
  if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" || !ports.has(Number(url.port))) reject("fetch outside owned loopback");
  return fetchImpl(input, init);
};
for (const name of ["spawn", "spawnSync", "exec", "execSync", "execFile", "execFileSync", "fork"]) {
  const fn = childProcess[name];
  childProcess[name] = function (command, args, ...rest) {
    if (name !== "spawn") reject("unapproved child process");
    if (command === process.execPath) {
      if (!nodeCommands.has(JSON.stringify(args))) reject("unapproved child process");
    } else {
      if (!nodeCopies.has(command) || nodeCopies.get(command) !== JSON.stringify(args)) reject("unapproved child process");
      checked(command,true);
      if (!fs.readFileSync(command).equals(fs.readFileSync(process.execPath))) reject("unexpected Node binary");
      nodeCopies.delete(command);
    }
    ioCounts.children++;
    return fn.call(this, command, args, ...rest);
  };
}
syncBuiltinESMExports();
export function permitNode(args) { nodeCommands.add(JSON.stringify(args)); }
export function permitNodeCopy(file,args) {
  checked(file,true);
  nodeCopies.set(file,JSON.stringify(args));
}
export function expectDenied(fn) {
  const before = denied.length;
  assert.throws(fn, /WP00_ISOLATION_DENIED/);
  assert.equal(denied.length, before + 1);
  denied.pop();
  ioCounts.expectedDenials++;
}
export function isolationState() { return { ...ioCounts, unexpectedDenials: denied.length, listeners: ports.size }; }
after((t) => {
  assert.deepEqual(denied, [], "No swallowed isolation violations");
  assert.equal(ports.size, 0, "All owned listeners must close");
  t.diagnostic(`WP00_RESOURCE ${JSON.stringify({ ...isolationState(), peakRssKiB: process.resourceUsage().maxRSS, tempRootOwned: true })}`);
});
process.on("exit", () => {
  if (denied.length || ports.size) {
    process.stderr.write(`WP00_EXIT_VIOLATION ${JSON.stringify({ denied, listeners: ports.size })}\n`);
    process.exitCode = 1;
  }
  original.rmSync(tempRoot, { recursive: true, force: true });
  if (!inheritedParent) {
    try { original.rmdirSync(parent); } catch (err) { if (!["ENOTEMPTY", "ENOENT", "EEXIST"].includes(err.code)) { process.stderr.write(`WP00_CLEANUP_ERROR ${err.code}\n`); process.exitCode = 1; } }
  }
});
