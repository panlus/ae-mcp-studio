// Maintainer build only. The resulting Windows directory does not run npm or git.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";

const source = fileURLToPath(new URL("../", import.meta.url));
const version = "24.16.0";
const nodeSha = "b3094d0b49f9ad602262a9921551737bb97637c05dd357a06ae98188d7290aa3";
const licenseSha = "4573185d56580da2b890ba34a85a409257640f1c5632eade4300137266194d18";
const hash = file => createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const output = path.resolve(process.argv[2] || "tmp/windows-x64");
const app = path.join(output, "AE MCP Studio");
const zip = path.join(output, "AE-MCP-Studio-win-x64-check.zip");
const system = path.join(process.env.SystemRoot || "C:\\Windows", "System32");
const node = path.join(app, "runtime/node.exe");
// Keep the maintainer's network/cache settings, not injected Node or npm build options.
const buildEnv = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
  !/^(?:NODE_OPTIONS|NODE_PATH|NODE_ENV)$/i.test(name) &&
  (!/^npm_config_/i.test(name) || /^npm_config_(?:registry|cache|cafile|proxy|https_proxy|noproxy)$/i.test(name))));
const run = (bin, args, extraEnv = {}) => execFileSync(bin, args,
  { cwd: app, stdio: "inherit", windowsHide: true, env: { ...buildEnv, ...extraEnv } });

if (process.platform !== "win32" || process.arch !== "x64" || !process.env.npm_execpath) {
  throw new Error("Use npm run build:win-runtime on Windows x64.");
}
// Never clean or install over an existing application or an in-use output.
if (fs.existsSync(app) || fs.existsSync(zip)) throw new Error("Choose a new build directory: " + output);
fs.mkdirSync(output, { recursive: true });
fs.mkdirSync(app);
fs.mkdirSync(path.join(app, "runtime"));
function fetchPinned(url, file, digest, localFile) {
  if (localFile) fs.copyFileSync(path.resolve(localFile), file, fs.constants.COPYFILE_EXCL);
  else run(path.join(system, "curl.exe"), ["-fsSL", "--retry", "2", "--max-time", "180", url, "-o", file]);
  if (hash(file) !== digest) throw new Error("SHA-256 mismatch: " + file);
}

// Distribution files only. Never copy the checkout, the local CEP SDK or user data.
function copy(rel) {
  const input = path.join(source, rel);
  if (!fs.lstatSync(input).isFile()) throw new Error("Expected a regular file: " + rel);
  const file = path.join(app, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.copyFileSync(input, file, fs.constants.COPYFILE_EXCL);
}
copy("package.json");
copy("package-lock.json");
if (hash(process.execPath) === nodeSha) fs.copyFileSync(process.execPath, node);
else fetchPinned("https://nodejs.org/dist/v" + version + "/win-x64/node.exe", node, nodeSha);
fetchPinned("https://raw.githubusercontent.com/nodejs/node/v" + version + "/LICENSE",
  path.join(app, "runtime/LICENSE"), licenseSha, process.env.AE_STUDIO_NODE_LICENSE);
const lock = JSON.parse(fs.readFileSync(path.join(app, "package-lock.json")));
if (lock.lockfileVersion !== 3 || !lock.packages?.[""]) throw Error("Expected npm lockfile v3");
for (const [name, entry] of Object.entries(lock.packages)) {
  if (!name) continue;
  if (entry.link || !entry.resolved?.startsWith("https://registry.npmjs.org/") ||
      !/^sha512-[A-Za-z0-9+/]{86}==$/.test(entry.integrity)) {
    throw Error("Expected a locked npm tarball with SHA-512 integrity: " + name);
  }
}
run(process.execPath, [process.env.npm_execpath, "ci", "--os=win32", "--cpu=x64", "--omit=dev", "--include=prod", "--include=optional",
  "--ignore-scripts", "--no-bin-links", "--no-audit", "--no-fund"]);

// The installer supplies its own source allowlist and verification step.
if (process.argv[3] === "--dependencies-only") process.exit(0);

for (const name of ["LICENSE", "THIRD_PARTY_NOTICES.md",
  "third-party/Windows-x64.md", "third-party/LGPL-3.0.txt", "third-party/MPL-1.1.txt", "third-party/Native-notices.txt",
  "cep/index.html", "cep/panel.js", "cep/library-ui.js", "cep/user-data.cjs", "cep/legacy.cjs",
  "cep/connection.cjs", "cep/updates.cjs", "cep/studio-actions.js",
  "cep/CSXS/manifest.xml", "cep/jsx/vendor/json2.js", "scripts/verify-win-runtime.mjs",
  "scripts/migrate-user-data.mjs", "skills/ae-mcp-studio/SKILL.md"]) copy(name);
function copyMatching(dir, ext, recursive = false) {
  for (const entry of fs.readdirSync(path.join(source, dir), { withFileTypes: true })) {
    const rel = dir + "/" + entry.name;
    if (entry.isFile() && entry.name.endsWith(ext)) copy(rel);
    if (recursive && entry.isDirectory() && !/^(?:\.|node_modules$|tests?$)/i.test(entry.name)) {
      copyMatching(rel, ext, true);
    }
  }
}
copyMatching("server/tools", ".mjs", true);
copyMatching("server/services", ".mjs", true);
for (const [dir, ext] of Object.entries({ server: ".mjs", platform: ".mjs", "cep/jsx": ".jsx",
  "library/bundled": ".json", "skills/ae-mcp-studio/references": ".md" })) copyMatching(dir, ext);

function launcher(name, command, setup = []) {
  const lines = [
    "@echo off", "setlocal EnableExtensions DisableDelayedExpansion", "chcp 65001 >nul",
    'set "NODE_OPTIONS="', 'set "NODE_PATH="', ...setup,
    'if not exist "%~dp0runtime\\node.exe" (',
    "  echo 缺少内置运行环境。请完整解压 Windows x64 验证包。 / Bundled runtime missing; extract the full Windows x64 archive.", "  pause", "  exit /b 1", ")",
    '"%~dp0runtime\\node.exe" --no-global-search-paths "%~dp0scripts\\' + command,
    'set "result=%errorlevel%"', "pause", "exit /b %result%", ""
  ];
  fs.writeFileSync(path.join(app, name + ".cmd"), lines.join("\r\n"));
}
launcher("01 检测独立运行", 'verify-win-runtime.mjs"');
launcher("02 检测 AE 连接", 'verify-win-runtime.mjs" --ae');
// Passing a trailing backslash inside a quoted argv value can escape its closing quote.
launcher("03 导入旧版数据", 'migrate-user-data.mjs" --ask', ['set "AE_STUDIO_LEGACY_DIR=%~1"']);
fs.copyFileSync(path.join(source, "scripts/windows-check.txt"), path.join(app, "请先阅读.txt"));

run(node, ["--no-global-search-paths", path.join(app, "scripts/verify-win-runtime.mjs")]);
// Some Windows tar versions encode Chinese entry names using the machine's ANSI code page.
run(path.join(system, "WindowsPowerShell/v1.0/powershell.exe"), [
  "-NoProfile", "-NonInteractive", "-Command",
  "$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; " +
  "[IO.Compression.ZipFile]::CreateFromDirectory($env:AE_BUILD_APP,$env:AE_BUILD_ZIP,[IO.Compression.CompressionLevel]::Optimal,$true,[Text.Encoding]::UTF8)"
], { AE_BUILD_APP: app, AE_BUILD_ZIP: zip });
console.log("Windows x64:", zip, "\nSHA-256:", hash(zip));
