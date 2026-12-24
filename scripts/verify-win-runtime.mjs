// Run with the bundled node.exe. The default probe never connects to AE.
import fs from "node:fs";
import { randomUUID } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fs.realpathSync.native(fileURLToPath(new URL("../", import.meta.url)));
const node = path.join(root, "runtime", "node.exe");
const entry = path.join(root, "server", "index.mjs");
const json = process.argv.includes("--json");
const testAE = process.argv.includes("--ae");
const en = process.argv.includes("--en") || (!process.argv.includes("--zh") && /^en\b/i.test(String(process.env.AE_STUDIO_LANG || "")));
const tr = (zhText, enText) => (en ? enText : zhText);
const result = { ok: false, checks: [] };
let stage = tr("运行环境", "Runtime"),
  advice = tr("请使用包内的 runtime\\node.exe，并完整解压或修复 Windows x64 安装。", "Run with the bundled runtime\\node.exe and ensure the Windows x64 package is intact.");

function check(condition, message) {
  if (!condition) throw new Error(message);
}

function pass(message) {
  result.checks.push(message);
  if (!json) console.log("✓ " + message);
}

function local(file) {
  const actual = fs.realpathSync.native(file);
  const rel = path.relative(root, actual);
  check(!path.isAbsolute(rel) && rel.split(path.sep)[0] !== "..",
    tr("检测到包外文件 ", "External file resolved outside bundle: ") + path.basename(file));
  return rel;
}

async function checkSharp() {
  stage = tr("图像运行库", "Image runtime");
  advice = tr("请重新安装或解压 Windows x64 版，检查 sharp 原生模块和两个 libvips DLL 是否齐全。",
    "Repair or re-extract the Windows x64 package; check the sharp native addon and both libvips DLLs.");
  local(fileURLToPath(import.meta.resolve("sharp")));
  const { default: sharp } = await import("../server/services/sharp.mjs");
  const pixels = Buffer.from([255, 40, 0, 255, 10, 0, 180, 120]);
  const png = await sharp(pixels, { raw: { width: 2, height: 1, channels: 4 } }).png().toBuffer();
  const decoded = await sharp(png).raw().toBuffer();
  check(decoded.equals(pixels), tr("PNG 解码结果与原像素不符", "Decoded PNG pixels did not match input"));

  // Verify the files loaded by Windows, not just the paths an import resolves to.
  const native = process.report.getReport().sharedObjects
    .filter(file => /^(?:sharp.*\.node|libvips.*\.dll)$/i.test(path.basename(file)))
    .map(local);
  const lib = path.join("node_modules", "@img", "sharp-win32-x64", "lib");
  const { sharp: version, vips } = sharp.versions;
  const expected = ["sharp-win32-x64-" + version + ".node", "libvips-42.dll", "libvips-cpp-" + vips + ".dll"];
  check(native.length === expected.length && expected.every(name => native.some(file => file.toLowerCase() === path.join(lib, name).toLowerCase())),
    tr("实际加载的原生库与程序包预期不符", "Loaded native libraries did not match bundled expectations"));
  result.sharp = { version, vips, native };
  pass(tr(
    "sharp " + version + " 和 libvips " + vips + " 均来自包内，PNG 像素回读一致",
    "Bundled sharp " + version + " and libvips " + vips + " loaded; PNG pixel readback matched"
  ));
  return { sharp, png };
}

async function checkServer(env, cwd, { sharp, png }) {
  stage = tr("MCP 服务握手", "MCP server handshake");
  advice = tr("请检查 server、platform、node_modules 和 package.json 是否完整。",
    "Check that server, platform, node_modules, and package.json are intact.");
  local(entry);
  const sdk = "@modelcontextprotocol/sdk/client/";
  local(fileURLToPath(import.meta.resolve(sdk + "index.js")));
  local(fileURLToPath(import.meta.resolve(sdk + "stdio.js")));
  const { Client } = await import(sdk + "index.js");
  const { StdioClientTransport } = await import(sdk + "stdio.js");
  const client = new Client({ name: "ae-studio-runtime-check", version: "1.0.0" });
  const transport = new StdioClientTransport({
    command: node, args: ["--no-global-search-paths", entry], cwd, env, stderr: "pipe"
  });
  transport.stderr.resume(); // Drain diagnostics without mixing them into JSON output.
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
      tr("握手返回的服务身份不匹配", "Unexpected MCP server identity"));
    const { tools } = await client.listTools({}, opts);
    const names = new Set(tools.map(tool => tool.name));
    result.toolCount = tools.length;
    check(tools.length === 27 && names.size === 27 && ["ae_status", "ae_comp", "ae_library", "ae_task"].every(n => names.has(n)),
      tr("应列出 27 个不同工具，实际 " + names.size + " 个", "Expected 27 distinct tools, got " + names.size));
    pass(tr(
      "独立 MCP 服务 " + result.server.version + " 已通过 stdio 握手，列出 27 个工具",
      "Standalone MCP server " + result.server.version + " completed stdio handshake with 27 tools"
    ));

    stage = tr("内置片段", "Bundled snippets");
    advice = tr("请检查 library\\bundled 目录和其中的 JSON 文件。", "Check library\\bundled and its JSON files.");
    const library = await call("ae_library", { action: "list", source: "bundled" });
    const files = fs.readdirSync(path.join(root, "library", "bundled")).filter(name => name.endsWith(".json"));
    check(library.count === 8 && library.count === files.length && library.items.length === files.length &&
      library.items.every(item => item.source === "bundled"),
      tr("内置片段缺失或读取异常", "Bundled snippets are missing or unreadable"));
    result.bundledCount = library.count;
    pass(tr("已通过 MCP 读取 " + library.count + " 个内置片段", "Read " + library.count + " bundled snippets via MCP"));

    stage = tr("个人片段", "User snippets");
    advice = tr("请检查系统临时目录是否可写，确认包中的 cep\\user-data.cjs 完整。",
      "Check temp directory write access and verify cep\\user-data.cjs is intact.");
    const id = "检测-" + randomUUID();
    const code = "value + 1";
    const saved = await call("ae_library", { action: "save", id, name: "检测", kind: "expression", code });
    const file = path.join(env.APPDATA, "ae-mcp-studio", "snippets", id + ".json");
    check(saved.path === file && fs.existsSync(file), tr("个人片段写入路径异常", "Unexpected user snippet write path"));
    const all = await call("ae_library", { action: "list", source: "all" });
    const item = await call("ae_library", { action: "get", id });
    check(all.items.some(i => i.source === "user" && i.id === id) && item.code === code,
      tr("个人片段回读失败", "User snippet readback failed"));
    await call("ae_library", { action: "remove", id });
    check(!fs.existsSync(file), tr("临时片段未删除", "Temporary user snippet was not removed"));
    pass(tr("MCP 已在独立临时目录完成中文片段的保存、列出、读取和删除",
      "Verified Unicode user snippet save, list, get, and remove in an isolated temp profile"));

    // Supplying imagePath exercises the server's SVG compositor without contacting AE.
    stage = tr("SVG 文字", "SVG label compositor");
    advice = tr("请检查临时目录写入权限、Windows 字体和包中的图像运行库。",
      "Check temp directory write permissions, Windows fonts, and bundled image libraries.");
    const imagePath = path.join(env.USERPROFILE, "测试图.png");
    const outPath = path.join(env.USERPROFILE, "局部预览.png");
    fs.writeFileSync(imagePath, png);
    await call("ae_render_visual", { action: "crop", imagePath, outPath, stitch: true,
      regions: [{ x: 0, y: 0, width: 2, height: 1, label: "画面检测" }] });
    // The small source and the background are dark. Only the label has bright greys.
    const grey = await sharp(outPath).removeAlpha().greyscale().raw().toBuffer();
    check(grey.some(pixel => pixel > 160), tr("SVG 标签没有可见文字", "Rendered SVG label produced no visible glyph pixels"));
    pass(tr("MCP 已生成带中文 SVG 标签的局部预览并回读像素",
      "Rendered CJK SVG crop label via MCP and verified output pixels"));

    if (!testAE) return;
    stage = tr("AE 连接", "After Effects connection");
    advice = tr("请启动 AE，打开「窗口 → 扩展 → AE MCP Studio」，确认脚本权限已开启，并关闭阻塞弹窗。",
      "Open After Effects -> Window -> Extensions -> AE MCP Studio, enable scripting file/network access, and dismiss modal dialogs.");
    const status = await call("ae_status", { includeToolsEnv: false });
    check(status.connected && status.ready && status.hostStatus,
      tr("AE 面板或宿主未就绪", "AE panel or host is not ready"));
    const { aeVersion, activeComp } = status.hostStatus;
    result.ae = { version: aeVersion, comp: null };
    pass(tr("已连接 After Effects " + aeVersion, "Connected to After Effects " + aeVersion));
    if (!activeComp) return pass(tr("当前无活动合成，跳过合成读取", "No active composition; skipped comp readback"));
    stage = tr("合成读取", "Composition readback");
    advice = tr("请确认当前合成仍然打开，再重新检测。", "Ensure the active composition remains open and retry.");
    const info = await call("ae_comp", { action: "info", comp: "@id:" + activeComp.id });
    check(info.id === activeComp.id, tr("当前合成已发生变化", "Active composition changed during check"));
    const { name, width, height, duration, frameRate, numLayers } = info;
    result.ae.comp = { name, width, height, duration, frameRate, numLayers };
    pass(tr(
      "当前合成「" + name + "」 " + width + "×" + height + "，" + duration + " 秒，" + frameRate + " fps，" + numLayers + " 层",
      "Active comp \"" + name + "\" " + width + "x" + height + ", " + duration + "s, " + frameRate + " fps, " + numLayers + " layer(s)"
    ));
  } finally {
    // SDK close ends stdin and escalates to terminating this child on timeout.
    await transport.close();
    await client.close();
  }
}

try {
  check(process.platform === "win32" && process.arch === "x64",
    tr("此运行包仅适用于 Windows x64", "This bundle only supports Windows x64"));
  // Resolve both paths so starting this package through a junction is valid.
  const expected = path.join("runtime", "node.exe");
  check(local(process.execPath).toLowerCase() === expected && local(node).toLowerCase() === expected,
    tr("当前使用的 Node.js 不属于本程序包", "Current Node.js binary does not belong to this bundle"));
  const win = process.env.SystemRoot || "C:\\Windows";
  const system = path.join(win, "System32");
  const env = {
    PATH: system,
    TEMP: os.tmpdir(), TMP: os.tmpdir(), SYSTEMROOT: win, WINDIR: win
  };
  process.env.PATH = env.PATH;
  delete process.env.NODE_PATH;
  delete process.env.NODE_OPTIONS;
  result.node = process.version;
  pass(tr("Windows x64 内置 Node.js " + result.node, "Bundled Windows x64 Node.js " + result.node));
  const image = await checkSharp();
  stage = tr("临时目录", "Temporary directory");
  advice = tr("请确认 Windows 临时目录可写，并留有足够空间。", "Ensure the Windows TEMP directory is writable and has free space.");
  const temp = fs.mkdtempSync(path.join(path.resolve(os.tmpdir()), "ae-studio-check-"));
  try {
    // --ae needs the real TEMP for read-only Bridge discovery. Always isolate personal data.
    if (!testAE) env.TEMP = env.TMP = temp;
    env.USERPROFILE = temp;
    env.APPDATA = path.join(temp, "Roaming");
    env.LOCALAPPDATA = path.join(temp, "Local");
    await checkServer(env, system, image);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 3 });
  }
  result.ok = true;
} catch (error) {
  result.error = { stage, message: error.message, advice };
  if (!json) console.error(tr("未通过 · ", "FAILED · ") + stage + "\n" + advice + "\n" + error.message);
  process.exitCode = 1;
}
if (json) console.log(JSON.stringify(result));
