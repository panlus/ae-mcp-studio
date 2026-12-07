# 新手 AI 辅助一键部署与更新指南

> **适用对象**：不熟悉命令行、代码或系统配置的新手用户。  
> **使用前提**：电脑已安装 **Adobe After Effects**（推荐 2025+），以及任意支持本地终端命令的 AI 助手（例如 **DeepSeek Harness (DSH)**、**MiniMax Code**、Antigravity、Cursor、Codex、Claude Code 等）。  
> **版本提示**：本工具仍在持续开发迭代中，欢迎随时通过下方「一键更新提示词」同步最新修复与功能。

不需要自己敲命令，也不用自己改系统配置——按你的电脑系统，**完整复制下方对应的一整段提示词发给你的 AI 助手**即可。

---

## 一、Windows 首次部署提示词（整段复制发给 AI 助手）

```text
请帮我在这台 Windows 电脑上从零部署「AE MCP Studio」（仓库地址：https://github.com/panlus/ae-mcp-studio.git）。
我完全不懂代码和系统配置，请把这台电脑当成从未装过任何开发工具来处理，严格按以下步骤执行，遇到任何需要我手动操作的步骤请停下来用大白话告诉我怎么点，不要丢给我代码术语：

1. 【零基础环境检查】
   - 检查 `node -v`（要求 Node.js 18 及以上）和 `git --version`。
   - 如果缺少 Node.js 或版本低于 18，或缺少 Git：优先尝试用 `winget` 安装（安装后刷新 PATH 验证）；如果无法自动安装，请停下来给我官方下载链接并一步步告诉我怎么点“下一步”，等我装好重启工具后再继续。
   - 检查 `ffmpeg -version`：如果没装不要报错或卡住，只需在最后温和提醒我“缺少 ffmpeg 不影响常规 AE 建层、动画和单帧预览，后续如需音乐卡点或 MP4 预览再安装即可”。

2. 【拉取代码到干净目录】
   - 优先使用无中文、无空格的纯英文路径：`C:\ae-mcp-studio`（如果 C 盘无写权限则改用 `D:\ae-mcp-studio`；禁止放到桌面、OneDrive 或含中文的路径里）。
   - 如果目录不存在，用 `git clone https://github.com/panlus/ae-mcp-studio.git` 克隆（不要下载 ZIP，以便我以后能一键更新）。
   - 如果目录已存在且是 git 仓库，先检查状态再进入该目录。

3. 【运行官方安装脚本（不要自己手改注册表或软链）】
   - 在仓库目录运行：
     `powershell -ExecutionPolicy Bypass -File .\scripts\install.ps1`
   - 如果里面的 `npm install` 因为网络慢或连接超时失败，自动改用国内镜像重试一次：
     `powershell -ExecutionPolicy Bypass -File .\scripts\install.ps1 -NpmRegistry https://registry.npmmirror.com`
   - 安装脚本会自动完成：依赖安装、开启 AE 扩展调试模式、链接 CEP 面板与工艺手册，无需手动下载 CSInterface.js。

4. 【为当前 AI 助手自动配置 MCP Server】
   - 先识别你当前运行的客户端环境并备份原配置文件（严禁覆盖我已有配置）：
     - 如果当前是 **DeepSeek Harness (DSH)**：找到当前激活的配置文件（通常是 `$DSH_HOME/profiles/web/cordis.patch.yml`，或通过 DSH 配置目录查找），备份后在插件列表中加入或更新 `ae-studio`（不要重复添加）：
       ```yaml
       - id: mcp-ae-studio
         name: '@deepseek-ai/dsh-mcp-client'
         config:
           serverName: ae-studio
           transport: stdio
           command: node
           args: ['C:/ae-mcp-studio/server/index.mjs'] # 替换为实际安装绝对路径（用正斜杠）
       ```
     - 如果当前是 **MiniMax Code (`mcode`)**：定位并备份 `~/.minimax/mcp.json`（Windows 一般为 `C:\Users\<用户名>\.minimax\mcp.json`），在 `mcpServers` 中加入或更新：
       ```json
       "ae-studio": {
         "type": "stdio",
         "command": "node",
         "args": ["C:/ae-mcp-studio/server/index.mjs"]
       }
       ```
       写完后可运行 `mcode mcp list --human` 验证是否已识别（如果客户端不支持自动改写配置文件，则把上述 JSON 打印给我，并指引我在「插件管理 → MCP Servers → JSON 模式」中粘贴）。
     - 如果是其他标准 JSON MCP 客户端（如 Claude Desktop / Cursor / Antigravity / Codex）：在对应 MCP 配置文件的 `mcpServers` 中加入 `"ae-studio": { "command": "node", "args": ["<实际绝对路径>/server/index.mjs"] }`。
   - 如果你无法自动定位配置文件，就把可直接粘贴的完整配置片段打印出来，并告诉我怎么打开设置文件粘贴进去。

5. 【结束汇报与人工必做步骤】
   - 用清晰的大白话列出你刚完成的每一项检查结果（Node / Git / 依赖 / AE 扩展 / MCP 配置 / ffmpeg 状态）。
   - 明确引导我亲手完成以下 3 步（这些需要我在软件界面点击）：
     ① 打开 After Effects → 顶部菜单「编辑 → 首选项 → 脚本和表达式」（英文版 `Edit → Preferences → Scripting & Expressions`）→ 勾选「允许脚本写入文件和访问网络」（`Allow Scripts to Write Files and Access Network`）→ 点确定。
     ② 重启 After Effects → 打开顶部菜单「窗口 → 扩展 → AE MCP Studio」（英文版 `Window → Extensions → AE MCP Studio`），确认面板右上角亮绿灯「就绪 / READY」（面板右上角可以一键切换中文/英文；如果顶部出现黄色权限提示条，按提示勾选后点「重载 JSX」）。
     ③ 重启当前 AI 助手（使刚写入的 MCP 配置生效），然后发一句话让我调用 `ae_status` 做最终连通与环境体检。
```

---

## 二、macOS 首次部署提示词（整段复制发给 AI 助手）

> 注：macOS 路径目前已打通脚本逻辑，处于早期实测阶段；如遇到系统权限弹窗或路径差异，AI 助手会协助排查。

```text
请帮我在这台 macOS 电脑上从零部署「AE MCP Studio」（仓库地址：https://github.com/panlus/ae-mcp-studio.git）。
我完全不懂代码和系统配置，请把这台电脑当成从未装过任何开发工具来处理，严格按以下步骤执行，遇到任何需要我手动操作的步骤请停下来用大白话告诉我怎么点，不要丢给我代码术语：

1. 【零基础环境检查】
   - 检查 `node -v`（要求 Node.js 18 及以上）和 `git --version`。
   - 如果缺少 Git，引导我安装 Xcode Command Line Tools（`xcode-select --install`）；如果缺少 Node.js 或版本低于 18，优先检查是否可用 Homebrew（`brew install node`），否则停下来给我官网安装包链接并一步步教我装，等我装好后再继续。
   - 检查 `ffmpeg -version`：如果没装不要报错或卡住，只需在最后温和提醒我“缺少 ffmpeg 不影响常规 AE 建层、动画和单帧预览，后续如需音乐卡点或 MP4 预览再安装即可”。

2. 【拉取代码到干净目录】
   - 默认安装到 `~/ae-mcp-studio`（确保路径无空格、无中文；不要放到桌面或 iCloud 同步目录）。
   - 如果目录不存在，用 `git clone https://github.com/panlus/ae-mcp-studio.git ~/ae-mcp-studio` 克隆（不要下载 ZIP，以便我以后能一键更新）。

3. 【运行官方安装脚本（不要自己手写 defaults 或软链）】
   - 在仓库目录运行：
     `bash ./scripts/install.sh`
   - 如果里面的 `npm install` 因为网络慢或连接超时失败，自动改用国内镜像重试一次：
     `bash ./scripts/install.sh --registry https://registry.npmmirror.com`
   - 安装脚本会自动完成：依赖安装、开启 AE 扩展调试模式、链接 CEP 面板与工艺手册，无需手动下载 CSInterface.js。

4. 【为当前 AI 助手自动配置 MCP Server】
   - 先识别你当前运行的客户端环境并备份原配置文件（严禁覆盖我已有配置）：
     - 如果当前是 **DeepSeek Harness (DSH)**：找到当前激活的 `cordis.patch.yml`（通常在 `$DSH_HOME/profiles/web/cordis.patch.yml`），备份后在插件列表中加入或更新 `ae-studio`（路径替换为实际绝对路径，不要用 `~`）：
       ```yaml
       - id: mcp-ae-studio
         name: '@deepseek-ai/dsh-mcp-client'
         config:
           serverName: ae-studio
           transport: stdio
           command: node
           args: ['/Users/<用户名>/ae-mcp-studio/server/index.mjs']
       ```
     - 如果当前是 **MiniMax Code (`mcode`)**：定位并备份 `~/.minimax/mcp.json`，在 `mcpServers` 中加入或更新（替换为实际绝对路径，不要用 `~`）：
       ```json
       "ae-studio": {
         "type": "stdio",
         "command": "node",
         "args": ["/Users/<用户名>/ae-mcp-studio/server/index.mjs"]
       }
       ```
       写完后可运行 `mcode mcp list --human` 验证是否已识别（如果客户端不支持自动改写配置文件，则把上述 JSON 打印给我，并指引我在「插件管理 → MCP Servers → JSON 模式」中粘贴）。
     - 如果是其他标准 JSON MCP 客户端（如 Claude Desktop / Cursor / Antigravity / Codex）：在对应 MCP 配置文件的 `mcpServers` 中加入 `"ae-studio": { "command": "node", "args": ["<实际绝对路径>/server/index.mjs"] }`。
   - 如果无法自动定位配置文件，把可直接粘贴的完整配置片段打印出来并告诉我怎么粘贴。

5. 【结束汇报与人工必做步骤】
   - 用清晰的大白话列出你刚完成的每一项检查结果。
   - 明确引导我亲手完成以下 3 步：
     ① 打开 After Effects → 左上角菜单「After Effects → 设置/首选项 → 脚本和表达式」（英文版 `Settings/Preferences → Scripting & Expressions`）→ 勾选「允许脚本写入文件和访问网络」（`Allow Scripts to Write Files and Access Network`）→ 点确定。
     ② 完全退出并重开 After Effects（`Cmd + Q`）→ 打开「窗口 → 扩展 → AE MCP Studio」（`Window → Extensions → AE MCP Studio`），确认面板亮绿灯「就绪 / READY」（右上角可一键切换中/英文）。
     ③ 重启当前 AI 助手让 MCP 配置生效，然后发一句话让我调用 `ae_status` 做最终连通与环境体检。
```

---

## 三、后续一键更新提示词（Windows / macOS 通用）

本工具正在持续开发中。每当收到新版本更新通知，直接复制下面这段发给你的 AI 助手即可：

```text
请帮我把电脑上已安装的「AE MCP Studio」更新到最新版本。请按以下步骤安全执行，用大白话向我汇报结果：

1. 定位我之前安装的 `ae-mcp-studio` 目录（可以从当前 MCP 配置的 `server/index.mjs` 路径反推，或检查 Windows 的 `C:\ae-mcp-studio` / macOS 的 `~/ae-mcp-studio`）。
2. 在该目录运行官方更新脚本：
   - Windows：`powershell -ExecutionPolicy Bypass -File .\scripts\update.ps1`
   - macOS：`bash ./scripts/update.sh`
   - 如果更新依赖时因网络问题失败，自动带上国内镜像参数重试：
     - Windows：`-NpmRegistry https://registry.npmmirror.com`
     - macOS：`--registry https://registry.npmmirror.com`
3. 如果更新脚本提示目录不是 git 仓库、或存在本地未提交改动，请不要强制覆盖，先向我解释原因并给出最安全的处理方案。
4. 更新完成后，提醒我：
   - 如果 After Effects 正开着，在「AE MCP Studio」面板点一下「重载 JSX」（若面板界面有更新，关掉面板重新打开一次即可）；
   - 重启一次当前 AI 助手，然后用 `ae_status` 检查版本一致且 `ready: true`。
```

---

## 四、部署完成后的第一句测试指令

重启 AI 助手并打开 AE 中的 **AE MCP Studio** 面板后，直接发给 AI 助手：

> **「请先调用 `ae_status` 帮我做一次完整的环境体检。如果哪一项没通过，用大白话告诉我怎么点；如果全部就绪，就在当前合成里做一个简单的 5 秒动态文字测试并截一张预览图给我看。」**

---

## 五、常见问题速查

| 现象 | 原因与处理 |
|---|---|
| AE 面板连上了，但一出图/存盘就报错 | AE 未勾选「允许脚本写入文件和访问网络」。面板顶部会显示黄色提醒条，按提示在 **首选项 → 脚本和表达式** 勾选后点击「重载 JSX」即可。 |
| `窗口 → 扩展` 里看不到 `AE MCP Studio` | ① 安装后需要**完全退出并重开 AE**；② 确认没有用下载 ZIP 后移动目录导致软链失效，重新让 AI 助手跑一遍安装脚本即可。 |
| 提示找不到 `ffmpeg` | **不影响核心功能**（建合成、关键帧、文字、表达式、单帧/联系表预览均正常）；仅在使用音频自动卡点或导 MP4 预览时才需要安装 `ffmpeg`。 |
| 面板想换中文或英文 | 点击 AE 面板右上角的 **`中` / `EN`** 按钮即可实时切换，自动记住选择。 |
| 更新时提示不是 git 仓库 | 首次安装如果是通过下载 ZIP 解压的，无法用 `git pull` 增量更新；重新执行上方「首次部署提示词」用 `git clone` 安装一次即可永久支持一键更新。 |
