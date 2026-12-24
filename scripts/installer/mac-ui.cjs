"use strict";
const child = require("node:child_process");

// Paths, translated labels and error messages are data, never AppleScript source.
const ui = `on run argv
  set taskName to item 1 of argv
  set noteText to item 2 of argv
  set appTitle to "AE MCP Studio"
  try
    activate
    if taskName is "folder" then
      return POSIX path of (choose folder with prompt noteText)
    else if taskName is "menu" then
      set choices to items 3 thru -1 of argv
      set answerList to choose from list choices with title appTitle with prompt noteText
      if answerList is false then return ""
      return item 1 of answerList
    else if taskName is "message" then
      display dialog noteText with title appTitle buttons {"OK"} default button 1
      return ""
    end if
    set buttonLabels to {item 3 of argv, item 4 of argv}
    set defaultIndex to (item 5 of argv) as integer
    set resultBox to display dialog noteText with title appTitle buttons buttonLabels default button defaultIndex cancel button 1
    return button returned of resultBox
  on error number -128
    return ""
  end try
end run`;

function ask(...args) {
  return child.execFileSync("/usr/bin/osascript", ["-", ...args], {
    encoding: "utf8", input: ui, stdio: "pipe"
  }).replace(/\n$/, "");
}
const message = text => ask("message", text);

function showError(error, en) {
  const detail = String(error?.message || error).slice(0, 1400);
  message((en ? "Could not complete this operation.\n\n" : "操作未完成。\n\n") + detail);
}

function run(manager, en = !Intl.DateTimeFormat().resolvedOptions().locale.startsWith("zh")) {
  const tr = (zh, english) => en ? english : zh;
  const cancel = tr("取消", "Cancel");
  const confirm = (text, yes, safe = false, no = cancel) =>
    ask("confirm", text, no, yes, safe ? "1" : "2") === yes;
  const copy = tr("复制 AI 接入指令", "Copy AI setup prompt");
  const check = tr("检测安装", "Verify installation");
  const migrate = tr("导入旧版数据", "Import legacy data");
  const remove = tr("卸载", "Uninstall");
  const repair = tr("更新或修复", "Update or repair");
  const close = tr("请保存工程，退出 AE 和正在使用本工具的 AI 客户端。",
    "Save your project and quit AE and any AI clients using AE MCP Studio.");

  function copyPrompt() {
    child.execFileSync("/usr/bin/pbcopy", [], { input: manager.prompt(), stdio: "pipe",
      env: { ...process.env, LC_ALL: "en_US.UTF-8" } });
    message(tr("已复制。请粘贴到 AI 客户端，按提示重启客户端，再让助手调用 ae_status 核对工程。",
      "Copied. Paste the prompt into your AI client, restart it if prompted, then ask it to check your project with ae_status."));
  }

  function importData() {
    const folder = ask("folder", tr("选择旧版 AE MCP Studio 的程序目录", "Choose your previous AE MCP Studio folder"));
    if (!folder) return;
    const report = manager.migrate(folder, false);
    if (report.state === "conflict") {
      const issues = report.conflicts.slice(0, 5).map(c => c.name + " · " + c.reason);
      return message(tr("尚未导入。请先处理文件冲突。", "Resolve these conflicts before importing.") + "\n\n" + issues.join("\n").slice(0, 1100));
    }
    if (report.oldReceipt) return message(tr("旧版已记录导入。若要补导，请另选只含新增片段的旧版副本。",
      "A previous import was recorded. To add more snippets, select a copy containing only the new ones."));
    if (report.state !== "ready") return message(tr("没有需要导入的新数据。", "No new data to import."));
    const summary = tr(`片段 ${report.snippets} 份，素材来源设置 ${Number(report.roots)} 份。旧版文件将原样保留。`,
      `Found ${report.snippets} snippet(s) and ${Number(report.roots)} asset settings file(s). Originals will be kept.`);
    if (!confirm(summary + "\n\n" + folder, tr("导入", "Import"))) return;
    const result = manager.migrate(folder, true);
    if (result.state !== "imported") throw Error(tr("请重新检查旧版目录。", "Recheck the legacy folder."));
    message(tr(`已导入 ${result.written} 份文件。请刷新片段库，重新建立素材索引。`,
      `Imported ${result.written} file(s). Refresh the snippet library and rebuild the asset index.`));
  }

  const installed = manager.installed();
  if (installed) {
    const items = [copy, check, migrate];
    if (!manager.sameApp) items.unshift(repair);
    const choice = ask("menu", manager.app, ...items, remove);
    if (!choice) return;
    if (choice === copy) return copyPrompt();
    if (choice === migrate) return importData();
    if (choice === check) {
      manager.check();
      return message(tr("安装检测通过。", "Installation verified."));
    }
    if (choice === remove) {
      if (!confirm(close + "\n\n" + tr("确认卸载 AE MCP Studio？个人片段会保留。", "Uninstall AE MCP Studio? Your personal snippets will be kept.") +
        "\n" + manager.app, remove, true)) return;
      manager.uninstall();
      return message(tr("已卸载。请在 AI 客户端移除或更新 ae-studio 配置。",
        "Uninstalled. Remove or update the ae-studio entry in your AI client."));
    }
    if (choice !== repair) return;
  }
  if (!confirm(close + "\n\n" + tr("将为当前用户启用 Adobe CEP 调试模式，链接面板与 AI 制作手册。",
    "Setup enables Adobe CEP debug mode for your account and links the panel and AI craft guide.") +
    "\n\n" + manager.app, installed ? repair : tr("安装", "Install"))) return;
  let declined = false;
  try {
    manager.install(paths => {
      declined = !confirm(tr("检测到旧版链接。切换到安装版并保留旧目录？",
        "Switch these links to the new installation and keep the original folders?") +
        "\n\n" + paths.join("\n"), tr("切换链接", "Switch links"), true);
      return !declined;
    });
  } catch (error) {
    if (declined) return;
    throw error;
  }
  if (!declined && confirm(tr(
    "安装完成。\n\n重启 AE，在「设置 → 脚本和表达式」勾选「允许脚本写入文件和访问网络」。\n\n打开「窗口 → 扩展 → AE MCP Studio」，使用时保持面板开启。",
    "Setup complete.\n\nRestart AE. In Settings → Scripting & Expressions, enable Allow Scripts to Write Files and Access Network.\n\nOpen Window → Extensions → AE MCP Studio and leave the panel open."
  ), copy, false, tr("完成", "Done"))) copyPrompt();
}

module.exports = { run, showError };
