# 用 AI 助手安装和更新 AE MCP Studio

**Windows x64 已拿到 0.4.0 安装包时**，先运行 `AE-MCP-Studio-0.4.0-win-x64.exe`。安装完成页和 AE 面板都有「复制 AI 接入指令」。把它交给支持本地 stdio MCP 的客户端，按需重启、信任 `ae-studio` 并新建会话。用 `ae_status` 核对连接、版本和当前工程。此方式无需再运行下方的源码安装脚本。

在 WorkBuddy 的用户级接入测试中，配置文件为 `%USERPROFILE%\.workbuddy\mcp.json`。合并现有配置，保留其余服务。需要手动接入时，在安装完成页点「复制 MCP 配置」，保留其中的 `runtime\node.exe`、`--no-global-search-paths` 和 `server\index.mjs` 路径。切换安装目录后应重新复制。

**Apple Silicon Mac 已拿到预览包时**，在 macOS 13.5 或更高版本打开 DMG 或在 Finder 解压同名 ZIP，双击里面的应用，完成安装后复制 AI 接入指令。保留其中的 `runtime/node`、`--no-global-search-paths` 和 `server/index.mjs`，确认路径指向用户目录下的 `Applications/AE MCP Studio.app/Contents/Resources/studio`。不要把下载目录、挂载卷或临时副本写入客户端。参见[安装和维护](GUIDE.zh-CN.md#15-更新与卸载)。

**选择源码部署时**，按操作系统复制下方提示词。助手需要能执行本地命令并支持 stdio MCP。

以下流程使用 `main` 分支。原 v0.3.2 标签没有更新脚本。旧版迁移、安装版修复与卸载见[中文使用指南](GUIDE.zh-CN.md#15-更新与卸载)。

请先安装 Adobe After Effects（推荐 2025 或更高版本）。Windows 11 上的 AE 2027（`27.0x78`）已实测属性寻址、关键帧、面板权限提示和联系表。AE 2024（`24.2.1`）有项目试用记录。Mac 预览版已通过安装维护自动化测试，尚待在 Mac 上联测 AE 和 AI 客户端。

[手动安装与使用指南](GUIDE.zh-CN.md) · [更新日志](../CHANGELOG.md)

## 一、Windows 源码首次部署提示词

````text
请帮我在 Windows 上安装 AE MCP Studio 的 main 分支并接入当前 AI 客户端。请直接操作，需要我点选时告诉我菜单和按钮名称。

1. 检查环境
   - 运行 `node -v`、`npm -v` 和 `git --version`。Node.js 至少需要 20.9.0，推荐 22 或 24。
   - 优先通过 winget 安装缺少的组件。如果需要手动安装，请提供官方下载页面和步骤。安装后再次检查版本。
   - 用 `ffmpeg -version` 检查 FFmpeg。缺少它不影响首次原生图形联系表测试。

2. 确认安装目录
   - 建议使用 `C:\ae-mcp-studio`。若已有部署，核对仓库地址、分支和本地改动，保留已有文件与用户片段。
   - 新装时运行 `git clone https://github.com/panlus/ae-mcp-studio.git C:\ae-mcp-studio`，进入仓库根目录。若改用其他可写目录，请同步改后续路径。

3. 安装并检查
   - 先确认同名 CEP 面板和工艺手册链接的归属。若指向其他安装，请先说明冲突。
   - 运行 `powershell -ExecutionPolicy Bypass -File .\scripts\install.ps1`。
   - 依赖下载超时时，在仓库目录运行 `npm install --registry=https://registry.npmmirror.com` 重试一次，成功后重新运行安装脚本。
   - 检查 CEP 和工艺手册链接是否指向本次安装目录。用 `node -e "require('sharp')"` 验证当前 Node 可以加载图像依赖。

4. 配置当前客户端
   - 使用本地 stdio，服务名 ae-studio，命令 node，唯一参数是 server/index.mjs 的实际绝对路径，例如 `C:/ae-mcp-studio/server/index.mjs`。客户端找不到 node 时使用其可执行文件的绝对路径。
   - 找到当前生效的配置并备份。按客户端支持的 JSON、TOML 或 mcp add 方式只新增或更新 ae-studio，保留其他设置。写入后用客户端自带的命令或对应格式的解析器验证。写入失败或配置无法解析时恢复备份。
   - DeepSeek Harness 用户请定位生效的 cordis.patch.yml，常见位置为 $DSH_HOME/profiles/web/cordis.patch.yml。在插件列表中合并以下内容，按实际缩进和路径调整，不要重复添加。

```yaml
- id: mcp-ae-studio
  name: '@deepseek-ai/dsh-mcp-client'
  config:
    serverName: ae-studio
    transport: stdio
    command: node
    args: ['C:/ae-mcp-studio/server/index.mjs']
```

   - 如果找不到生效的配置文件，或者客户端只能在界面添加服务，请勿猜测路径或新建配置文件。请提供填好的命令、参数和添加步骤。

5. 完成首次连接
   - 汇报安装目录、已完成的检查、尚待重启验证的项目。
   - 引导我在 AE 的「编辑 → 首选项 → 脚本和表达式」（Edit → Preferences → Scripting & Expressions）勾选「允许脚本写入文件和访问网络」（Allow Scripts to Write Files and Access Network）。
   - 完全退出并重新打开 AE，进入「窗口 → 扩展 → AE MCP Studio」（Window → Extensions → AE MCP Studio），保持面板打开。出现黄色权限提示时确认设置并点「重载 JSX」。
   - 提醒我完全退出并重新打开当前 AI 客户端，在 AE 中打开一个合成，再做本文的首次测试。
````

## 二、macOS 首次部署提示词

````text
请帮我在 macOS 上安装 AE MCP Studio 的 main 分支并接入当前 AI 客户端。请直接操作，需要我点选时告诉我菜单和按钮名称。

1. 检查环境
   - 运行 `node -v`、`npm -v` 和 `git --version`。Node.js 至少需要 20.9.0，推荐 22 或 24。
   - 缺 Git 时可运行 `xcode-select --install`。若已安装 Homebrew，可用它安装 Node.js。如果需要手动安装，请提供官方下载页面和步骤。安装后再次检查版本。
   - 用 `ffmpeg -version` 检查 FFmpeg。缺少它不影响首次原生图形联系表测试。

2. 确认安装目录
   - 建议使用 `~/ae-mcp-studio`。若已有部署，核对仓库地址、分支和本地改动，保留已有文件与用户片段。
   - 新装时运行 `git clone https://github.com/panlus/ae-mcp-studio.git ~/ae-mcp-studio`，进入仓库根目录。若改用其他可写目录，请同步改后续路径。

3. 安装并检查
   - 先确认同名 CEP 面板和工艺手册链接的归属。若指向其他安装，请先说明冲突。
   - 运行 `bash ./scripts/install.sh`。
   - 依赖下载超时时，在仓库目录运行 `npm install --registry=https://registry.npmmirror.com` 重试一次，成功后重新运行安装脚本。
   - 检查 CEP 和工艺手册链接是否指向本次安装目录。用 `node -e "require('sharp')"` 验证当前 Node 可以加载图像依赖。

4. 配置当前客户端
   - 使用本地 stdio，服务名 ae-studio，命令 node，唯一参数是 server/index.mjs 的实际绝对路径，例如 `/Users/<用户名>/ae-mcp-studio/server/index.mjs`。客户端找不到 node 时使用其可执行文件的绝对路径。
   - 找到当前生效的配置并备份。按客户端支持的 JSON、TOML 或 mcp add 方式只新增或更新 ae-studio，保留其他设置。写入后用客户端自带的命令或对应格式的解析器验证。写入失败或配置无法解析时恢复备份。
   - DeepSeek Harness 用户请定位生效的 cordis.patch.yml，常见位置为 $DSH_HOME/profiles/web/cordis.patch.yml。在插件列表中合并以下内容，按实际缩进和路径调整，不要重复添加。

```yaml
- id: mcp-ae-studio
  name: '@deepseek-ai/dsh-mcp-client'
  config:
    serverName: ae-studio
    transport: stdio
    command: node
    args: ['/Users/<用户名>/ae-mcp-studio/server/index.mjs']
```

   - 如果找不到生效的配置文件，或者客户端只能在界面添加服务，请勿猜测路径或新建配置文件。请提供填好的命令、参数和添加步骤。

5. 完成首次连接
   - 汇报安装目录、已完成的检查、尚待重启验证的项目。
   - 引导我在 AE 的「After Effects → 设置 / 首选项 → 脚本和表达式」（After Effects → Settings / Preferences → Scripting & Expressions）勾选「允许脚本写入文件和访问网络」（Allow Scripts to Write Files and Access Network）。
   - 完全退出并重新打开 AE，进入「窗口 → 扩展 → AE MCP Studio」（Window → Extensions → AE MCP Studio），保持面板打开。出现黄色权限提示时确认设置并点「重载 JSX」。
   - 提醒我完全退出并重新打开当前 AI 客户端，在 AE 中打开一个合成，再做本文的首次测试。
````

## 三、更新提示词（Windows 和 macOS）

如果已通过 Git 安装，请把下面一段发给 AI 助手。更新前保存 AE 中的工作。

```text
请帮我更新 AE MCP Studio，并用简短的中文说明结果。

1. 从当前 MCP 配置的 server/index.mjs 路径定位仓库。核对安装目录、Git 远程地址和当前分支。确认 Node.js 至少是 20.9.0（推荐 22 或 24）、npm 和 Git 可用。
2. 如果使用 ZIP 或旧标签、缺少更新脚本、存在本地改动，先保留原目录和旧版 library/user 内容，说明情况并给出适合当前安装方式的更新步骤。新版使用个人目录保存片段和素材来源，切换目录前确认迁移结果。独立安装版请运行新版安装程序，在原目录升级。请勿对安装目录或独立运行验证包执行 git pull 或 npm install。
3. 在有更新脚本且工作树干净的 main 分支，按平台执行以下命令之一。
   - Windows 用 `powershell -ExecutionPolicy Bypass -File .\scripts\update.ps1`
   - macOS 用 `bash ./scripts/update.sh`
4. 如果依赖下载超时，直接在仓库内运行 `npm install --registry=https://registry.npmmirror.com` 重试。用 `node -e "require('sharp')"` 验证依赖，核对面板链接与客户端命令仍指向同一目录。
5. 报告更新前后的提交号。提醒我在面板点「重载 JSX」，若有界面改动则重新打开面板。完全退出并重启 AI 客户端，再调用 ae_status 查看版本是否一致、是否可以读取当前合成。
```

## 四、第一次用 AI 制作位移动画

在 AE 中打开一个合成。等面板显示「就绪 / READY」后，向重新启动的 AI 助手发送这段话。

```text
请先调用 `ae_status`，读取当前合成的名称、分辨率、时长和图层数。确认后新建一个 5 秒的独立合成，画一个圆，在第 0 秒和第 4 秒各设置一个原生贝塞尔位置关键帧，让圆从左向右移动，起步和停止都有缓动。请用 `ae_render_visual` 输出第 0、2、4 秒的联系表，告诉我图片路径。保留原合成不变，不要自动保存工程。
如果 AE 正忙或没有读到活动合成，请停止操作并告诉我原因。
```

**验证结果**　先核对助手读出的原合成信息。打开新合成，展开圆形图层的「位置」，应看到两个可以手动调整的关键帧。打开联系表，检查圆形在三个时刻的位置。开头和结尾的缓动可通过时间线播放或速度曲线确认。

## 五、常见问题速查

| 现象 | 处理方法 |
| --- | --- |
| 「窗口 → 扩展」里没有 AE MCP Studio | 完全退出再打开 AE。如果仍看不到，请助手核对 CEP 链接和安装目录是否对应。 |
| 面板显示就绪，AI 却没有读到合成 | 打开合成并等待 AE 空闲，处理弹窗后重试。检查客户端是否已彻底重启。 |
| 出图或保存失败 | 按面板黄色提示检查脚本权限，再点「重载 JSX」。 |
| 找不到 FFmpeg | 在 AE 界面中为原生图形输出单帧或联系表无需 FFmpeg。音频解码、MP4 预览和 `aerender` 后台抽帧需要 FFmpeg。 |
| 依赖安装中断后再次安装仍失败 | 让助手在仓库目录重新执行 `npm install` 并检查 sharp 能否正常加载。 |
| 希望切换面板语言 | 点面板右上角的「中」或「EN」。 |
| 更新提示不是 Git 仓库 | ZIP 解压目录无法直接使用更新脚本。请助手保留原有片段和配置，另用 Git 安装后再切换。 |
