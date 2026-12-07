# After Effects MCP Studio
[![M8ven Verified](https://m8ven.ai/badge/mcp/panlus-ae-mcp-studio-myzggd?variant=verified&v=ba9d2be907a3ee6823d999699d756789)](https://m8ven.ai/mcp/panlus-ae-mcp-studio-myzggd?s=readme)

简体中文 | [English](README.en.md)

**让 AI Agent 带着「眼睛」和「耳朵」操控 Adobe After Effects。**
一套面向专业动态设计与后期制作的 MCP 服务器 + CEP 面板：建合成、做关键帧动画、写表达式、按音乐节拍卡点、检索调用本地素材包，并在交付前**自己出图检查画面**（联系表、洋葱皮、参考图对比、aerender 预览）。

![demo](docs/media/demo.gif)

> 上方样片由 AI Agent 通过本工具端到端完成搭建（版式、动态字体、节拍卡点、音效、Deep Glow / BCC / Sapphire 画面风格化），并由其自行渲染联系表验收：
>
> ![contact sheet](docs/media/contact-sheet.jpg)

**状态：** v0.3.2 · Windows 11 + After Effects 2025–2027（v0.3.2 属性寻址与关键帧修复已在 AE 2027 `27.0x78` 无界面隔离环境实测通过）· macOS 代码路径已编写但**尚未在真机硬件验证** · MIT

📖 **完整中文使用指南：[docs/GUIDE.zh-CN.md](docs/GUIDE.zh-CN.md)** · 🤖 **零基础 / AI 助手一键部署与更新提示词：[docs/AGENT-SETUP.md](docs/AGENT-SETUP.md)**

---

0.3.2 汇总了队列、关键帧与渲染修复、契约测试以及 Skill 文档对齐，按既有接口规格独立重写了属性路径解析器，并完善了开源许可与第三方合规边界；本版未新增创作类工具。详见 [更新日志](CHANGELOG.md) 与 [属性路径契约](docs/PROPERTY-PATHS.md)。发布后已补充运行离线测试套件，并在隔离无界面 AE 2027（`27.0x78`）宿主中实测验证属性寻址与关键帧修复。

## 为什么再做一套 AE MCP？

| | |
|---|---|
| **视觉反馈闭环** | `ae_render_visual`：单帧、多时间点**联系表**、1:1 局部放大裁切、像素采样、**洋葱皮**、Alpha 通道视图、**参考图对比 / 差异图**、基于帧序列或 `aerender` 的 H.264 预览视频。让 Agent 自己看结果改稿。 |
| **音乐与声效** | `ae_audio`：多频段节拍 / BPM 检测 → 合成标记，稀疏音频包络关键帧，SRT/LRC 字幕导入。 |
| **本地素材库集成** | `ae_assets`：索引 Motion Bro `pack.json`、AEViewer 素材包与本地文件夹（`.aep/.ffx/.wav/.mp4`），生成预览条并一键导入。`ae_preset` 检索用户与系统内置 `.ffx` 预设。 |
| **生产级安全边界** | 4 秒级系统弹窗看门狗、不劫持当前工程路径的 `.aep` 快照、单步撤销批处理、随机令牌校验的本地回环桥接，可与其他 AE 扩展共存。 |
| **第三方插件守护** | GUI 渲染前先扫描渲染树；已知会导致界面卡死的插件（默认：Red Giant Universe）会拒绝 GUI 渲染或自动路由至 `aerender`。Deep Glow、BCC、Sapphire、Trapcode 均可正常使用。 |
| **Agent 工艺手册** | `skills/ae-mcp-studio/`：渐进式加载的专业工艺知识库（混合三维预合成、ES3 / AE 2027 踩坑记录、实战笔记），带*纠错提议*机制沉淀经验。 |
| **精简的工具面** | 以 26 个领域工具 + `action` 枚举替代上百个碎片化工具——更省上下文，更少误调用。 |

## 工具一览（26 个）

`ae_status` `ae_dialog` `ae_eval_jsx` `ae_project` `ae_comp` `ae_effect` `ae_render_visual` · `ae_layer` `ae_property` `ae_keyframe` `ae_expression` `ae_shape` `ae_text` `ae_mask` `ae_3d` `ae_footage` `ae_item` `ae_marker` `ae_guide` `ae_render_queue` `ae_app` `ae_batch` · `ae_audio` `ae_assets` `ae_preset` `ae_library`

核心特性：Cubic-Bezier 贝塞尔曲线 → AE 速度/影响度转换、三大文字动画器选择器与可变字体轴、`explode_groups` 形状拆组、现代轨道遮罩（Track Matte）、Classic / Advanced 3D / Cinema 4D 渲染器搭配 `hybrid_precomp` 与世界空间 `link_camera`、舞台 LED 多屏切片 `slice_screens`、以及探测未知插件下拉枚举的 `probe_enum`。

## 系统架构

```
AI 客户端 ⇄ MCP (stdio | Streamable HTTP) ⇄ Node 服务端 ⇄ HTTP + Token (127.0.0.1) ⇄ CEP 面板 ⇄ ExtendScript (严格 ES3 模块)
                                                └─ sharp · ffmpeg · fft · aerender · 系统弹窗看门狗
```

## 快速开始

> **不懂代码或命令行？** 直接打开 **[新手 AI 辅助部署与更新指南](docs/AGENT-SETUP.md)**，复制一整段提示词发给你的本地 AI 助手（DeepSeek Harness / Antigravity / Cursor / Codex / Claude Code 等），由它自动完成环境检查、安装、MCP 配置与后续更新。

**环境要求：** Node.js 18+（已测试 22/24）、After Effects 2025+、`PATH` 中包含 `ffmpeg`（可选，仅音频分析与 MP4 预览需要）。**AE 必做设置：** 务必开启 **首选项 → 脚本和表达式 → 允许脚本写入文件和访问网络**（`Allow Scripts to Write Files and Access Network`），详见[中文使用指南](docs/GUIDE.zh-CN.md)。

```powershell
git clone https://github.com/panlus/ae-mcp-studio.git
cd ae-mcp-studio
powershell -ExecutionPolicy Bypass -File .\scripts\install.ps1   # macOS: bash ./scripts/install.sh
```

安装脚本会自动检查环境、按需安装依赖、开启 CEP `PlayerDebugMode`（因面板未签名），将 `cep/` 链接至系统的 CEP 扩展目录，并将工艺手册链接至 `~/.agents/skills/`（面板直接调用 AE CEP 运行时原生接口，**无需手动下载 `CSInterface.js`**）。重启 AE 后打开 **窗口 → 扩展 → AE MCP Studio**，面板右上角支持一键切换 **中 / EN**，顶部也会自动检测脚本写入权限是否开启。

后续更新代码只需运行 `scripts/update.ps1`（macOS：`bash ./scripts/update.sh`）或直接发更新提示词给 AI 助手。

在你的 MCP 客户端配置中添加服务端：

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

如需使用 Streamable HTTP 模式：运行 `npm run start:http` → `http://127.0.0.1:47930/mcp`。

然后直接让 Agent 开始干活：*「先用 `ae_status` 检查连接，然后在当前合成做一个 10 秒的动态字体开场并出联系表给我看。」*

## 第三方插件兼容策略

部分第三方插件在通过脚本从 AE 图形界面添加或渲染时会导致主线程永久卡死。在参考测试机上表现为 **Red Giant Universe**（其本地授权服务连接失败），而 Deep Glow 2、BCC、Sapphire 和 Trapcode 均工作正常。因此本工具默认：

- 拒绝在 GUI 中直接添加高风险插件（`GUI_HAZARD_EFFECT`，可传 `allowHazard: true` 显式覆盖）；
- 拦截包含这些插件的 GUI 帧渲染，并由 `ae_render_visual` 自动切至独立进程 **aerender** 出帧（需先保存工程）；
- 其余第三方插件在临时解除对话框屏蔽后正常在 GUI 中添加与渲染。

可在 `%APPDATA%\ae-mcp-studio\config.json`（macOS 为 `~/Library/Application Support/ae-mcp-studio/config.json`）按用户自定义名单：

```json
{ "guiHazardPatterns": ["^Universe_", "^RG_UNI_", "^MX_UNI_", "^uni\\."] }
```

设为 `[]` 即可关闭该防护。如需使用无界面 AE 批量加载此类插件，请先关闭 AE 界面再运行 `AfterFX.com -noui -r your_pass.jsx`（Windows 平台下 `AfterFX.exe -noui -r` 不会执行脚本）。完整示例见 [中文使用指南](docs/GUIDE.zh-CN.md)。

## 安全说明

- `ae_eval_jsx` 会以当前用户权限执行任意 ExtendScript 代码，请仅连接可信的 AI 客户端。
- CEP 桥接仅监听 `127.0.0.1`，并在 `%TEMP%/ae-mcp-studio-bridge.json` 中使用每次启动随机生成的访问令牌。
- Streamable HTTP 模式默认绑定 `127.0.0.1`，请勿暴露到公网或不可信局域网接口。

## 开发与测试

```bash
npm test                     # 单元测试 + MCP 握手 + 全部 .jsx 的严格 ES3 静态检查
node scripts/aerender-frames-smoke.mjs <project.aep> <comp> 0 0.5   # 不开 AE 界面测试 aerender 出帧通路
```

修改 JSX 后可在面板点击 **Reload JSX** 或调用 `ae_project(action="reload_jsx")` 热重载；修改服务端代码后需重启 MCP 客户端连接。内部路线图（中文）：[docs/ROADMAP.md](docs/ROADMAP.md)。

## 致谢（Acknowledgements）

由 Panlus Jing 联合 AI 结对编程构建。架构与 Agent 工作流设计吸收并参考了开源 MCP 及 After Effects 自动化社区的公开经验，包括 [Dakkshin/after-effects-mcp](https://github.com/Dakkshin/after-effects-mcp)、[kumoproductions/mcp-aftereffects](https://github.com/kumoproductions/mcp-aftereffects)、[Engine-Room-Games/after-effects-mcp](https://github.com/Engine-Room-Games/after-effects-mcp) 与 [figma/mcp-server-guide](https://github.com/figma/mcp-server-guide)。

### 第三方声明
- AE CEP 面板直接调用 Adobe CEP 运行时原生接口（`window.__adobe_cep__`），不再依赖或要求手动下载 `CSInterface.js`（详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)）。
- [`cep/jsx/vendor/json2.js`](cep/jsx/vendor/json2.js) — Douglas Crockford（Public Domain）。
- 核心 Node 依赖：`@modelcontextprotocol/sdk`、`zod`、`sharp`、`fft.js`、`music-tempo`、`srt-parser-2`。

## 开源许可（License）

项目自有代码采用 [MIT](LICENSE) 许可，版权所有 © 2026 Panlus Jing；第三方组件适用其各自的[许可与声明条款](THIRD_PARTY_NOTICES.md)。
