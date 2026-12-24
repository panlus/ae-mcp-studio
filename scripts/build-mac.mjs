// npm run build:mac [-- output]. Build an Apple silicon disk image on macOS,
// or an executable .app ZIP with POSIX modes for offline staging on Windows.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { verifyFiles } from "./installer/mac-maintain.cjs";

const repo = fileURLToPath(new URL("../", import.meta.url));
const native = process.platform === "darwin" && process.arch === "arm64";
if ((!native && process.platform !== "win32") || !process.env.npm_execpath) {
  throw Error("Use npm run build:mac on an Apple silicon Mac or Windows for cross-staging.");
}
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) =>
  !/^NODE_(OPTIONS|PATH|ENV|V8_COVERAGE|COMPILE_CACHE)$/i.test(k) &&
  (!/^npm_config_/i.test(k) || /^npm_config_(registry|cache|cafile|proxy|https_proxy|noproxy)$/i.test(k))));
const run = (cmd, args, cwd = repo) => execFileSync(cmd, args, { cwd, encoding: "utf8", env, windowsHide: true, stdio: "inherit" });
const hash = file => createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const pkg = JSON.parse(fs.readFileSync(path.join(repo, "package.json")));
const version = pkg.version;
const base = "AE-MCP-Studio-" + version + "-mac-arm64";
const output = path.resolve(process.argv[2] || "tmp/mac-arm64");
if (fs.existsSync(output)) throw Error("Choose an unused output directory: " + output);
const image = path.join(output, "image");
const bundle = path.join(image, "AE MCP Studio.app");
const contents = path.join(bundle, "Contents");
const root = path.join(contents, "Resources/studio");
const bin = path.join(contents, "MacOS/studio");
const runtime = path.join(root, "runtime");
const node = path.join(runtime, "node");
const lock = JSON.parse(fs.readFileSync(path.join(repo, "package-lock.json")));
if (!/^\d+\.\d+\.\d+$/.test(version) || lock.version !== version || lock.lockfileVersion !== 3 ||
    lock.packages?.[""]?.version !== version ||
    JSON.stringify(lock.packages[""].dependencies) !== JSON.stringify(pkg.dependencies)) throw Error("Check version and lockfile.");
for (const [name, entry] of Object.entries(lock.packages)) {
  if (name && (entry.link || !entry.resolved?.startsWith("https://registry.npmjs.org/") ||
    !/^sha512-[A-Za-z0-9+/]{86}==$/.test(entry.integrity))) throw Error("Unpinned dependency: " + name);
}
fs.mkdirSync(runtime, { recursive: true });
fs.mkdirSync(path.dirname(bin), { recursive: true });
const archive = "node-v24.16.0-darwin-arm64";
const tgz = path.join(output, archive + ".tar.gz");
if (process.env.AE_STUDIO_NODE_TGZ) fs.copyFileSync(process.env.AE_STUDIO_NODE_TGZ, tgz);
else run(native ? "/usr/bin/curl" : "curl.exe", ["-fsSL", "--retry", "3", "--max-time", "180",
  "https://nodejs.org/dist/v24.16.0/" + archive + ".tar.gz", "-o", tgz]);
if (hash(tgz) !== "39189dab4eeb15706c424af0ac08a3044c9e48f7db12a7d77f6b7aafc7dd5df6") throw Error("Node.js archive checksum");
run(native ? "/usr/bin/tar" : "tar.exe", ["-xzf", tgz, "-C", output, archive + "/bin/node", archive + "/LICENSE"]);
fs.copyFileSync(path.join(output, archive, "bin/node"), node);
fs.copyFileSync(path.join(output, archive, "LICENSE"), path.join(runtime, "LICENSE"));
fs.chmodSync(node, 0o755);

function copy(rel) {
  const src = path.join(repo, rel);
  const file = path.join(root, rel);
  if (!fs.lstatSync(src).isFile() || fs.realpathSync.native(src) !== fs.realpathSync.native(repo) + path.sep + path.normalize(rel))
    throw Error("Unexpected source: " + rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.copyFileSync(src, file, fs.constants.COPYFILE_EXCL);
}
for (const rel of ["package.json", "package-lock.json", "LICENSE", "third-party/macOS-arm64.md",
    "third-party/macOS-native-notices.txt", "third-party/LGPL-3.0.txt", "third-party/MPL-1.1.txt",
    "cep/connection.cjs", "cep/legacy.cjs", "cep/user-data.cjs", "cep/updates.cjs", "cep/CSXS/manifest.xml",
    "cep/index.html", "cep/library-ui.js", "cep/panel.js", "cep/studio-actions.js", "cep/jsx/vendor/json2.js",
    "scripts/installer/mac-maintain.cjs", "scripts/installer/mac-ui.cjs", "scripts/verify-mac-runtime.mjs",
    "scripts/migrate-user-data.mjs", "skills/ae-mcp-studio/SKILL.md"]) copy(rel);
const notices = fs.readFileSync(path.join(repo, "THIRD_PARTY_NOTICES.md"), "utf8")
  .replace(/## Windows x64 installer[\s\S]*?(?=## macOS Apple Silicon installer)/, "");
if (!notices.includes("third-party/macOS-arm64.md") || notices.includes("Windows-x64.md")) throw Error("Check Mac notices");
fs.writeFileSync(path.join(root, "THIRD_PARTY_NOTICES.md"), notices);
const tracked = execFileSync("git", ["ls-files", "-z"], {cwd:repo, encoding:"utf8"}).split("\0");
for (const rel of tracked) {
  if (/^(?:(?:server(?:\/(?:tools|services))?|platform)\/[\w-]+\.mjs|cep\/jsx\/[\w-]+\.jsx|library\/bundled\/[\w-]+\.json|skills\/ae-mcp-studio\/references\/[\w-]+\.md)$/.test(rel)) copy(rel);
}
run(process.execPath, [process.env.npm_execpath, "ci", "--os=darwin", "--cpu=arm64", "--omit=dev", "--include=prod",
  "--include=optional", "--no-bin-links", "--ignore-scripts", "--no-audit", "--no-fund"], root);
const catalog = {};
function visit(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes:true })) {
    const file = path.join(dir, e.name);
    if (e.isDirectory()) visit(file);
    else if (e.isFile()) catalog[path.relative(root, file).replaceAll("\\", "/")] = hash(file);
    else throw Error("Unexpected entry: " + file);
  }
}
visit(root);
const pinned = {
  "runtime/node": "1ee75375e33b94fc34b3b19aede049e11dae90efb63b374dc96d6bdace70c4b8",
  "runtime/LICENSE": "4573185d56580da2b890ba34a85a409257640f1c5632eade4300137266194d18",
  "node_modules/@img/sharp-darwin-arm64/lib/sharp-darwin-arm64-0.35.6.node": "c70d340c4cf655da4ec2a78d1def4ce3bc7b54054d8bd60a5a5dd75dd31aadc7",
  "node_modules/@img/sharp-libvips-darwin-arm64/lib/libvips-cpp.8.18.8.dylib": "0aaeafbb19b24bf98807ce6e850b22bfb8bc3c118bd251ba01a896f5e8e6722b"
};
for (const [name, digest] of Object.entries(pinned)) {
  if (catalog[name] !== digest.toLowerCase()) throw Error("Check Mac component: " + name);
}
for (const name of Object.keys(catalog)) {
  if (/\.(node|dll|exe|dylib|so)$/i.test(name) && !Object.hasOwn(pinned, name)) throw Error("Unexpected native component: " + name);
}
const dependencies = JSON.parse(fs.readFileSync(path.join(root, "node_modules/.package-lock.json"))).packages;
if (Object.keys(dependencies).length !== 104 || !Object.keys(dependencies).every(k =>
  dependencies[k].integrity && dependencies[k].integrity === lock.packages[k]?.integrity)) throw Error("Check the shipped npm inventory.");
fs.writeFileSync(path.join(root, "install-manifest.json"), JSON.stringify({ product: "ae-mcp-studio:mac-arm64", version, files:catalog }, null, 2));
verifyFiles(root);
const info = fs.readFileSync(path.join(repo, "scripts/installer/mac.plist"), "utf8").replaceAll("@VERSION@", version);
fs.writeFileSync(path.join(contents, "Info.plist"), info);
const file = path.join(output, base + (native ? ".dmg" : ".zip"));
if (native) {
  run("/usr/bin/xcrun", ["clang", "-arch", "arm64", "-mmacosx-version-min=13.5", "-framework", "Foundation",
    "scripts/installer/mac-launch.m", "-o", bin]);
  run("/usr/bin/plutil", ["-lint", path.join(contents, "Info.plist")]);
  run("/usr/bin/codesign", ["--force", "--sign", "-", "--timestamp=none", bundle]);
  run("/usr/bin/codesign", ["--verify", "--strict", bundle]);
  verifyFiles(root);
  for (const lang of ["--zh","--en"]) run(node, ["--no-global-search-paths", path.join(root, "scripts/verify-mac-runtime.mjs"), lang], output);
  run("/usr/bin/hdiutil", ["create", "-volname", "AE MCP Studio " + version, "-srcfolder", image, "-fs", "HFS+", "-format", "UDZO", file]);
  run("/usr/bin/hdiutil", ["verify", file]);
} else {
  fs.copyFileSync(path.join(repo, "scripts/installer/mac-launch.sh"), bin);
  run("python", ["scripts/installer/mac-zip.py", image, file]);
}
const report = { version, native, files: Object.keys(catalog).length, dependencies: Object.keys(dependencies).length,
  file:path.basename(file), bytes:fs.statSync(file).size, sha256:hash(file) };
fs.writeFileSync(path.join(output, "build.json"), JSON.stringify(report, null, 2));
console.log(report);
