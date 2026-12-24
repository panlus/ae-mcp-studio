import fs from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import legacy from "../cep/legacy.cjs";
import data from "../cep/user-data.cjs";

const args = process.argv.slice(2);
const json = args.includes("--json");
const input = args.find(arg => arg && !arg.startsWith("--")) || process.env.AE_STUDIO_LEGACY_DIR ||
  path.join(process.env.APPDATA || "", "Adobe", "CEP", "extensions", "com.aemcp.studio");
const labels = {
  "legacy-cep": "旧版 CEP 接口",
  "native-cep": "原生 CEP 接口",
  "bundled-node": "独立运行包"
};
try {
  if (!path.isAbsolute(input) || !fs.existsSync(input)) {
    throw new Error("未找到旧安装。请把原来的 AE MCP Studio 文件夹拖到导入脚本上。");
  }
  const install = legacy.inspectInstallation(input);
  const dest = data.paths();
  let report = legacy.migrate(install.legacy, dest);
  let apply = args.includes("--apply");
  if (!json) {
    console.log("检测到 AE MCP Studio " + install.version + " · " + labels[install.variant]);
    if (!install.complete) console.log("只检查了 CEP 面板目录。若服务端安装在其他位置，请把旧服务端根目录拖到此脚本上。");
    console.log("片段 " + report.snippets + " 份，素材来源设置 " + (report.roots ? "1 份" : "0 份") +
      "。索引可随时重建，旧文件将原样保留。");
    if (report.state === "empty") console.log("没有需要导入的用户数据。");
    if (report.oldReceipt) console.log("旧验证包只记录了导入总数。要补导，请从旧版副本中只保留新增片段，再拖入副本目录。");
    else if (report.state === "already-imported") console.log("未发现新增文件，已导入的内容保持不变。");
    if (report.state === "conflict") {
      console.error("请先解决以下冲突，尚未导入。");
      for (const item of report.conflicts) console.error(item.name + " · " + item.reason);
    }
    if (args.includes("--ask") && report.state === "ready") {
      console.log("将导入到 " + dest.base);
      const ui = createInterface({ input: process.stdin, output: process.stdout });
      try { apply = /^y$/i.test((await ui.question("按 Y 并回车确认导入，直接回车取消。 ")).trim()); }
      finally { ui.close(); }
    }
  }
  if (report.state === "conflict") process.exitCode = 2;
  if (apply && report.state === "ready") {
    report = legacy.migrate(install.legacy, dest, true);
    if (!json) console.log("导入完成。请刷新片段库，重新建立素材索引。若仍有旧提示，请重新打开面板和客户端。");
  }
  if (json) console.log(JSON.stringify({ ...install, ...report }));
} catch (error) {
  if (json) console.log(JSON.stringify({ state: "error", error: error.message, written: error.written }));
  else console.error("未能完成导入，请检查旧安装目录和文件权限。\n" + error.message);
  process.exitCode = 1;
}
