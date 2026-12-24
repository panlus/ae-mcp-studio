// Internal Windows x64 builds. Only the runtime and locked dependencies can come from a ZIP.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { requiredCep } from "./installer/maintain.cjs";

const repo = fileURLToPath(new URL("../", import.meta.url));
const system = path.join(process.env.SystemRoot || "C:\\Windows", "System32");
if (process.platform !== "win32" || process.arch !== "x64") throw Error("Build on Windows x64");
const ps = path.join(system, "WindowsPowerShell/v1.0/powershell.exe");
const compiler = [process.env.ISCC, ...[path.join(process.env.LOCALAPPDATA, "Programs"),
  process.env["ProgramFiles(x86)"], process.env.ProgramFiles].filter(Boolean)
  .map(d => path.join(d, "Inno Setup 6/ISCC.exe"))].find(p => p && fs.existsSync(p));
if (!compiler) throw Error("Install official Inno Setup 6 or set ISCC to its full path");
const run = (bin, args, opts = {}) => execFileSync(bin, args, {
  cwd: repo, windowsHide: true, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], ...opts
});
const sha = file => createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const bundleName = "AE-MCP-Studio-win-x64-check.zip";
const cache = path.join(repo, "tmp/01B-3", bundleName);
const pinned = "1535891c8d637714a6f281ca6e890810ec6dd5662bb765dc6bed5fc3f9337af8";
const cached = fs.existsSync(cache);
if (cached && sha(cache) !== pinned) throw Error("Unrecognized 01B-3 ZIP. Refusing to use it.");
for (const rel of requiredCep) {
  if (!fs.lstatSync(path.join(repo,rel), {throwIfNoEntry:false})?.isFile())
    throw Error("Missing required CEP module: " + rel);
}
const version = JSON.parse(fs.readFileSync(path.join(repo, "package.json"))).version;
if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error("Unexpected version");
const base = path.join(repo, "tmp/02A-1");
fs.mkdirSync(base, { recursive: true });
const build = fs.mkdtempSync(path.join(base, "internal-"));
const app = path.join(build, "payload");
fs.mkdirSync(app);
console.log("Internal validation only:", build);
const env = { ...process.env, STAGE: app, COMPILER: compiler };
for (const key of Object.keys(env)) if (/^NODE_(OPTIONS|PATH|V8_COVERAGE|COMPILE_CACHE)$/i.test(key)) delete env[key];
// Never search tmp for arbitrary archives. On a clean clone only consume the result
// of this invocation of the maintainer build (pinned Node and npm ci in a new tree).
const fresh = path.join(build, "from-lock");
const dependencySource = cached ? "verified-01B-3" : "npm-ci";
console.log("Dependencies:", dependencySource);
if (!cached) {
  run(process.execPath, [path.join(repo, "scripts/build-win-runtime.mjs"), fresh], {env, stdio:"inherit"});
}
const zip = cached ? cache : path.join(fresh, bundleName);
const digest = cached ? pinned : sha(zip);
run(ps, ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", String.raw`
$ErrorActionPreference='Stop'
$env:PSModulePath="$PSHOME\Modules"
$sig=Get-AuthenticodeSignature -LiteralPath $env:COMPILER
if ($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notmatch 'CN=(Pyrsys B\.V\.|Jordan Russell)(,|$)'){throw 'Verify official ISCC signature'}
Add-Type -AssemblyName System.IO.Compression.FileSystem
$z=[IO.Compression.ZipFile]::OpenRead($env:BUNDLE)
try {
  if ((Get-FileHash -LiteralPath $env:BUNDLE -Algorithm SHA256).Hash -ne $env:DIGEST) { throw 'ZIP changed' }
  foreach($e in $z.Entries){
    $n=$e.FullName.Replace('\','/')
    if($n -notmatch '^AE MCP Studio/(node_modules/.+|runtime/(node\.exe|LICENSE)|package-lock\.json)$'){continue}
    $rel=$Matches[1]
    if($rel.Contains(':') -or $rel.Split('/') -contains '..'){throw 'Invalid archive path'}
    $file=Join-Path $env:STAGE $rel
    [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($file))
    [IO.Compression.ZipFileExtensions]::ExtractToFile($e,$file,$false)
  }
} finally { $z.Dispose() }
`], { env: { ...env, BUNDLE: zip, DIGEST: digest } });
const node = path.join(app, "runtime/node.exe");
if (sha(node) !== "b3094d0b49f9ad602262a9921551737bb97637c05dd357a06ae98188d7290aa3" ||
    sha(path.join(app,"runtime/LICENSE")) !== "4573185d56580da2b890ba34a85a409257640f1c5632eade4300137266194d18" ||
    sha(path.join(app, "package-lock.json")) !== sha(path.join(repo, "package-lock.json"))) {
  throw Error("Pinned runtime or dependency lock has changed. Revalidate the dependency bundle first.");
}
const git = (...args) => run("git.exe", args).trimEnd();
const tracked = git("ls-files", "-z", "--", "server", "platform", "cep/jsx", "library/bundled", "skills/ae-mcp-studio").split("\0");
const sources = ["package.json", "LICENSE", "THIRD_PARTY_NOTICES.md", "cep/index.html", "cep/panel.js",
  ...requiredCep,
  "cep/library-ui.js", "cep/legacy.cjs", "cep/user-data.cjs", "cep/CSXS/manifest.xml", "cep/jsx/vendor/json2.js",
  "scripts/migrate-user-data.mjs", "scripts/verify-win-runtime.mjs", "scripts/installer/maintain.cjs",
  ...tracked.filter(f => /^(?:(?:server(?:\/(?:tools|services))?|platform)\/[\w-]+\.mjs|cep\/jsx\/[\w-]+\.jsx|library\/bundled\/[\w-]+\.json|skills\/ae-mcp-studio\/(?:SKILL|references\/[\w-]+)\.md)$/.test(f))];
console.log("Required CEP modules:", requiredCep.join(", "));
for (const rel of sources) {
  const file = path.join(repo, rel);
  if (!fs.lstatSync(file).isFile() || fs.realpathSync.native(file).toLowerCase() !== file.toLowerCase())
    throw Error("Expected a regular source file: " + rel);
  const dst = path.join(app, rel);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(file, dst, fs.constants.COPYFILE_EXCL);
}
const pkg = p => JSON.parse(fs.readFileSync(path.join(app, p)));
if (JSON.stringify(pkg("package.json").dependencies) !== JSON.stringify(pkg("package-lock.json").packages[""].dependencies))
  throw Error("Source dependencies do not match lock");
for (const [name,action] of [["检测安装","check"],["导入旧版数据","migrate"]]) {
  fs.writeFileSync(path.join(app,name+".cmd"),[
    "@echo off","setlocal EnableExtensions DisableDelayedExpansion","chcp 65001 >nul",
    'set "NODE_PATH="','set "NODE_OPTIONS="','set "AE_STUDIO_LEGACY_DIR=%~1"',
    'if not exist "%~dp0runtime\\node.exe" (echo 缺少运行环境，请重新运行安装包修复。 / Bundled runtime missing; re-run the installer to repair.& pause & exit /b 1)',
    '"%~dp0runtime\\node.exe" --no-global-search-paths "%~dp0scripts\\installer\\maintain.cjs" '+action+' "%~dp0." -',
    'set "result=%errorlevel%"',
    ...(action === "check" ? ['if not "%result%"=="0" echo 请核对上述失败项、内置 Node 与程序文件，必要时修复安装。 / Check the failure above, bundled Node and program files. Repair if needed.'] : []),
    "pause","exit /b %result%",""
  ].join("\r\n"));
}
const files = {};
function catalog(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir,e.name);
    if (e.isDirectory()) catalog(f);
    else if (e.isFile()) files[path.relative(app,f).replaceAll("\\","/")] = sha(f);
    else throw Error("Unexpected staging link " + f);
  }
}
catalog(app);
const wizard = path.join(repo, "scripts/installer/windows.iss");
const wizardZh = path.join(repo, "scripts/installer/zh-CN.isl");
const wizardDigest = () => createHash("sha256").update(sha(wizard)).update(sha(wizardZh)).digest("hex");
const wizardHash = wizardDigest();
const buildId = "02A-1-" + createHash("sha256").update(wizardHash).update(JSON.stringify(files)).digest("hex").slice(0,12);
const manifest = { product: "ae-mcp-studio:internal:win-x64", version, buildId, files };
const catalogFile = path.join(app, "install-manifest.json");
fs.writeFileSync(catalogFile, JSON.stringify(manifest), { flag:"wx" });
const report = JSON.parse(run(node, ["--no-global-search-paths", path.join(app,"scripts/verify-win-runtime.mjs"), "--json"],
  { env: { ...env, PATH: system + ";" + path.join(system,"WindowsPowerShell/v1.0") }, cwd: system }));
if (!report.ok || report.checks.length !== 6) throw Error("Bundle verification failed");
console.log(report.checks.join("\n"));
for (const [rel,hash] of Object.entries(files)) if (sha(path.join(app,rel)) !== hash) throw Error("Staging changed: "+rel);
for (const rel of sources) {
  if (sha(path.join(repo,rel)) !== files[rel]) throw Error("Source changed during build: " + rel);
}
for (const f of fs.readdirSync(app, { recursive:true, withFileTypes:true })) {
  const rel = path.relative(app, path.join(f.parentPath || f.path, f.name)).replaceAll("\\","/");
  if (!f.isDirectory() && rel !== "install-manifest.json" && !Object.hasOwn(files,rel))
    throw Error("Unexpected staging file: " + rel);
}
if (wizardDigest() !== wizardHash) throw Error("Wizard changed during build");
const name = "AE-MCP-Studio-" + version + "-win-x64";
const exe = path.join(build,name+".exe");
run(compiler, ["/Q", "/O"+build, "/F"+name, "/DStage="+app, "/DVersion="+version, "/DBuildId="+buildId,
  "/DNodeHash="+files["runtime/node.exe"], "/DHelperHash="+files["scripts/installer/maintain.cjs"],
  wizard], { stdio:"inherit" });
// Keep the legacy receipt key for existing verification tools.
const receipt = { version, buildId, sourceBase:git("rev-parse","HEAD"), optional:requiredCep,
  dependencySource, bundle:digest, lock:files["package-lock.json"],
  manifest:sha(catalogFile), count:Object.keys(files).length, report, wizardHash, compiler:sha(compiler), exe, sha256:sha(exe) };
fs.writeFileSync(path.join(build,"build.json"),JSON.stringify(receipt,null,2)+"\n");
console.log(buildId, receipt.count, "files\n", exe, "\nSHA256:", receipt.sha256);
