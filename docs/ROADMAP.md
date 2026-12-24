# AE MCP Studio 架构与版本沿革

**当前 `main` 提供 27 个 MCP 工具，支持在 After Effects 中读取工程、编辑原生图层和关键帧、输出预览。** 面板使用 AE 自带的 CEP 接口，客户端通过本地 Node.js 进程调用工具。Windows 有 AE 真机记录。Mac 预览版已在 [macOS 15.8.3 ARM64](https://github.com/panlus/ae-mcp-studio/actions/runs/51664163422) 自动验证安装、修复和卸载，尚待在 Mac 上联测 AE 和 AI 客户端。

本文按 0.4.0 整理。Windows x64 安装版使用独立的 Node.js 运行环境，支持修复、迁移、卸载和面板更新提示。Apple Silicon Mac 预览版采用用户级应用和链接，保留源码部署。核查差异时记录版本号和构建号，或源码的 Git 提交。

[安装与更新](AGENT-SETUP.md) · [中文使用指南](GUIDE.zh-CN.md) · [属性路径](PROPERTY-PATHS.md) · [版本变更](../CHANGELOG.md)

## 1. 一次工具调用如何到达 AE

```mermaid
flowchart TD
  A["AI 客户端"] <-->|"默认 stdio 或可选 HTTP"| B["Node MCP Server"]
  B <-->|"本机 HTTP"| C["AE MCP Studio 面板"]
  C <-->|"原生 CEP 接口"| D["ExtendScript 宿主"]
  B <--> E["本地媒体与文件服务"]
  E --> F["aerender 与 FFmpeg"]
  B <--> G["系统弹窗检测"]
```

1. 客户端通过 `ae-studio` 配置启动 `server/index.mjs`。默认使用 stdio。可选的 Streamable HTTP 服务默认地址为 `127.0.0.1:47930/mcp`。
2. `server/tools/` 定义工具输入，将具体操作映射到宿主命令或本地服务。例如，`ae_comp` 的 `info` 操作会调用 `comp_info`。
3. 面板打开后，`cep/panel.js` 在本机端口 47921 至 47925 中寻找可用端口，并把连接信息写入系统临时目录的 `ae-mcp-studio-bridge.json`。`server/bridge-client.mjs` 读取该文件，向面板提交带令牌的操作请求。
4. 面板将宿主操作串行排队，写入 UTF-8 临时请求文件，再通过 `window.__adobe_cep__.evalScript` 交给 `cep/jsx/host.jsx`。属性树、图层和关键帧的读写发生在 AE 内。
5. 宿主返回执行结果或错误信息。预览、资产索引和快照复制等工作由 Node 继续处理，客户端收到文本形式的 JSON 结果。预览文件保存在本机。

**工程核对。** 每个 stdio 连接和 HTTP 会话单独保留最近一次显式 `ae_status` 或 `ae_project(info)` 读取的目标。工具开始时固定本次目标，保存等操作的内部读取不会切换它。面板转发目标到 JSX，宿主在执行前核对工程根文件夹的原生引用和文件路径。面板重新连接后需重新确认。多个 AE 面板仍共用一个发现文件，端口回退只解决端口占用。

**任务和渲染。** `server/tools/task.mjs` 按 MCP 会话保留任务和近期结果。长任务可指定 `requestKey` 防止保留期内重复提交。每次宿主调用独立生成票据，面板按票据撤回等待项，或把批处理取消信号交给宿主逐步检查。宿主继续串行执行，临时关闭特效出图时优先恢复，再执行其他编辑和保存。后台渲染与文件核验在队列外执行，磁盘工程变动会使渲染失效。超时只查询原回调，不能确认时保留未知状态。前台 `rq_start` 走 AE 队列，后台与预览使用 `server/services/render-background.mjs`，视频交付共用 `render-output.mjs`。具体操作见[使用指南](GUIDE.zh-CN.md#任务与渲染)。

## 2. 从哪里查实现

| 目录或文件 | 主要职责 |
| --- | --- |
| `scripts/` | Windows 和 macOS 的源码安装、更新、卸载脚本。安装通过目录链接接入 CEP 和制作手册。 |
| `cep/CSXS/manifest.xml` | 扩展标识 `com.aemcp.studio`、面板入口和宿主加载入口。 |
| `cep/index.html`、`cep/panel.js`、`cep/library-ui.js` | 双语面板、连接状态、脚本权限提示、队列、日志与片段库。 |
| `server/index.mjs`、`server/tools/` | MCP 传输方式、默认制作指令、工具注册及参数校验。 |
| `server/bridge-client.mjs`、`platform/` | 发现面板、发送请求、检测弹窗和查找本地程序。Windows 使用系统窗口接口，macOS 使用 System Events。 |
| `server/services/` | 图像处理、音频分析、预览编码、快照、素材与片段管理。 |
| `library/bundled/`、`cep/user-data.cjs` | 内置片段随程序分发。面板与服务端共用[个人目录](GUIDE.zh-CN.md#16-个人片段与素材来源)，索引存放在缓存目录。 |
| `cep/legacy.cjs`、`scripts/migrate-user-data.mjs` | 识别旧版面板，检查并导入旧版 `library/user/`。 |
| `scripts/build-win-runtime.mjs`、`scripts/verify-win-runtime.mjs` | 构建与检测 Windows x64 独立运行验证包。 |
| `scripts/build-mac.mjs`、`scripts/installer/mac-*` | Mac ARM64 构建、安装向导、检查、迁移、修复和卸载。 |
| `scripts/build-win-installer.mjs`、`scripts/installer/` | Windows x64 安装包构建、安装向导和按需维护。 |
| `cep/connection.cjs`、`cep/updates.cjs`、`cep/studio-actions.js` | 接入配置生成、正式发行版检查和面板交互。安装完成页与面板共用接入模块。 |
| `skills/ae-mcp-studio/` | [制作手册](../skills/ae-mcp-studio/SKILL.md)与按需阅读的合成、脚本和插件经验。 |

### 宿主加载的 9 个模块

`cep/jsx/host.jsx` 按下列次序加载模块，记录成功的模块和加载错误。修改 JSX 后可点击「重载 JSX / Reload JSX」。更新面板界面后重新打开面板，更新 Server 后重启客户端。

| 加载次序 | 模块与职责 |
| --- | --- |
| 1–2 | `vendor/json2.js` 提供 JSON 支持。`core.jsx` 负责对象定位、属性寻址、值转换和自定义脚本执行。 |
| 3–5 | `project_comp.jsx` 管理工程与合成，`effect.jsx` 操作效果，`render_io.jsx` 负责插件扫描、临时旁路和 PNG 导出。 |
| 6–7 | `layer_prop.jsx` 处理图层、属性、关键帧与表达式。`shape_text_mask.jsx` 处理形状、文字和蒙版。 |
| 8–9 | `scene3d_io.jsx` 涵盖三维场景、素材、标记、队列、应用和批处理。`phase3_io.jsx` 承接音频、字幕、素材包、预设和片段应用。 |

## 3. 按任务查找工具

同一类操作通常共用一个工具，通过 `action` 选择具体动作。以下按工作顺序列出全部 27 个工具，参数以 `server/tools/` 中的定义为准。

| 任务 | 工具 |
| --- | --- |
| 检查连接和弹窗、操作 AE 界面 | `ae_status`、`ae_dialog`、`ae_app` |
| 管理工程、项目条目与合成 | `ae_project`、`ae_item`、`ae_comp` |
| 建层、定位属性和制作动画 | `ae_layer`、`ae_property`、`ae_keyframe`、`ae_expression` |
| 制作形状、文字、蒙版和效果 | `ae_shape`、`ae_text`、`ae_mask`、`ae_effect` |
| 设置三维场景、时间标记与参考线 | `ae_3d`、`ae_marker`、`ae_guide` |
| 导入素材、查找本地资源和应用预设 | `ae_footage`、`ae_assets`、`ae_preset` |
| 分析音频与字幕、管理可复用片段 | `ae_audio`、`ae_library` |
| 查询进度、指定取消、取回结果 | `ae_task` |
| 检查画面、预览视频和管理渲染队列 | `ae_render_visual`、`ae_render_queue` |
| 批量执行宿主操作、运行自定义 ES3 脚本 | `ae_batch`、`ae_eval_jsx` |

## 4. 制作和排障时要核对什么

### 连接、超时与工程状态

- **确认连接。** `ae_status` 的 `connected` 表示面板可达，`diagnostics.projectConfirmed` 表示本次已读到工程。面板忙、弹窗阻塞或宿主未返回工程时，`ready` 为假。没有活动合成仍可就绪。详见[连接与切换工程](GUIDE.zh-CN.md#单开-ae-连接诊断)。
- **识别弹窗。** 默认策略为 `notify`。启用弹窗检测的请求默认在 4 秒后开始检查，发现阻塞时报告窗口信息。AE 自身的弹窗抑制可能无法处理第三方插件窗口。收到 `BLOCKED_BY_DIALOG` 后，先核对弹窗与工程状态，再决定是否继续。
- **处理超时。** 客户端停止等待时，已送入 AE 的脚本仍可能运行。面板会等待宿主回调，超时后手动「重置队列」可释放当前执行位置。重试前先读回已改内容，避免重复建层。
- **核对失败范围。** `FAIL __eval` 表示自定义脚本返回失败。查看错误消息及可用的 `line`、`sourceLine`。通用 `EvalScript error.` 不会触发自动重放。批处理共用撤销组。包含工程保护修复的版本用 `results` 和 `unexecuted` 分别列出已执行和未执行的步骤。若 `recovery` 为 `incomplete`，先检查受影响的对象。保存、快照、恢复、抽帧、恢复渲染旁路和重启由各自工具独立执行。
- **创建快照。** `ae_project` 的 `snapshot` 操作默认先原地保存已命名工程的改动，再由 Node 复制到 `.ae-studio-snapshots/`。复制时当前工程路径保持不变。含工程保护修复的版本先用 `snapshots_list` 选取精确 ID、文件名或绝对路径，`revert` 打开独立的 `workingCopyPath`。已打开快照原件时禁止原地保存，请先另存为新工程。旧版本会直接打开快照文件。跨目录迁移工程后，基于原路径生成的快照可能不会列在新路径下。

### 保留可编辑的原生动画

- 用合成和图层 ID 定位对象。插入图层后索引可能改变，名称重复时尤其需要核对 ID。多级属性可用完整路径或分段数组，名称本身含点时优先用数组。
- 基础位移、缩放和效果动画可用少量原生关键帧。工具会将三次贝塞尔控制点换算成 AE 的速度和影响度。属性联动可用表达式。当前源码版的 `ae_keyframe(get)` 查询分离后的 `position` 会[按轴返回独立时间线](GUIDE.zh-CN.md#检查位置和效果参数)。旧版可分别查询 `xPosition`、`yPosition` 和三维图层的 `zPosition`。
- 先读取效果实例的 `matchName`、值类型、范围和已有关键帧。工具返回的 `canSetValue` 是根据属性类型推断的。下拉参数的 `probe_enum` 会尝试写入候选值，并在结束时尝试恢复原值。
- [调整动画节奏](GUIDE.zh-CN.md#修改节奏与交接时间线)时，`offset` 和 `scale_timing` 复用原生轨道快照，写回后核对插值、标签、切线和漫游。分离位置的各轴共用时间基点。表达式链接在写入前解析引用，工程检查、表达式验证和面板扫描会覆盖图层的变换等具名属性组。
- 使用 ExtendScript 时按 ES3 编写。复杂条件分成 `if / else`，避免引擎对连续三元运算的解释差异。检查宿主是否提供所需 API，尤其是参考线、可变字体轴和参数化网格。

### 多屏、三维与本地化

- **LED 切片。** `slice_screens` 给嵌套主合成设置左上角锚点 `[0, 0]` 和位置 `[-x, -y]`。使用整数屏幕坐标可避免奇数尺寸产生半像素偏移。可添加参考层核对屏幕边界。
- **混合渲染器。** 先读取 `comp.renderers`。部分环境将 Classic 3D 和 Cinema 4D 分别列为 `ADBE Ernst`、`ADBE Calder`。局部挤出可用 `hybrid_precomp` 隔离到子合成，关闭折叠变换并同步摄像机。
- **跨合成联动。** 同步摄像机和灯光时，脚本通过选项组与原生属性索引生成表达式。预合成层有时间伸缩或时间重映射时，再对照关键时刻的画面。
- **预设检索。** 预设按实际文件名、目录类别和来源匹配。中文版 AE 中英文名称可能搜不到对应的 `.ffx`，可改用本地化名称或指定完整路径。

### 分清三种渲染路径

| 场景 | 当前行为 |
| --- | --- |
| AE 界面内取帧 | 一般合成可直接导出 PNG。Node 使用 sharp 检查文件完整性，生成联系表、局部裁切、洋葱皮、Alpha 视图和参考图对比。 |
| 后台渲染与 MP4 预览 | 默认策略检测到已启用且命中风险名单的插件时，会尝试使用 `aerender` 读取已保存工程。后台抽帧和 MP4 编码均需 FFmpeg。帧序列模式的预览不含音轨。 |
| AE 渲染队列 | 支持添加、修改、查询、移除、暂停、继续和停止。`render: true` 用于勾选项目。当前工具没有直接启动队列的动作。 |

Red Giant Universe 曾在部分环境中导致界面挂起。默认名单可通过用户目录下 `ae-mcp-studio/config.json` 的 `guiHazardPatterns` 调整。后台抽帧默认对至多 3 帧逐帧发起渲染，更多帧按区间渲染再按解码帧序号提取。选择临时旁路时，工具在输出后尝试恢复效果开关，应检查恢复结果。

## 5. 版本沿革与验证范围

**Apple Silicon Mac 预览包**　使用 Node.js 24、npm 和 Git，运行 `npm run build:mac`，输出到空的新目录 `tmp/mac-arm64`，也可在命令后加 `-- <新目录>`。构建时校验官方 Node 24.16.0、锁定依赖及 [Mac 原生库](../third-party/macOS-arm64.md)。Apple Silicon 主机需要 Xcode 命令行工具，生成的 DMG 使用本机签名，未做 Developer ID 签名和公证。Windows 维护者另需 Python 3，生成保留执行权限的应用 ZIP。静态校验无法代替运行 Mac 程序。

`Mac Apple Silicon` 工作流在独立的 `build/mac-arm64-*` 分支或手动触发后，运行中英文自检，并从只读挂载卷验证安装、修复和卸载。测试使用临时用户目录和独立偏好域。它不发布 Release。真机联测另需 AE、CEP 面板及用户的客户端。

**Windows x64 安装程序**　准备 Git、Node.js 24、npm 和官方 Inno Setup 6，在仓库根目录运行 `npm run build:win-installer`。可用 `ISCC` 指定 `ISCC.exe` 的完整路径。构建会核对 Node.js 及其许可文件的 SHA-256，在新目录中依据 `package-lock.json` 安装生产依赖，检查面板文件和内置运行环境，然后编译安装向导。

每次构建在 `tmp/windows-installer/<版本>-<随机后缀>/` 生成 `AE-MCP-Studio-<版本>-win-x64.exe`、对应的 `.exe.sha256` 和内部记录 `build.json`。用户安装只需 EXE。发行时另附校验清单和[原生依赖源码资料](../third-party/Windows-x64.md)。检查面板更新入口时，安装包名称应与 GitHub 正式发行资产完全一致。

**Windows x64 独立运行验证包**　维护者在 Windows x64 使用 Node.js 24 和 npm，运行 `npm run build:win-runtime -- "D:/builds/AE Studio 验证 01"`。选择新的输出目录。构建会按锁文件安装生产依赖，必要时下载 Node.js，并校验可执行文件和许可文件。可将 `AE_STUDIO_NODE_LICENSE` 指向本地缓存的对应版本 LICENSE，仍会校验 SHA-256。打包前验证 sharp 和 libvips 的实际加载位置、PNG 编解码、MCP 握手、工具与内置片段清单，并通过服务端实测临时个人片段读写和 SVG 文字预览。

把 ZIP 解压到另一个包含中文和空格的目录，再按[使用指南](GUIDE.zh-CN.md#16-个人片段与素材来源)检查。自动检测可从包根目录运行 `.\runtime\node.exe --no-global-search-paths .\scripts\verify-win-runtime.mjs --json`，追加 `--ae` 可只读检查 AE。包内未提供客户端注册、面板安装、卸载或 FFmpeg。

**0.4.0 Windows 安装验证**　断网 Windows Sandbox 中未预装 Node.js、npm 或 Git。实测识别旧测试版、中文默认目录安装、英文修复、更换路径重装、切换旧版面板与技能链接、导入 0.3.2 片段、卸载并恢复原链接。安装后检查了 27 个工具、8 个内置片段与中文图像标注。AE 创作实测使用此前的 Windows 内部版和源码版。

**工程保护修复的回归记录。** 2026-12-24，Windows 11、Node.js 24.16.0 下运行标准离线测试，共 100 项，97 项通过、3 项跳过、0 项失败。套件跳过 FFmpeg 实际解码、完整 ES3 解析和真实 AE 宿主验证。另用 Acorn 对 9 份 JSX 做 ES3 解析，并在 AE 2027（27.0x78）实测关键帧恢复、批处理、标记与快照，检查了贝塞尔位移动画的 6 帧预览。仓库 CI 目前使用 Windows 和 Node.js 22。

以下为当时版本的记录。早期实测以 Windows 上的 AE 2027（`27.0x78`）为主，数据仅对应各自测试环境。

| 日期与版本 | 已记录的结果 |
| --- | --- |
| 2026-12-08 · 标签后源码 | 原生 CEP 接口加载 9 个模块。中英文切换、脚本权限提示和示例动画的 6 帧联系表有实测记录。 |
| 2026-12-03 · v0.3.2 | 发布时以离线测试覆盖队列、关键帧、属性路径和预览恢复。发布后在隔离的 AE 2027 环境复测了属性寻址及关键帧。 |
| 2026-12-01 · v0.3.1 | 增加插件风险扫描、后台取帧和临时旁路恢复。 |
| 2026-11-30 · v0.3.0 | 达到 26 个工具、9 个模块。10 项测试通过。实测混合三维、MP4、Alpha 视图、音频与字幕、片段复用，索引 20 个素材包的 10,014 项内容及 679 个内置预设。 |
| 2026-11-30 · v0.2.0 | 达到 22 个工具，6 项测试通过。实测形状拆组、曲线、文字选择器、轨道遮罩、错帧、摄像机、灯光和批处理。 |
| 2026-11-30 · v0.1.0 | 首批 7 个工具，5 项测试通过。实测 JSX 重载、读取 Particular 的 1,985 个参数、脚本报错定位、联系表、工程快照和弹窗处理。 |
