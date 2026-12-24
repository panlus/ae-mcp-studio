// Run with runtime/node --no-global-search-paths. Only --ae contacts the panel.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = fs.realpathSync.native(fileURLToPath(new URL("../", import.meta.url)));
const json = process.argv.includes("--json");
const testAE = process.argv.includes("--ae");
const en = process.argv.includes("--en") || (!process.argv.includes("--zh") && /^en\b/i.test(process.env.AE_STUDIO_LANG || ""));
const tr = (zh, english) => en ? english : zh;
const result = { ok: false, checks: [] };
let stage = tr("运行环境", "Runtime");
let advice = tr("请用 macOS Apple Silicon 包内的 runtime/node 运行检测。", "Run with runtime/node from the Mac Apple Silicon package.");

function check(ok, message) {
  if (!ok) throw new Error(message);
}
function pass(message) {
  result.checks.push(message);
  if (!json) console.log("✓ " + message);
}
function local(file) {
  const relative = path.relative(root, fs.realpathSync.native(file));
  check(!path.isAbsolute(relative) && relative.split(path.sep)[0] !== "..",
    tr("文件位于包外 ", "File outside the package: ") + path.basename(file));
  return relative;
}

function checkConnection() {
  check(process.platform === "darwin" && process.arch === "arm64",
    tr("此包仅适用于 Apple Silicon Mac。", "This package requires a Mac with Apple silicon."));
  const node = path.join(root, "runtime/node");
  const entry = path.join(root, "server/index.mjs");
  check(process.version === "v24.16.0" && local(process.execPath) === "runtime/node" && local(node) === "runtime/node",
    tr("内置 Node.js 路径或版本不符。", "Unexpected bundled Node.js path or version."));
  result.node = process.version;
  pass(tr("Apple Silicon 内置 Node.js ", "Bundled Apple silicon Node.js ") + result.node);

  stage = tr("接入指令", "Connection instructions");
  advice = tr("请检查 CEP 面板、服务端和版本信息是否完整。", "Check the CEP panel, server and version files.");
  local(entry);
  const { createConnection } = createRequire(import.meta.url)("../cep/connection.cjs");
  const info = createConnection(path.join(root, "cep"), { lang: en ? "en" : "zh" });
  const config = JSON.parse(info.json).mcpServers["ae-studio"];
  check(info.kind === "bundled" && info.prompt.includes(info.json) && config.command === node &&
    config.args.length === 2 && config.args[0] === "--no-global-search-paths" && config.args[1] === entry,
    tr("接入指令未使用当前包内的服务。", "Connection instructions do not use this package's server."));
  pass(tr("接入指令已指向本包的 Node.js 和 MCP 服务", "Connection instructions point to this package's Node.js and MCP server"));
  return config;
}

async function checkSharp() {
  stage = tr("图像运行库", "Image runtime");
  advice = tr("请检查包内的 Apple Silicon 版 sharp 和 libvips。", "Check the bundled Apple silicon sharp and libvips libraries.");
  local(createRequire(import.meta.url).resolve("sharp"));
  const { default: sharp } = await import("../server/services/sharp.mjs");
  const pixels = Buffer.from([255, 40, 0, 255, 10, 0, 180, 120]);
  const png = await sharp(pixels, { raw: { width: 2, height: 1, channels: 4 } }).png().toBuffer();
  check((await sharp(png).raw().toBuffer()).equals(pixels), tr("PNG 像素回读不符。", "PNG pixel mismatch."));
  // Inspect dyld's loaded objects. The addon and its dylib ship in different npm packages.
  const native = process.report.getReport().sharedObjects
    .filter(file => /^(?:sharp.*\.node|libvips.*\.dylib)$/.test(path.basename(file))).map(local);
  const { sharp: version, vips } = sharp.versions;
  const expected = [
    "node_modules/@img/sharp-darwin-arm64/lib/sharp-darwin-arm64-" + version + ".node",
    "node_modules/@img/sharp-libvips-darwin-arm64/lib/libvips-cpp." + vips + ".dylib"
  ];
  check(native.length === expected.length && expected.every(file => native.includes(file)),
    tr("实际加载的图像库与包内文件不符。", "Loaded image libraries do not match the bundle."));
  result.sharp = { version, vips, native };
  pass("sharp " + version + " / libvips " + vips + tr(" 均来自包内，PNG 回读一致", " loaded from the bundle, PNG readback matched"));
  return { sharp, png };
}

async function checkServer(config, home, { sharp, png }) {
  stage = tr("MCP 握手", "MCP handshake");
  advice = tr("请检查 server、platform 和 node_modules 目录。", "Check the server, platform and node_modules directories.");
  const sdk = "@modelcontextprotocol/sdk/client/";
  for (const file of ["index.js", "stdio.js"]) local(fileURLToPath(import.meta.resolve(sdk + file)));
  const { Client } = await import(sdk + "index.js");
  const { StdioClientTransport } = await import(sdk + "stdio.js");
  const client = new Client({ name: "ae-studio-runtime-check", version: "1.0.0" });
  // macOS snippets use os.homedir(). Only --ae needs the real TMPDIR for CEP discovery.
  const env = { PATH: process.env.PATH, HOME: home, TMPDIR: testAE ? os.tmpdir() : home };
  const transport = new StdioClientTransport({ ...config, cwd: home, env, stderr: "pipe" });
  transport.stderr.resume();
  const opts = { timeout: 20000 };
  async function call(name, args) {
    const reply = await client.callTool({ name, arguments: args }, undefined, opts);
    const body = JSON.parse(reply.content[0].text);
    check(!reply.isError && body.ok !== false, body.message || (name + tr(" 执行失败", " failed")));
    return body;
  }
  try {
    await client.connect(transport, opts);
    result.server = client.getServerVersion();
    const version = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).version;
    check(result.server?.name === "ae-mcp-studio" && result.server.version === version &&
      client.getInstructions()?.includes("ae-mcp-studio v" + version + ")"),
      tr("服务身份或版本不符。", "Unexpected MCP server identity or version."));
    const { tools } = await client.listTools({}, opts);
    const names = new Set(tools.map(tool => tool.name));
    result.toolCount = tools.length;
    check(tools.length === 27 && names.size === 27 && ["ae_status", "ae_comp", "ae_library", "ae_task"].every(n => names.has(n)),
      tr("应有 27 个不同的工具。", "Expected 27 distinct MCP tools."));
    pass("MCP " + version + tr(" 已完成 stdio 握手，列出 27 个工具", " completed stdio handshake with 27 tools"));

    stage = tr("内置片段", "Bundled snippets");
    advice = tr("请检查 library/bundled 中的片段文件。", "Check the snippet files in library/bundled.");
    const library = await call("ae_library", { action: "list", source: "bundled" });
    const files = fs.readdirSync(path.join(root, "library/bundled")).filter(name => name.endsWith(".json"));
    check(library.count === 8 && files.length === 8 && library.items.length === 8 &&
      library.items.every(item => item.source === "bundled" && files.includes(item.id + ".json")),
      tr("内置片段缺失或无法读取。", "Bundled snippets are missing or unreadable."));
    result.bundledCount = library.count;
    pass(tr("已读取 8 个内置片段", "Read 8 bundled snippets"));

    stage = tr("个人片段", "User snippets");
    advice = tr("请检查临时目录写入权限和 cep/user-data.cjs。", "Check temporary directory access and cep/user-data.cjs.");
    const id = "检测-" + randomUUID();
    const code = "value + 1";
    const file = path.join(home, "Library/Application Support/ae-mcp-studio/snippets", id + ".json");
    const saved = await call("ae_library", { action: "save", id, name: "检测", kind: "expression", code });
    check(saved.path === file && fs.existsSync(file), tr("个人片段写入路径异常。", "Unexpected user snippet path."));
    const all = await call("ae_library", { action: "list", source: "user" });
    const item = await call("ae_library", { action: "get", id });
    check(all.items.some(i => i.id === id && i.source === "user") && item.code === code,
      tr("片段回读失败。", "Snippet readback failed."));
    await call("ae_library", { action: "remove", id });
    check(!fs.existsSync(file), tr("临时片段未删除。", "Temporary snippet was not removed."));
    pass(tr("临时用户目录中的中文片段保存、列出、回读和删除已通过", "Verified Unicode snippet save, list, read and remove in a temporary home"));

    stage = tr("中文预览", "Image preview");
    advice = tr("请检查系统字体和包内的图像运行库。", "Check system fonts and the bundled image libraries.");
    const imagePath = path.join(home, "测试图.png");
    const outPath = path.join(home, "局部预览.png");
    fs.writeFileSync(imagePath, png);
    await call("ae_render_visual", { action: "crop", imagePath, outPath, stitch: true,
      regions: [{ x: 0, y: 0, width: 2, height: 1, label: "画面检测" }] });
    const grey = await sharp(outPath).removeAlpha().greyscale().raw().toBuffer();
    check(grey.some(pixel => pixel > 160), tr("SVG 标签没有可见文字。", "No visible pixels in the SVG label."));
    pass(tr("已生成带中文 SVG 标签的局部预览并回读像素", "Rendered a Chinese SVG label and verified preview pixels"));

    if (!testAE) return;
    stage = tr("AE 连接", "After Effects connection");
    advice = tr("请打开 AE 的「窗口 → 扩展 → AE MCP Studio」，启用脚本文件及网络权限并关闭阻塞弹窗。",
      "Open Window → Extensions → AE MCP Studio, allow script file and network access, and dismiss modal dialogs.");
    const status = await call("ae_status", { includeToolsEnv: false });
    check(status.connected && status.ready && status.hostStatus, tr("AE 未就绪。", "AE is not ready."));
    const { aeVersion, activeComp } = status.hostStatus;
    result.ae = { version: aeVersion, comp: null };
    pass(tr("已连接 After Effects ", "Connected to After Effects ") + aeVersion);
    if (!activeComp) return pass(tr("当前无活动合成，已跳过读取", "No active comp, skipped readback"));
    stage = tr("合成读取", "Composition readback");
    const info = await call("ae_comp", { action: "info", comp: "@id:" + activeComp.id });
    check(info.id === activeComp.id, tr("活动合成已变化。", "Active composition changed."));
    const { name, width, height, duration, frameRate, numLayers } = info;
    result.ae.comp = { name, width, height, duration, frameRate, numLayers };
    pass(name + " · " + width + "×" + height + " · " + duration + "s · " + frameRate + " fps");
  } finally {
    await transport.close();
    await client.close();
  }
}

try {
  process.env.PATH = "/usr/bin:/bin:/usr/sbin:/sbin";
  delete process.env.NODE_PATH;
  delete process.env.NODE_OPTIONS;
  const config = checkConnection();
  const image = await checkSharp();
  stage = tr("临时目录", "Temporary directory");
  advice = tr("请检查系统临时目录写入权限和剩余空间。", "Check temporary storage permissions and free space.");
  const home = fs.mkdtempSync(path.join(path.resolve(os.tmpdir()), "ae-studio-check-"));
  try {
    await checkServer(config, home, image);
  } finally {
    fs.rmSync(home, { recursive: true, force: true, maxRetries: 3 });
  }
  result.ok = true;
} catch (error) {
  result.error = { stage, message: error.message, advice };
  if (!json) console.error(tr("未通过 · ", "FAILED · ") + stage + "\n" + advice + "\n" + error.message);
  process.exitCode = 1;
}
if (json) console.log(JSON.stringify(result));
