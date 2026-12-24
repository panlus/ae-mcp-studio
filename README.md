# After Effects MCP Studio

[![M8ven Verified](https://m8ven.ai/badge/mcp/panlus-ae-mcp-studio-myzggd?variant=verified&v=ba9d2be907a3ee6823d999699d756789)](https://m8ven.ai/mcp/panlus-ae-mcp-studio-myzggd?s=readme)

简体中文 | [English](README.en.md)

**用 AI 在 Adobe After Effects 中制作可编辑的动画。** MCP 服务和 CEP 面板连接本地 AI 客户端与 AE。你可以让 AI 创建合成、调整关键帧和表达式、按音乐节拍卡点、检索素材，并输出联系表或预览视频来检查画面。

![demo](docs/media/demo.gif)

> 样片中的版式、动态字体、节拍卡点、音效与插件效果均由 AI 通过本工具搭建。下图是渲染出的联系表。
>
> ![contact sheet](docs/media/contact-sheet.jpg)

**下载 v0.4.0**　[Windows x64 正式版 · EXE](https://github.com/panlus/ae-mcp-studio/releases/download/v0.4.0/AE-MCP-Studio-0.4.0-win-x64.exe)　|　[Mac 预览版 · Apple Silicon · DMG](https://github.com/panlus/ae-mcp-studio/releases/download/v0.4.0/AE-MCP-Studio-0.4.0-mac-arm64.dmg)

Mac 预览版适用于 macOS 13.5 及以上。按系统下载一个安装包即可，已内置 Node.js。见[快速开始](#快速开始)和[发行说明及校验值](https://github.com/panlus/ae-mcp-studio/releases/tag/v0.4.0)。

查询分离后的「位置」会按轴返回关键帧和静态值。调整效果前先让 AI 列出当前实例的参数。写入失败时可查看[属性和脚本错误的处理方法](docs/GUIDE.zh-CN.md#检查位置和效果参数)。

Windows 11 上的 AE 2027（`27.0x78`）已实测属性寻址、关键帧、面板权限提示和联系表。AE 2024（`24.2.1`）有项目试用记录。Mac 预览版已通过安装、修复和卸载自动化测试，尚待在 Mac 上联测 AE 和 AI 客户端。

[中文使用指南](docs/GUIDE.zh-CN.md) · [让 AI 帮你安装或更新](docs/AGENT-SETUP.md) · [属性路径契约](docs/PROPERTY-PATHS.md) · [MIT 许可](LICENSE)

---

## 主要功能

| 功能 | 用途 |
|---|---|
| **可编辑动画** | 源码版支持保留关键帧标签和空间轨迹的平移与时间缩放，检查分离位置和已禁用表达式的报错。详见[修改节奏与交接时间线](docs/GUIDE.zh-CN.md#修改节奏与交接时间线)。 |
| **视觉反馈闭环** | `ae_render_visual`：单帧、多时间点**联系表**、1:1 局部放大裁切、像素采样、**洋葱皮**、Alpha 通道视图、**参考图对比 / 差异图**、基于帧序列或 `aerender` 的 H.264 预览视频。支持读取本地图片的客户端可让 AI 看图检查结果。 |
| **音乐与声效** | `ae_audio`：多频段节拍 / BPM 检测 → 合成标记，稀疏音频包络关键帧，SRT/LRC 字幕导入。 |
| **本地素材库集成** | `ae_assets`：索引 Motion Bro `pack.json`、AEViewer 素材包与本地文件夹（`.aep/.ffx/.wav/.mp4`），生成预览条并一键导入。`ae_preset` 检索用户与系统内置 `.ffx` 预设。 |
| **工程保护** | 系统弹窗检测、不劫持当前工程路径的 `.aep` 快照、单步撤销批处理、随机令牌校验的本地回环桥接，可与其他 AE 扩展共存。 |
| **第三方插件守护** | 出图前扫描合成及其预合成。检测到名单内的启用效果时，默认转到 `aerender` 后台抽帧。 |
| **Agent 工艺手册** | `skills/ae-mcp-studio/`：渐进式加载的专业工艺知识库（混合三维预合成、ES3 / AE 2027 踩坑记录、实战笔记），带*纠错提议*机制沉淀经验。 |
| **渲染与任务** | `ae_render_queue` 可启动指定队列项或调用独立 `aerender`。用 `ae_task` 查询进度、按编号取消和找回本次会话的结果。视频交付前核验尺寸、帧率、时长和末帧。 |
| **工具组织** | 27 个工具按对象和任务分类，其中多数工具通过 `action` 选择具体操作。 |

## 工具一览（27 个）

`ae_status` `ae_dialog` `ae_task` `ae_eval_jsx` `ae_project` `ae_comp` `ae_effect` `ae_render_visual` · `ae_layer` `ae_property` `ae_keyframe` `ae_expression` `ae_shape` `ae_text` `ae_mask` `ae_3d` `ae_footage` `ae_item` `ae_marker` `ae_guide` `ae_render_queue` `ae_app` `ae_batch` · `ae_audio` `ae_assets` `ae_preset` `ae_library`

核心特性：Cubic-Bezier 贝塞尔曲线 → AE 速度/影响度转换、三大文字动画器选择器与可变字体轴、`explode_groups` 形状拆组、现代轨道遮罩（Track Matte）、Classic / Advanced 3D / Cinema 4D 渲染器搭配 `hybrid_precomp` 与世界空间 `link_camera`、舞台 LED 多屏切片 `slice_screens`、以及探测未知插件下拉枚举的 `probe_enum`。

**长任务**　开启 `background: true` 后可立即取得 `taskId`。在同一会话用 `ae_task` 的 `status`、`result` 或 `cancel` 操作，超时先查原任务。队列中有条目时可从 `templates` 查本机模板。启动渲染前准备新输出路径，并安装 FFmpeg 和 ffprobe。参见[任务与渲染示例](docs/GUIDE.zh-CN.md#任务与渲染)。

## 系统架构

本地 AI 客户端通过 `stdio` 或 Streamable HTTP 调用 Node 服务。服务通过带令牌的本地 HTTP 连接 CEP 面板，由面板将操作交给 AE 中的 ExtendScript 模块执行。图像和音频处理、后台渲染与系统弹窗检测由 Node 服务协调。

## 快速开始

> **希望由 AI 协助部署源码？** 打开[部署与更新指南](docs/AGENT-SETUP.md)，按系统复制提示词给能执行本机命令、支持本地 MCP 的 AI 助手。

**Windows x64 安装包**

1. 保存工程，关闭 AE 和正在使用该工具的客户端。如装过 `Internal` 测试版，先从 Windows「已安装的应用」卸载它。保留旧源码目录和个人片段。
2. 运行 EXE，默认安装到 `%LOCALAPPDATA%\Programs\AE MCP Studio`，内置 Node.js。首次安装保持默认选项。已有源码版、想切到安装版时才勾选「允许切换已识别的 AE MCP Studio 面板与技能链接」。
3. 在完成页点「复制 AI 接入指令」，交给客户端更新 `ae-studio`。按提示重启客户端并信任该服务。也可从面板复制配置。
4. 重启 AE，勾选「首选项 → 脚本和表达式 → 允许脚本写入文件和访问网络」。打开并保持「窗口 → 扩展 → AE MCP Studio」，请助手调用 `ae_status`，核对工程后开始创作。

开始菜单的「AE MCP Studio → 检测安装」可检查程序文件、面板链接和内置运行环境。导入旧片段、修复与卸载见[使用指南](docs/GUIDE.zh-CN.md#15-更新与卸载)。v0.3.2 原标签用户需手动更新。

**Mac 预览版 · Apple Silicon**

1. 保存工程，退出 AE 和正在使用它的 AI 客户端。打开 `AE-MCP-Studio-0.4.0-mac-arm64.dmg`，若拿到的是同名 ZIP，请在 Mac 上用 Finder 解压。双击里面的 `AE MCP Studio.app`，按向导安装到 `~/Applications`。无需另外安装 Node.js、npm 或 Git。
2. 复制 AI 接入指令交给客户端。重启 AE，允许脚本写入文件和访问网络，打开「窗口 → 扩展 → AE MCP Studio」，用 `ae_status` 核对当前工程。
3. 再次打开已安装的应用可检测安装、导入旧版数据或卸载。应用尚未经过 Apple 开发者签名和公证。详见[中文指南](docs/GUIDE.zh-CN.md#15-更新与卸载)。

**手动安装源码**　准备 Git、Node.js 20.9.0 或以上版本（推荐 22 或 24）、npm 和 After Effects（推荐 2025 或更高版本）。在 AE 的「首选项 → 脚本和表达式」中勾选「允许脚本写入文件和访问网络」（`Allow Scripts to Write Files and Access Network`）。

在 AE 界面中为原生图形输出单帧或联系表无需 FFmpeg。音频解码、MP4 预览和 `aerender` 后台抽帧需要 FFmpeg。

先在终端取得当前主分支的源码。

```bash
git clone https://github.com/panlus/ae-mcp-studio.git
cd ae-mcp-studio
```

| 系统 | 在仓库目录中安装 | 后续更新 |
| --- | --- | --- |
| Windows PowerShell | `powershell -ExecutionPolicy Bypass -File .\scripts\install.ps1` | `powershell -ExecutionPolicy Bypass -File .\scripts\update.ps1` |
| macOS 终端 | `bash ./scripts/install.sh` | `bash ./scripts/update.sh` |

脚本按需安装依赖、打开 CEP 调试模式（`PlayerDebugMode`），并链接面板和 AI 工艺手册。`main` 直接使用 AE 内置 CEP 接口，无需下载 `CSInterface.js`。请保留安装目录，重启 AE 后打开「窗口 → 扩展 → AE MCP Studio」，使用期间保持面板打开。

**源码版配置示例**　独立安装版请直接使用向导或面板复制的配置，保留内置 Node.js 的完整路径。使用本地 `stdio` 时，客户端会按需启动服务。以下示例适用于采用 `mcpServers` 的 JSON 配置。请将示例路径改为实际的绝对路径，将 `ae-studio` 合并到已有服务列表中。其他格式见 [AI 辅助部署指南](docs/AGENT-SETUP.md)。

```json
{
  "mcpServers": {
    "ae-studio": {
      "command": "node",
      "args": ["/absolute/path/to/ae-mcp-studio/server/index.mjs"]
    }
  }
}
```

也可运行 `npm run start:http` 使用 Streamable HTTP，地址为 `http://127.0.0.1:47930/mcp`。

**单开 AE 的连接检查**　调用 `ae_status`。只有面板可达时 `connected` 才为真。查看 `diagnostics.projectConfirmed` 确认本次是否读到工程，再看 `ready` 和 `diagnostics.issues`。面板显示上次读取结果，切换工程后请重新查询。[故障定位与记录](docs/GUIDE.zh-CN.md#单开-ae-连接诊断)

**切换工程**　每个 MCP 会话首次编辑前，先调用 `ae_status` 或 `ae_project(action="info")` 核对目标。另存为、恢复快照、重开工程或重连面板后，旧指令会停止。重新读取并定位合成和图层，再发起新操作。普通保存、只创建快照或切换合成无需重新确认工程。更新源码后请关闭并重新打开面板，重启客户端的 MCP 服务。

**首次验证**　完全退出并重新打开 AI 客户端，在 AE 中打开一个合成。等面板显示「就绪 / READY」后，发给助手下面这段话。

> 请先调用 `ae_status`，读取当前合成的名称、分辨率、时长和图层数。确认后新建一个 5 秒的独立合成，画一个圆，在第 0 秒和第 4 秒各设置一个原生贝塞尔位置关键帧，让圆从左向右移动，起步和停止都有缓动。请用 `ae_render_visual` 输出第 0、2、4 秒的联系表，告诉我图片路径。保留原合成不变，不要自动保存工程。

## 第三方插件兼容策略

测试机上曾出现添加或渲染 Red Giant Universe 时 AE 界面无响应的情况。Deep Glow 2、BCC、Sapphire 和 Trapcode 在该环境中可用。当前的默认处理方式如下。

- `ae_effect add` 拒绝添加名单内的插件（`GUI_HAZARD_EFFECT`，可用 `allowHazard: true` 覆盖）。
- `ae_render_visual` 检测到启用的名单内效果时，转用独立的 `aerender` 进程和 FFmpeg 抽帧。先将最新改动保存到磁盘。
- 其他第三方插件在 AE 界面中添加或渲染时，会临时允许对话框显示。

可在 `%APPDATA%\ae-mcp-studio\config.json`（macOS 为 `~/Library/Application Support/ae-mcp-studio/config.json`）中自定义名单。

```json
{ "guiHazardPatterns": ["^Universe_", "^RG_UNI_", "^MX_UNI_", "^uni\\."] }
```

设为 `[]` 即可关闭该防护。如需使用无界面 AE 批量加载此类插件，请先关闭 AE 界面再运行 `AfterFX.com -noui -r your_pass.jsx`（Windows）。完整示例见 [中文使用指南](docs/GUIDE.zh-CN.md)。

## 安全说明

- `ae_eval_jsx` 会以当前用户权限执行任意 ExtendScript 代码，请仅连接可信的 AI 客户端。
- CEP 桥接仅监听 `127.0.0.1`，并在 `%TEMP%/ae-mcp-studio-bridge.json` 中使用每次启动随机生成的访问令牌。
- Streamable HTTP 模式默认绑定 `127.0.0.1`，请勿暴露到公网或不可信局域网接口。

## 开发与测试

```bash
npm test                     # 单元测试 + MCP 握手 + JSX 词法检查
node scripts/aerender-frames-smoke.mjs <project.aep> <comp> 0 0.5   # 不开 AE 界面测试 aerender 出帧通路
```

Windows x64 维护者使用 Git、Node.js 24、npm 和 Inno Setup 6，运行 `npm run build:win-installer` 生成安装程序。另有 `npm run build:win-runtime` 用于独立运行验证。见[构建说明](docs/ROADMAP.md#5-版本沿革与验证范围)和[第三方材料](THIRD_PARTY_NOTICES.md)。

修改 JSX 后可在面板点击 **Reload JSX** 或调用 `ae_project(action="reload_jsx")` 热重载。修改服务端代码后需重启 MCP 客户端连接。架构与版本沿革（中文）：[docs/ROADMAP.md](docs/ROADMAP.md)。

## 致谢（Acknowledgements）

由 Panlus Jing 联合 AI 结对编程构建。架构与 Agent 工作流设计吸收并参考了开源 MCP 及 After Effects 自动化社区的公开经验，包括 [Dakkshin/after-effects-mcp](https://github.com/Dakkshin/after-effects-mcp)、[kumoproductions/mcp-aftereffects](https://github.com/kumoproductions/mcp-aftereffects)、[Engine-Room-Games/after-effects-mcp](https://github.com/Engine-Room-Games/after-effects-mcp) 与 [figma/mcp-server-guide](https://github.com/figma/mcp-server-guide)。

### 第三方声明

- AE CEP 面板直接调用 Adobe CEP 运行时原生接口（`window.__adobe_cep__`），不再依赖或要求手动下载 `CSInterface.js`（详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)）。
- [`cep/jsx/vendor/json2.js`](cep/jsx/vendor/json2.js) — Douglas Crockford（Public Domain）。
- 核心 Node 依赖：`@modelcontextprotocol/sdk`、`zod`、`sharp`、`fft.js`、`music-tempo`、`srt-parser-2`。

## 开源许可（License）

项目自有代码采用 [MIT](LICENSE) 许可，版权所有 © 2026 Panlus Jing。第三方组件适用其各自的[许可与声明条款](THIRD_PARTY_NOTICES.md)。
