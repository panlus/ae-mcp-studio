// Shared by the CEP panel and the installer. No network requests or client changes.
"use strict";
const fs = require("fs");
const path = require("path");

function isFile(file) {
  try { return fs.statSync(file).isFile(); }
  catch (_) { return false; }
}

function systemNode(env) {
  // process.execPath inside CEP points to the Adobe host. Use the client's PATH
  // command as a fallback when a GUI launch did not inherit the shell's PATH.
  const name = process.platform === "win32" ? "node.exe" : "node";
  const dirs = (env.PATH || env.Path || "").split(path.delimiter);
  for (const item of dirs) {
    const dir = item.replace(/^"(.*)"$/, "$1");
    if (!path.isAbsolute(dir)) continue;
    const file = path.join(dir, name);
    if (isFile(file)) return file;
  }
  return "node";
}

function resolveInstallation(input, options = {}) {
  const en = options.lang === "en";
  let root, manifest, pkg;
  try {
    const selected = fs.realpathSync(input);
    root = isFile(path.join(selected, "CSXS", "manifest.xml")) ? path.dirname(selected) : selected;
    const cep = fs.realpathSync(path.join(root, "cep"));
    if (selected !== root && selected !== cep) throw new Error();
    manifest = fs.readFileSync(path.join(cep, "CSXS", "manifest.xml"), "utf8");
    pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8").replace(/^\uFEFF/, ""));
  } catch (_) {
    throw new Error(en ? "Select the complete AE MCP Studio installation. A panel alone cannot start the server."
      : "请选择完整的 AE MCP Studio 安装目录。只有 CEP 面板时，请在服务端安装目录获取接入指令。");
  }
  const entry = path.join(root, "server", "index.mjs");
  const version = /ExtensionBundleVersion="([^"]+)"/.exec(manifest);
  if (!/ExtensionBundleId="com\.aemcp\.studio"/.test(manifest) || !pkg ||
      pkg.name !== "ae-mcp-studio" || !version || version[1] !== pkg.version || !isFile(entry)) {
    throw new Error(en ? "Check the panel and server versions and repair the installation if server/index.mjs is missing."
      : "请核对面板和服务端版本。缺少 server/index.mjs 时请修复安装。");
  }
  const runtime = path.join(root, "runtime");
  const bundled = fs.existsSync(runtime) || isFile(path.join(root, "install-manifest.json"));
  const kind = bundled ? "bundled" : fs.existsSync(path.join(root, ".git")) ? "git" : "zip";
  const command = bundled ? path.join(runtime, process.platform === "win32" ? "node.exe" : "node")
    : systemNode(options.env || process.env);
  if (bundled && !isFile(command)) {
    throw new Error(en ? "The bundled Node.js runtime is missing. Run the installer to repair it."
      : "缺少内置 Node.js，请运行安装程序修复。");
  }
  return { root, kind, command, entry, args: bundled ? ["--no-global-search-paths", entry] : [entry] };
}

function createConnection(input, options = {}) {
  const info = resolveInstallation(input, options);
  const config = { mcpServers: { "ae-studio": { command: info.command, args: info.args } } };
  const json = JSON.stringify(config, null, 2);
  const en = options.lang === "en";
  const lines = en ? [
    "Connect my existing AE MCP Studio installation to this client over local stdio. Do not reinstall it.",
    "Use this launch configuration in the client's own format. Prefer user scope. Back up the active configuration, merge only ae-studio, and keep all other settings. Validate the result and restore the backup on failure. If you cannot edit it, show me the manual steps.",
    "Tell me if a full restart is required. Once loaded, call ae_status to check the connection without changing the project."
  ] : [
    "请通过本地 stdio 把已安装的 AE MCP Studio 接入当前客户端，无需重新安装。",
    "请按当前客户端的格式使用下方启动参数，优先用户级配置。先备份实际生效的配置，只新增或更新 ae-studio，保留其他设置。写入后校验，失败时恢复备份。无法写入时请提供手动接入步骤。",
    "请说明是否需要彻底退出并重启客户端。加载后调用 ae_status 验证连接，不修改工程。"
  ];
  if (info.command === "node") lines.push(en ? "Verify that this client can run Node.js 20.9.0 or later."
    : "请先确认当前客户端能运行 Node.js 20.9.0 或更高版本。");
  return Object.assign({}, info, { prompt: lines.join("\n") + "\n\n" + json, json, config });
}

module.exports = { resolveInstallation, createConnection };

if (require.main === module) {
  const args = process.argv.slice(2);
  try {
    if (!args[0] || args[0].startsWith("--")) throw new Error("Usage: node cep/connection.cjs <root> [--json] [--en]");
    const result = createConnection(args[0], { lang: args.includes("--en") ? "en" : "zh" });
    process.stdout.write(args.includes("--json") ? result.json : result.prompt);
  } catch (error) {
    process.stderr.write(error.message + "\n");
    process.exitCode = 1;
  }
}
