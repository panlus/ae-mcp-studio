# After Effects MCP Studio 使用指南

[简体中文 README](../README.md) | [English README](../README.en.md)

> 本页适用于 [AE MCP Studio 0.4.0](../CHANGELOG.md)。Windows x64 可以直接使用单文件安装包，Apple Silicon Mac 提供预览安装包，待 Mac 实机联测。内部版在 Windows 与 AE `26.0x67` 上试过 WorkBuddy 接入、原生关键帧回读和联系表。AE `27.0x78` 有源码联测记录。

通过 AE MCP Studio，你可以让支持本地 MCP 的 AI 助手在 After Effects 中建合成、做动画、写表达式、按音乐卡点、调用本地素材包，并出图检查结果。

已有 Windows 安装包时直接看第 1 节。需要 AI 助手部署源码时，按操作系统复制[部署与更新提示词](AGENT-SETUP.md)。

> [!IMPORTANT]
> **首次使用请开启 AE 脚本读写和网络权限**
>
> - **Windows**：`编辑 → 首选项 → 脚本和表达式`（英文版：`Edit → Preferences → Scripting & Expressions`）
> - **macOS**：`After Effects → 设置/首选项 → 脚本和表达式`（英文版：`After Effects → Settings / Preferences → Scripting & Expressions`）
>
> 务必勾选 **「允许脚本写入文件和访问网络」**（`Allow Scripts to Write Files and Access Network`），点「确定」（必要时重启 AE）。
>
> 若面板上出现黄色权限提示，请确认上述设置后点「重载 JSX」。即使 `ae_status` 显示已连接，权限关闭时出图、保存工程和设置渲染输出仍可能失败。

---

## 1. 安装与验证

### 1.1 准备环境

- 安装 After Effects（推荐 2025 或更高版本），开启上方的脚本权限。
- 从源码安装时，准备 Git、npm 和 Node.js 20.9.0 或以上版本（推荐 22 或 24）。安装脚本会检查 Node.js 版本。
- 在 AE 界面中为原生图形输出单帧或联系表无需 FFmpeg。音频解码、MP4 预览和 `aerender` 后台抽帧需要 FFmpeg。视频渲染验片还需要 ffprobe。需要时将 `ffmpeg`、`ffprobe` 所在的目录加入 PATH，Windows 可用 `winget install Gyan.FFmpeg` 安装。

### 1.2 安装面板与服务

**Windows x64 独立版**

1. 保存工程，退出 AE 和使用此工具的客户端。装过名称带 `Internal` 的测试版时，先在 Windows「设置 → 应用 → 已安装的应用」卸载测试版。
2. 运行 `AE-MCP-Studio-0.4.0-win-x64.exe`，默认目录是 `%LOCALAPPDATA%\Programs\AE MCP Studio`。可以选择其他空目录。安装只对当前用户生效，无需另装 Node.js、npm 或 Git。请保留旧源码目录，避免将安装位置选到其中。
3. 首次安装保持默认选项。从源码版切换时，勾选「允许切换已识别的 AE MCP Studio 面板与技能链接」。卸载独立版时，程序会尝试恢复仍然有效的原链接。切换后要在客户端更新启动路径。
4. 在安装完成页复制接入指令，按第 1.3 节配置客户端。重启 AE，打开「窗口 → 扩展 → AE MCP Studio」并保持面板打开。开始菜单的「AE MCP Studio → 检测安装」可检查程序、链接、CEP 调试设置和内置运行环境。

以下克隆与安装命令仅用于源码部署。

**Mac 独立版（预览）**

适用于 macOS 13.5 及以上的 Apple 芯片 Mac。安装程序和运行环境仅支持 ARM64。程序未通过 Apple Developer ID 签名与公证，系统可能阻止首次打开。源码安装仍可用。

1. 退出 AE 和使用此服务的客户端。打开 DMG，或在 Mac 上用 Finder 解压 `AE-MCP-Studio-0.4.0-mac-arm64.zip`。双击其中的 `AE MCP Studio.app`，在向导中点「安装」。安装位置为 `~/Applications/AE MCP Studio.app`，无需手动拖入应用程序目录。
2. 向导为当前用户启用 CEP 调试并链接面板与制作手册。识别到原有源码链接时，核对目标后再确认切换。保留原目录以便导入旧片段和恢复链接。
3. 选择「复制 AI 接入指令」，交给客户端。重启 AE，启用脚本文件和网络访问，打开「窗口 → 扩展 → AE MCP Studio」。在客户端调用 `ae_status` 核对工程。完成安装后可推出磁盘映像。

**源码安装**　在终端中克隆仓库并进入安装目录。

```bash
git clone https://github.com/panlus/ae-mcp-studio.git
cd ae-mcp-studio
```

按系统运行对应的安装命令。

| 系统 | 安装命令 | 面板链接位置 |
| --- | --- | --- |
| Windows PowerShell | `powershell -ExecutionPolicy Bypass -File .\scripts\install.ps1` | `%APPDATA%\Adobe\CEP\extensions\com.aemcp.studio` |
| macOS 终端 | `bash ./scripts/install.sh` | `~/Library/Application Support/Adobe/CEP/extensions/com.aemcp.studio` |

脚本按需安装依赖、打开 CEP 调试模式（`PlayerDebugMode`），并链接面板和 AI 工艺手册。`main` 直接使用 AE 内置 CEP 接口，无需下载 `CSInterface.js`。请保留安装目录，重启 AE 后打开「窗口 → 扩展 → AE MCP Studio」，使用期间保持面板打开。

面板的英文菜单路径为 `Window → Extensions → AE MCP Studio`。工艺手册链接位于 `~/.agents/skills/ae-mcp-studio`。面板使用的原生接口见[第三方说明](../THIRD_PARTY_NOTICES.md)。

### 1.3 接入 AI 客户端

**独立版接入**　安装完成页和 AE 面板都提供「复制 AI 接入指令」和「复制 MCP 配置」。前者交给当前助手，后者用于手动合并。独立版请保留配置中的内置 Node.js 路径和启动参数。复制不会改写客户端设置。关闭向导后，随时可重开面板接入。

使用 WorkBuddy 时，如工具列表没有刷新，请从托盘彻底退出后重启，在 MCP 设置里信任并连接 `ae-studio`，再新建会话。确认配置中的路径指向同一个安装目录。

**仅源码版**　源码安装脚本会打印配置示例。使用本地 `stdio` 时，客户端会按需启动服务。以下示例适用于采用 `mcpServers` 的 JSON 配置。请将示例路径改为实际的绝对路径，将 `ae-studio` 合并到已有服务列表中。其他格式见 [AI 辅助部署指南](AGENT-SETUP.md)。

```json
{
  "mcpServers": {
    "ae-studio": {
      "command": "node",
      "args": ["D:/path/to/ae-mcp-studio/server/index.mjs"]
    }
  }
}
```

如果客户端使用 Streamable HTTP，请在仓库目录执行 `npm run start:http`，保持服务运行并连接 `http://127.0.0.1:47930/mcp`。

### 1.4 做一次端到端测试

完全退出并重新打开 AI 客户端，打开一个已有合成。等面板显示「就绪 / READY」后，发给助手下面这段话。

> 请先调用 `ae_status`，读取当前合成的名称、分辨率、时长和图层数。确认后新建一个 5 秒的独立合成，画一个圆，在第 0 秒和第 4 秒各设置一个原生贝塞尔位置关键帧，让圆从左向右移动，起步和停止都有缓动。请用 `ae_render_visual` 输出第 0、2、4 秒的联系表，告诉我图片路径。保留原合成不变，不要自动保存工程。

按顺序检查结果。

1. **读取工程**　核对助手读出的合成信息。`connected: true` 只说明桥接已响应。可从 `diagnostics.issues` 查看报错和修复建议。若 `hostStatus.activeComp` 为空，先激活要读取的合成，关闭弹窗，等 AE 空闲后重试。
2. **编辑动画**　在新合成中展开圆形图层的「位置」。应有两个原生关键帧，播放或查看速度曲线可检查缓动。
3. **输出预览**　打开助手返回的图片路径，确认三个时刻圆形分别位于左侧、中间和右侧。联系表只展示取样时刻的画面。

### 1.5 更新与卸载

**检查更新**　面板会检查 GitHub 正式发行版，也可点击版本号手动检查。独立版匹配到安装包时，下载后请自行运行。Git 源码版可复制 AI 更新指令，源码 ZIP 按提示下载和迁移。面板不会在后台安装更新。`v0.3.2` 原标签没有在线提醒，首次升级请主动查看[更新指引](AGENT-SETUP.md)。

**Mac 独立版**　先退出 AE 和使用此服务的客户端。再次打开下载包里的应用，选择「更新或修复」。卸载时打开 `~/Applications/AE MCP Studio.app` 选择「卸载」，按提示移除客户端里的 `ae-studio` 配置。向导保留个人数据，并恢复仍由本安装管理的原链接和 CEP 调试偏好。直接把应用拖进废纸篓会留下链接。

Windows 独立版修复、升级或卸载前，请保存工程并退出 AE 和正在使用该安装的 AI 客户端。安装中断或提示占用时，解除占用后用同一安装包在原目录重试。卸载请从 Windows「已安装的应用」进入。卸载会保留个人片段、素材来源和外部客户端中的配置。停止使用时，请在客户端移除 `ae-studio`。

以下命令仅适用于源码部署。更新前保存工程。使用 Git 安装且没有本地修改时，在仓库目录运行下表中的更新命令。更新后重新打开面板并重启 AI 客户端。

| 系统 | 更新 | 移除 CEP 面板链接 |
| --- | --- | --- |
| Windows PowerShell | `powershell -ExecutionPolicy Bypass -File .\scripts\update.ps1` | `powershell -ExecutionPolicy Bypass -File .\scripts\uninstall.ps1` |
| macOS 终端 | `bash ./scripts/update.sh` | `bash ./scripts/uninstall.sh` |

源码卸载脚本只移除 CEP 面板链接。客户端中的 `ae-studio` 配置、工艺手册链接、CEP 调试设置和安装目录均保留。删除旧安装目录前，先核对个人片段和素材来源是否已迁移，并移除仍指向旧目录的配置和链接。

### 1.6 个人片段与素材来源

新版面板和服务端共用个人目录。原地更新后，首次打开片段库或读取素材来源时会从旧版 `library/user` 导入。原件会保留。遇到冲突或异常文件，导入会暂停，当前片段库与素材来源仍可用。按提示核对旧文件，解决后重新导入，或重启面板和服务。导入中途停止时可重试，已写入的相同内容将跳过。

| 系统 | 个人目录，备份时保留 | 索引目录，可重建 |
| --- | --- | --- |
| Windows | `%APPDATA%\ae-mcp-studio` | `%LOCALAPPDATA%\ae-mcp-studio\cache` |
| macOS | `~/Library/Application Support/ae-mcp-studio` | `~/Library/Caches/ae-mcp-studio` |

个人目录下，`snippets` 存放片段，`settings/asset-roots.json` 保存素材来源，`imports` 按旧目录记录已导入的文件名。再次导入只补充新增文件，已导入文件的修改不会同步，已在新版删除的片段也不会恢复。素材文件保留在原位置。需要重建索引时，请让助手调用 `ae_assets` 的 `index` 操作。

**Windows x64 独立版**　在开始菜单打开「AE MCP Studio → 导入旧版数据」。未识别旧安装时，输入或拖入旧版文件夹，核对预览后按 Y 确认。原件保留。

**Mac 独立版**　打开已安装的应用，选「导入旧版数据」，选择旧版程序目录，核对片段和素材来源数量后确认。

**Windows 维护者验证 ZIP**　仅在使用单独构建的测试 ZIP 时，完整解压后双击「01 检测独立运行」。待工具、内置片段、临时个人片段读写和文字预览均通过后，可在 AE 打开已有面板，再双击「02 检测 AE 连接」。换目录升级时，可把旧版文件夹拖到「03 导入旧版数据」上，先检查识别结果，再按 Y 确认。若旧面板与服务端分开安装，两个目录都要检查。验证包不会安装面板或配置客户端。

---

## 2. 工具一览（27 个）

| 类别 | 工具 | 常用操作 |
|---|---|---|
| 连接与安全 | `ae_status` `ae_dialog` `ae_task` `ae_project` | 状态检查、弹窗检测、任务查询和取消、保存、快照、回滚、热重载 JSX |
| 合成与时间 | `ae_comp` `ae_marker` `ae_guide` `ae_render_queue` | 新建/修改合成、体检、标记、参考线、渲染队列、LED 拼屏切片 |
| 图层与动画 | `ae_layer` `ae_property` `ae_keyframe` `ae_expression` `ae_text` `ae_shape` `ae_mask` `ae_3d` | 建层、属性读写、贝塞尔缓动、表达式（含验错）、文字动画器、形状、蒙版、三维/摄像机 |
| 插件与素材 | `ae_effect` `ae_preset` `ae_assets` `ae_footage` `ae_item` `ae_library` | 加特效与调参、探测下拉选项、预设、素材包检索导入、素材替换、项目分箱、片段库 |
| 视觉与音频 | `ae_render_visual` `ae_audio` | 单帧、联系表、局部放大、像素采样、洋葱皮、和参考图对比、预览视频。节拍分析、音频包络、字幕导入 |
| 兜底 | `ae_eval_jsx` `ae_batch` `ae_app` | 执行任意 ES3 脚本、批量合成一步撤销、清缓存、菜单命令 |

### 任务与渲染

用 `ae_status` 确认工程。更新源码后重开面板并重启 AI 客户端。视频核验需要 FFmpeg 和 ffprobe。用 `ae_render_queue` 的 `templates` 查本机模板名，明确输出容器和是否需要 Alpha。模板列表取自已有队列项。队列为空时，可先用 `add` 将目标合成入队，查完模板再用 `item_set` 设置模板和文件路径。示例中的合成 ID、队列序号和路径请换成本机读数。

**前台队列**　`add` 添加队列项，`render: true` 只勾选。用 `list` 确认只有目标项勾选，再用 `start`。启动前会再次检查合成、路径、区间、Solo 和其他勾选项，保留原有队列选择。若需直接停止已经开始的 AE 前台渲染，在 AE 的渲染队列里操作。

```json
{"action":"start","index":1,"comp":"@id:42","outputPath":"D:/Outputs/scene-01.mov","background":true,"requestKey":"scene-01-v1"}
```

**后台渲染**　`aerender` 从磁盘读取工程，请先保存最新修改，确保合成名称唯一。例中仅渲染从第 2 秒开始的 3 秒内容。工具会检查 AE 与渲染程序的主次版本、磁盘工程是否改变和输出文件。若视频已生成但验证或发布失败，检查错误里的 `details.recoveryPath`。

```json
{"action":"aerender","comp":"@id:42","outputPath":"D:/Outputs/scene-02.mov","rsTemplate":"最佳设置","omTemplate":"具有 Alpha 的高品质","timeSpanStart":2,"timeSpanDuration":3,"background":true,"requestKey":"scene-02-v1"}
```

两条路径都使用新的单视频文件，核对帧率、尺寸、时长、实际解码帧数和末帧。序列帧、多输出模块及需要缩放或改帧率的自定义模板可在 AE 界面中渲染。`ae_render_visual(preview_video)` 生成检查用 MP4，请指定新文件或省略路径。预览的 `endTime` 不含该时刻。

**查询和取消**　`background` 决定是否立即返回任务号。前台队列也可立即取得任务号。渲染、视觉检查、`ae_batch`、`ae_eval_jsx` 支持该参数。可选的 `requestKey` 用于识别重复请求，在同一会话、同一工程且原记录仍保留时，重复提交相同参数只返回原任务状态。

| `ae_task` 的 action | 用法 |
|---|---|
| `list` | 查看当前会话的活动任务和近期记录。 |
| `status` | 传入 `taskId` 查看进度。已观测到文件增长时可见字节数。 |
| `cancel` | 按 `taskId` 撤回排队请求、停止后续步骤或结束本次独立渲染进程。已进入 AE 的操作等待安全停止点，已完成的步骤保留。 |
| `result` | 按 `taskId` 取回已完成的结果或失败原因，包括核验数据。批处理进度使用从 0 开始的步骤序号。 |

超时先看 `details.taskId` 或 `list`。`awaiting_callback` 表示仍在等原回调，`unknown` 表示需回查工程和文件。AE 前台渲染期间请求取消，队列仍可能正常完成并进入验片，以最终状态为准。进入 `verifying` 后调用 `ae_task(cancel)` 会停止验片并保留文件，结果中 `details.render.status` 为 `DONE`、`details.verified` 为 `false`。任务历史保存在会话内存，最多保留最近完成的 48 项，结果较大时数量会减少。关闭会话后无法取回记录。

---

## 3. 推荐工作流

### 3.1 和 AI 协作的基本节奏

1. **先看现状**　让 AI 先调 `ae_status` 和 `ae_comp(info)`，不要让它凭空猜。
2. **重要操作前快照**　`ae_project(action="snapshot")`，在原地保存后另复制一份带时间戳的 `.aep`，不会改动你当前打开的工程路径。
3. **分步搭建，每步出图**　通过 `ae_render_visual(action="contact_sheet", times=[...])` 输出联系表。若客户端不能直接读取图片，请按返回路径打开查看。
4. **检查表达式**　使用了表达式时，收尾前运行 `ae_expression(action="validate")`。
5. **稳定后再存版本**　例如另存为 `xxx_v2.aep`，不要覆盖原工程。

**处理已有动画和恢复快照**（含工程保护修复的源码版）

- 有多个同名蒙版时，先让 AI 列出蒙版，按序号选择。蒙版或音频包络已有动画时，说清「替换整条动画」或「合并到原有动画」。合并会更新相同时刻的键。替换会重设原有关键帧的插值和标签，想保留原有动画细节时可选合并。
- 删除时间线标记时，使用刚读出的序号或实际时间。AE 可能微调你输入的小数秒，找不到时请先刷新列表。
- 批处理中有一步失败时，先看哪些步骤已经完成。若提示恢复不完整，先在 AE 核对受影响的属性。已完成的其他步骤可能保留，重试前先确认图层、形状或效果是否已创建。保存、快照、恢复、抽帧和重启请单独执行。
- 恢复时，让 AI 列出快照并选中具体一份。工具会打开独立工作副本。当前工程有未保存的改动时，先保存。未命名的工程请先指定一个新文件名。如果曾手动打开快照原件，先另存到快照目录外的新文件，再继续编辑。

#### 检查位置和效果参数

以下适用于含分轴读取改进的源码版。

- **位置**　用 `ae_keyframe(action="get", property="position")` 查询指定图层。未分离时读 `keys`。分离时分别看 `axes.x`、`axes.y` 和三维图层的 `axes.z`。各轴的时间可以不同。某轴无键时看 `currentValue`，有表达式时它只代表当前时刻。若出现 `partial: true`，检查对应轴的 `error`。
- **不透明度和描边**　图层不透明度用 `opacity` 或 `ADBE Transform Group.ADBE Opacity`。在 `ae_shape` 的描边参数中用 `ADBE Vector Stroke Width`。`strokeWidth` 属于 `ae_layer` 创建形状的入口。
- **效果**　先用 `ae_effect(list)` 读实例的名称、`matchName`、类型、启用状态、可用范围与已有动画。Ramp 起点的参数表可写成 `{"ADBE Ramp-0001":[960,520]}`。键名本身多带引号时，工具会在核实后给出 `suggestedKey`，由调用方确认后修改。
- **部分写入**　遇到 `EFFECT_SET_FAILED` 先看 `written` 和 `results`。`phase: "lookup"` 表示未进入写入，`"write"` 表示写入时出错、结果待确认，`"readback"` 表示写入已返回、后续读取失败。若状态为 `unknown`，批处理会停止，先读回现场再决定下一步。
- **自定义 JSX**　面板会显示可定位的用户代码行号。语法错误表示脚本体尚未运行，按 ES3 语法修正。运行时错误或超时后先检查已有改动，避免重复建层。辅助函数内部报错时可能没有对应的用户代码行。

#### 修改节奏与交接时间线

以下适用于含关键帧时间调整改进的源码版。

- 常规位移、缩放、旋转、不透明度和效果动画优先用少量原生时间贝塞尔键。连续经过中间点时保持速度，真正停下的位置才减速到零。联动、弹跳和程序化变化可用表达式。需要逐帧采样时直接说明。
- `ae_keyframe(offset)` 的 `delta` 单位为秒。`scale_timing` 的 `factor` 表示时长倍率，填 `2` 会拉长到两倍，贝塞尔速度减半。填 `0.5` 会缩短到一半。缩放围绕 `pivotTime` 进行，省略时以最早的键为准。分离位置用 `position` 一起调整各轴，用 `xPosition` 等只调单轴。
- 从 0 秒运动到 4 秒、末尾停留 1 秒的图层，动作标记放在 0 和 4 秒，出点留到 5 秒。创建或修改图层都能用 `label` 指定标签色，`0` 表示无标签。改变关键帧时间后，单独核对图层标记、入出点、控制层、尾迹和预合成的可见区间。
- `ae_expression(set)` 的 `link` 会先用 ID 定位，再生成 AE 能求值的名称或索引引用。跨合成的源合成要有唯一名称，同名源图层可明确指定数字索引。重命名或重排后请回读结果并运行 `validate`。只要 AE 仍报告错误，禁用的表达式也会列出，扫描不会把它重新启用。

### 3.2 让 AI 帮你做一条节奏快剪（示例提示词）

> 「先分析 `music.wav` 的节拍（`ae_audio analyze_beats`），然后在 `MAIN` 合成里按每 2 拍一个镜头做大字快剪，中英双语，主色紫色。做完给我出一张 24 格联系表，并验证表达式。」

### 3.3 卡点

- `ae_audio(action="analyze_beats", applyMarkers=true)`：在合成上打节拍标记。
- 表达式可以读 `thisComp.marker` 做节拍冲击缩放。
- 音效素材（比如 Motion Bro）往往在文件开头有 0.1–1 秒空白，**要按音效最响的那一刻对齐节拍，不能按文件开头**。

### 3.4 素材包

`ae_assets(action="roots")` 会自动发现 Motion Bro / AEViewer 等目录。`search` 按关键词检索，`preview` 出预览条，`import` 一键导入到合成里。

---

## 4. 第三方插件须知（重要）

- **第三方效果**　添加或在 AE 界面中渲染第三方效果时，工具会临时允许显示对话框。插件专用窗口中的控件未必有可写的脚本属性。此前在图形界面中使用过 Sapphire，另一次 AE 2027 无界面测试在添加 `S_Glow` 时进程异常退出，原因待查。
- **Red Giant Universe** 在测试机上曾导致 AE 界面无响应。`ae_effect add` 默认拒绝添加名单内的效果（`GUI_HAZARD_EFFECT`）。`ae_render_visual` 检测到启用的名单内效果时，默认改用 `aerender` 和 FFmpeg 在独立进程里出帧。请先将最新改动保存到磁盘。
- 可以在 `%APPDATA%\ae-mcp-studio\config.json` 或 macOS 的 `~/Library/Application Support/ae-mcp-studio/config.json` 中调整名单。

  ```json
  { "guiHazardPatterns": ["^Universe_", "^RG_UNI_", "^MX_UNI_", "^uni\\."] }
  ```
  将 `guiHazardPatterns` 设为 `[]` 会关闭这道防护。

### 4.1 用无界面 AE 添加插件（Windows 示例）

保存工程并关闭 AE 界面。按实际版本和脚本位置调整示例路径。

```powershell
& "C:\Program Files\Adobe\Adobe After Effects 2027\Support Files\AfterFX.com" -noui -r "D:\path\pass.jsx"
```

以下是 `pass.jsx` 的结构示例。

```javascript
(function () {
    app.open(new File("D:/proj/promo_v1.aep"));
    // ... 找到图层，addProperty("Universe_Stylize_VHS") 并调参 ...
    app.project.save(new File("D:/proj/promo_v2.aep"));   // 另存新版本
    app.quit();
})();
```

另存后用 `aerender` 输出。

```powershell
& "C:\Program Files\Adobe\Adobe After Effects 2027\Support Files\aerender.exe" -project "D:\proj\promo_v2.aep" -comp "MAIN" -output "D:\proj\render\promo_v2.mp4"
```

---

## 5. 常见问题

| 现象 | 处理 |
|---|---|
| `BRIDGE_NOT_RUNNING` | 先启动 AE 并打开 **AE MCP Studio** 面板，等就绪后重试。 |
| `ae_status` 已连接，但出图或保存工程时报错 | 检查 AE 是否已勾选 **「允许脚本写入文件和访问网络」**（见顶部必做提示） |
| 运行 `install.ps1` / `install.sh` 仍提示缺少 `CSInterface.js` 或哈希不匹配 | 检查是否使用了旧标签的安装脚本。当前 `main` 直接使用原生 CEP 接口。 |
| `ExtendScript timeout … blocked by a modal dialog` | 检查 AE 弹窗和正在运行的任务，可用 `ae_dialog(action="detect")` 辅助排查。超时后先核对工程是否已有改动，再决定是否重试。 |
| `GUI_HAZARD_RENDER_BLOCKED` / `GUI_HAZARD_EFFECT` | 合成里有危险名单中的插件，见第 4 节 |
| `AERENDER_NEEDS_SAVE` | aerender 读的是磁盘上的 `.aep`，先 `ae_project(action="save")` |
| 改了 `cep/jsx/*.jsx` 没生效 | 面板点 **重载 JSX / Reload JSX**，或 `ae_project(action="reload_jsx")` |
| 改了 `server/*.mjs` 没生效 | 重启 AI 客户端的 MCP 连接 |
| 中文 AE 搜不到内置预设 | `ae_preset` 同时索引本地化文件名，可以用中文或分类搜索 |

---

### 单开 AE 连接诊断

1. 客户端无法启动服务时，请在 Windows 开始菜单或 Mac 已安装的应用中运行「检测安装」。它独立检查内置运行环境和 MCP 握手等项目，无需启动 AE。按失败项核对文件，必要时修复安装。
2. 调用 `ae_status`。若未检测到 AE 进程，请启动 AE。若标准用户扩展清单缺失，请核对其他安装位置或修复扩展。若面板不可达，请从「窗口 → 扩展 → AE MCP Studio」打开或重新打开面板。仅凭连接失败无法断定面板没开。
3. `connected: true` 表示面板已响应。若 `diagnostics.projectConfirmed: false`，工程仍待确认。面板正在执行操作时请等待，发现阻塞弹窗时先在 AE 处理，再重新查询。仅发生超时时原因待确认，请查看面板日志。旧版 JSX 缺少工程确认字段时，请同步更新面板与服务并重载 JSX。
4. 查看 `diagnostics.issues`。脚本权限关闭时按页面顶部说明开启。模块加载失败时检查列出的文件，再重载 JSX。运行中的服务版本与磁盘包版本不同时，完全退出提示中的客户端并重启。同版本号无法区分不同构建。
5. `ready: true` 表示本次已读到工程且没有阻塞错误。核对 `hostStatus` 中的 `aeVersion`、`projectFile` 和 `activeComp`。未保存工程可以没有路径。没有活动合成仍可连接，操作合成前请打开一个。面板显示上次读取结果，切换工程后请重新查询。

排查时可分享返回的 `record`，包含客户端、请求、目标、耗时和结果。它不保存对话，也不含连接令牌。面板日志按请求显示客户端、工程文件名、耗时和结果。分享前请隐去敏感工程名，不要发送桥接发现文件。

### 切换工程后继续工作

每个新会话首次编辑前，让助手用 `ae_status` 或 `ae_project(action="info")` 读取并核对工程。正常保存、AE 在后台生成自动保存文件、创建快照和切换合成都可以继续使用原工程。打开自动保存文件、恢复到工作副本、另存为或关闭后重新打开同一路径，都会改变目标。

| 返回结果 | 如何继续 |
| --- | --- |
| `PROJECT_CHANGED` | 本次请求执行前，AE 发现工程已变。核对原工程和当前文件，重新读取合成与图层。不同工程可能使用相同的 ID。 |
| `PROJECT_UNCONFIRMED` | 尚未确认工程、面板已重连，或前一次连接中断。先重新读取。中断前的操作可能已完成，核对结果后只做还缺的部分。 |
| `PROJECT_GUARD_UNAVAILABLE` | 服务和面板的工程保护协议不一致。更新组件，关闭并重新打开面板，重启客户端的 MCP 服务。两端都显示 0.3.2 时也可能需要这一步。 |

面板里的表达式开关使用上次扫描时的工程与合成。切换工程后，请重新扫描合成。运行片段前可点「重载 JSX」刷新工程。自定义 JSX 在脚本开始前核对一次目标，脚本内部如需打开其他工程，应拆成独立操作并重新读取。

## 6. 安全提醒

- `ae_eval_jsx` 能以你的权限执行任意脚本，只接入你信任的 AI 客户端。
- 桥接只监听 `127.0.0.1`，每次启动都会生成随机令牌。HTTP 模式不要绑定到局域网地址。

## 7. 给 AI 的工艺手册

`skills/ae-mcp-studio/SKILL.md` 和 `references/` 记录了混合三维预合成、ES3/AE 2027 的坑、实战经验。AI 被你纠正后，会**提议**把经验写进 `references/field-notes.md`，经你确认后才会写入。
