# After Effects MCP Studio (`ae-mcp-studio`) — 实施路线图与架构文档

> **项目定位**：面向深度 After Effects 用户的自研 MIT 开源 MCP 工具集（Windows 实测，macOS 待验证）。专为商业广告、舞台/展会超宽屏、MG 图形动效与重度第三方插件实战设计。

---

## 1. 核心设计原则

1. **工程可编辑性第一（Editability First）**
   - 严禁“逐帧烘焙关键帧”或产生无法人工二次调整的死工程。
   - 动效优先采用**少量关键帧 + Cubic-Bezier 精确速率/影响曲线（`ae_keyframe`）**或**清晰表达式**。
   - 规范化图层命名、文件夹归档与参考层（Guide Layer）隔离。
2. **高内聚、按域折叠的 26 工具面**
   - 避免 140+ 零碎模板工具淹没大模型上下文；按对象域折叠，支持通过 `action` 参数覆盖全部细分操作，降低 Token 消耗并提升调用准确率。
3. **复杂插件环境下的抗弹窗与零黑盒报错**
   - **三层弹窗防御**：① ExtendScript `app.beginSuppressDialogs()` 压制 AE 原生弹窗；② Node 侧 **4 秒操作系统级弹窗看门狗**（Windows Win32/UIA、macOS System Events），一旦发现 Particular 等第三方插件模态弹窗立即中断等待并汇报标题与正文，不再干等 60 秒超时；③ 面板支持显式白名单策略（默认 `notify`，不盲点确认）。
   - **毫秒级精准报错**：所有宿主调用通过 UTF-8 临时请求文件传参、返回统一 `{ ok, data, error: { message, line, sourceLine }, ms }` 信封，彻底消除字符串转义坑与黑盒报错。
4. **模块化 ES3 ExtendScript + 面板热重载**
   - `cep/jsx/` 按域拆分为多个 150–350 行的严格 ES3 模块，通过 `$.evalFile()` 按序加载；面板提供 **Reload JSX** 按钮，改脚本免重启 AE 即刻生效。
5. **不劫持当前工程路径的安全快照**
   - 严禁使用 `app.project.save(otherFile)` 替代快照（会导致 AE 当前打开路径被偷换到隐藏目录）。
   - 快照机制为：**先原地保存当前 `.aep`（如已脏），再由 Node 复制一份带时间戳的 `.aep` 副本到 `<projectDir>/.ae-studio-snapshots/`**。
6. **与其他 AE MCP / CEP 扩展隔离并存**
   - CEP Bundle ID：`com.aemcp.studio`
   - HTTP 端口段：`47921–47925`
   - 发现文件：`%TEMP%/ae-mcp-studio-bridge.json`
   - MCP 配置键：`ae-studio`

---

## 2. 系统架构与目录结构

```mermaid
flowchart LR
  Client["AI 客户端 (Antigravity / Claude / Codex)"]
  MCP["Node MCP Server (@modelcontextprotocol/sdk)\nstdio + Streamable HTTP"]
  Workers["Node 本地处理层\nsharp 视觉 | ffmpeg+fft 音频 | assets 索引 | library 库 | platform 弹窗看门狗"]
  CEP["AE CEP 面板 (com.aemcp.studio)\n极简 UI + Loopback HTTP + 串行队列 + JSX 热重载"]
  AE["AE ExtendScript 宿主 (ES3 模块化 .jsx)\nbeginUndoGroup + beginSuppressDialogs + 精确行号报错"]

  Client <-->|"MCP JSON-RPC"| MCP
  MCP <--> Workers
  MCP <-->|"HTTP + Token (127.0.0.1)"| CEP
  CEP <-->|"CSInterface.evalScript"| AE
  Workers -.->|"Win32 / osascript 探弹窗\naerender 后台预览"| AE
```

```text
ae-mcp-studio/
├─ package.json                  # Node ESM + @modelcontextprotocol/sdk / zod / sharp
├─ cep/                          # 软链到 Adobe CEP extensions/com.aemcp.studio
│  ├─ CSXS/manifest.xml          # com.aemcp.studio，面板名 AE MCP Studio，AE 22.0+
│  ├─ index.html                 # 极简深色面板 UI
│  ├─ panel.js                   # Loopback HTTP 服务 + 串行队列 + Token 鉴权 (零第三方依赖)
│  ├─ lib/CSInterface.js         # Adobe 官方库 (Adobe CEP-Resources 许可)
│  └─ jsx/                       # 严格 ES3 模块化 ExtendScript
│     ├─ vendor/json2.js         # Public Domain JSON 序列化
│     ├─ host.jsx                # 入口加载器 + 统一 JSON/Undo/弹窗/错误信封
│     ├─ core.jsx                # 原生多级 ADBE 路径解析、Layer.id、元信息序列化、evalUserCode
│     ├─ project_comp.jsx        # 工程、安全快照、合成、舞台 LED 多屏切片、体检
│     ├─ effect.jsx              # 效果元信息、AE 26+ 枚举直读、probe_enum 插件探针
│     └─ render_io.jsx           # 截帧输出（后续扩展渲染队列、素材与预设）
├─ server/                       # 独立 Node MCP Server（stdio + Streamable HTTP）
│  ├─ index.mjs                  # 启动入口 + MCP instructions
│  ├─ bridge-client.mjs          # 对接 CEP HTTP + 4s 弹窗看门狗联动
│  ├─ services/                  # visual.mjs (sharp) / snapshots.mjs / 后续音频与资产服务
│  └─ tools/                     # 工具注册与 zod Schema
├─ platform/                     # Win/Mac 跨平台薄适配层
│  ├─ index.mjs
│  ├─ win.mjs                    # Win32 模态窗枚举与确认、aerender/ffmpeg 探测
│  └─ mac.mjs                    # osascript 模态窗探测、aerender/ffmpeg 探测
├─ docs/ROADMAP.md               # 本文档
├─ library/                      # 个人表达式与 ES3 片段库（bundled/ MIT 内置 + user/ 本地 gitignore）
├─ skills/ae-mcp-studio/         # 渐进披露 AE 合成工艺手册（SKILL.md + references/）
└─ scripts/                      # install.ps1 / uninstall.ps1 / install.sh / uninstall.sh
```

---

## 3. 全量 26 工具规划矩阵与实施进度

### Phase 1：最小可运行骨架 + 排障与视觉底座（7 个核心工具）
- [x] **基础设施**：仓库骨架、MIT 协议、Win/Mac 软链安装脚本、极简 CEP 面板（热重载/清队列/日志）、Stdio + Streamable HTTP 双模式 MCP Server
- [x] `ae_status`：宿主概况、JSX 模块加载状态、桥接队列状态、实时弹窗阻塞态
- [x] `ae_dialog`：4 秒弹窗看门狗诊断、读取 AE/第三方插件模态窗标题与正文、策略切换（`notify` / `whitelist`）、显式确认
- [x] `ae_eval_jsx`：受控 ES3 逃生舱（自动 Undo、内置 `findComp`/`findLayer`/`resolveProp`/`log`、精确到行号与源码片段的报错）
- [x] `ae_project`：工程列表与设置读取、安全原地保存、Node 层 `.aep` 安全快照/列表/回滚（绝不劫持当前工程路径）
- [x] `ae_comp`：合成列表/详情/新建/修改/体检/时间指针，以及 **舞台 LED 多屏切片 `slice_screens`**（左上角 `[0,0]` 锚点防半像素发虚 + 可选 Guide Layer 屏体坐标测试框）
- [x] `ae_effect`：效果列表（含全参数元信息与 AE 26+ 下拉枚举文本）、添加、批量设置（逐项回报成败）、移除、排序、复制，以及 **`probe_enum` 插件联动探针**（专治 Particular/Stardust 等重度插件）
- [x] `ae_render_visual`：单帧 PNG / 多时间点截帧 + `sharp` 自动拼**时间轴接触表**、**1:1 局部放大裁切图**、**精确坐标 RGBA 采样**

### Phase 2：高频创作核心原语（15 个工具，覆盖日常全量编辑）
- [x] `ae_layer`：统一建层（pure solid/null/adjustment/text/shape/AV/camera/light/3D mesh）、原生 `Layer.id` 寻址、现代任意层 **Track Matte** 绑定、批量属性/开关修改、错帧（stagger）、预合成、时间重映射
- [x] `ae_property`：通用属性读写、完整属性树导出、X/Y 尺寸分离
- [x] `ae_keyframe`：关键帧读写、**Cubic-Bezier `[x1,y1,x2,y2]` → AE Speed/Influence 精确换算**、切线、时间平移/缩放/反转
- [x] `ae_expression`：写表达式并即时求值验错、跨层绑定、全工程表达式体检、`autoFixExpressions`
- [x] `ae_shape`：**`explode_groups`（类似 Explode Shape Layers：拆组为独立图层 + 组内 Transform 合并 + 几何中心自动归锚点）** + **全 10 种形状路径修改器** + 虚线/锥度/波浪/渐变
- [x] `ae_text`：正文与 `TextDocument` 样式、AE 26+ 可变字体轴、文本动画器 + **范围 / 摆动（Wiggly）/ 表达式（Expression）3 种选择器**
- [x] `ae_mask`：蒙版增删改查、路径顶点与切线读写、路径变形及羽化/扩展关键帧
- [x] `ae_3d`：3D 渲染器查询与切换（Classic `ADBE Ernst` / Advanced 3D / Cinema 4D `ADBE Calder`）、摄像机、灯光/环境光、3D 材质，以及 **跨合成世界空间相机与灯光同步（`link_camera`）** 和 **混合 3D 渲染器隔离预合成（`hybrid_precomp`）**
- [x] `ae_footage`：单文件/文件夹/图像序列导入、离线检测、重载、替换（含表达式修复）、解释参数、代理管理
- [x] `ae_item`：工程面板文件夹归档、重命名、标签/备注、删除、在查看器激活打开
- [x] `ae_marker`：合成/图层标记增删查与时间吸附跳转
- [x] `ae_guide`：合成/图层参考线增删改查（AE 26.5+）
- [x] `ae_render_queue`：渲染队列增删改查/停控、模板查询、MOGRT 参数暴露与导出
- [x] `ae_app`：清缓存/内存、查看器设置（缩放/通道/曝光）、`executeCommand` 菜单逃生舱、偏好读写
- [x] `ae_batch`：高可靠串行批处理（单 Undo 事务、支持失败策略 `stop`/`continue`）

### Phase 3：差异化杀手锏 & 双平台验收（4 组增强 + 工艺 Skill + macOS 验证）
- [x] `ae_render_visual` 增强：`aerender` / 帧序列 + `ffmpeg` 后台轻量预览 MP4、洋葱皮运动轨迹叠加图（Onion Skin）、Alpha 灰度分离图、参考图半透/Diff 对比、系统剪贴板读图（Win/Mac）
- [x] `ae_audio`：`ffmpeg` + `fft.js` / `music-tempo` 分频段卡点检测打 Marker、能量包络关键帧、`srt-parser-2` + LRC 歌词轴批量对齐导入
- [x] `ae_assets` & `ae_preset`：索引本地明文扩展素材包（Motion Bro `pack.json` / AEViewer Packs / 私人 `.ffx` 与音效库，含重定位回退），按关键词检索、`.mp4` 预览帧条提取、一键导入 `.aep`/`.ffx`/音效，以及系统 User + Built-in `.ffx` 预设检索应用
- [x] `ae_library` & 工艺 Skill 骨架：个人表达式与 ExtendScript 片段复用库（8 个 MIT 内置配方 + `promote_recent` 将成功执行的 `ae_eval_jsx` 一键沉淀为参数化模板） + 渐进披露 `skills/ae-mcp-studio/`（`SKILL.md` 协作纠偏沉淀机制 + `compositing-architecture.md` + `extendscript-gotchas.md` + `field-notes.md`）
- [ ] macOS 实机验证：`scripts/install.sh` + `platform/mac.mjs` 已完成静态代码与导出审计，待在真实 macOS 设备实机跑通验收

---

## 4. 已知 AE / 插件深坑备忘（防踩坑清单）

| 痛点 | 根因 | 本仓库解法 |
|---|---|---|
| 多级 `ADBE` 路径报“没有属性” | 只检查前缀 `ADBE ` 就直接 `layer.property(s)`，未跳过含 `.` 的复合路径 | `core.jsx` 仅在 `s.indexOf(".") === -1` 时直查，含 `.` 统一走分段遍历 |
| 第三方插件模态弹窗卡死 60 秒 | `app.beginSuppressDialogs()` 对 C++ 插件（如 Particular 500px 警告）无效 | 4 秒 OS 级弹窗看门狗主动中止等待并回传弹窗正文 |
| 快照操作偷换当前 `.aep` 路径 | `app.project.save(new File(tmp))` 会改变 AE 内部激活文件路径 | 仅原地 `save()` 后由 Node `fs.copyFile` 备份副本 |
| 舞台多屏切片奇数宽高发虚 | 默认中心锚点换算易出现 `.5` 像素偏移 | 嵌套主合成统一设左上角 `[0,0]` 锚点 + `[-x, -y]` 位置 |
| `ae_eval_jsx` 黑盒失败 | 裸 `evalScript` 仅返回 `"EvalScript error."` 缺少行号上下文 | `try/catch` 提取 `err.line` 与出错源码行并返回结构化错误信封 |
| `Property.canSetValue` 恒为假 | AE ExtendScript 属性对象没有 `canSetValue` API（返回 `undefined`） | 用 `propertyType === PROPERTY` 且 `propertyValueType` 非 `NO_VALUE`/`CUSTOM_VALUE` 判可写 |
| 链式三元 `? : ? :` 判断错位 | Adobe ES3 引擎把无括号链式三元按**左结合**解析 | 统一改写为 `if / else if` 辅助函数并在 `es3-check` 自动化拦截 |
| AE 2027 Classic 3D 匹配失败 | `comp.renderers` 返回 `"ADBE Ernst"` / `"ADBE Calder"` / `"ADBE Advanced 3d"`，不含 `"Classic"` 字样 | `matchRendererName` 显式映射 `classic -> ADBE Ernst` |
| 跨合成表达式 `cameraOption.depthOfField` 报错 | AE 表达式中摄像机/灯光部分子属性在未启用或特定渲染器下不暴露驼峰属性名与中文环境匹配名 | 统一用原生数值索引 `c("ADBE Camera Options Group")(mOpt.propertyIndex)` 实现语言无关同步 |
| 中文版 AE 内置预设检索不到英文名 | AE 2027 本地化安装会把内置 `.ffx` 文件名中文化（如 `淡入.ffx`） | `ae_preset` 检索同时索引英文目录名与本地化文件名 |

---

## 5. 验收里程碑 & 进展记录

- **Phase 1 验收基准**：使用一个含 Trapcode Particular 的真实商业工程验证：
  1. `ae_status` 正常连接 AE 2027，且与其他已安装的 AE MCP 扩展互不冲突；
  2. `ae_effect` 读取 Particular 全部参数及 `probe_enum` 探测可用值；
  3. 故意在 `ae_eval_jsx` 触发语法/运行时错误，毫秒级收到带精确行号的错误信封；
  4. `ae_render_visual` 一次输出接触表与 1:1 局部放大裁切图；
  5. `ae_project(action: "snapshot")` 备份 `.aep` 后当前打开路径保持原项目不变。
- **进展记录**：
  - `2026-11-30` (v0.1.0)：完成 Phase 1 全部底座代码、Win/Mac 安装脚本、CEP Junction 安装与 `ae-studio` 并行注册、`npm test` 5/5 通过；并在 **AE 2027 (`27.0x78`)** 实机验收通过（JSX 热重载、`ae_status`、Particular 1,985 参数读取、`ae_eval_jsx` 第 2 行精准报错、`ae_render_visual` 接触表、非劫持快照与 4s 弹窗看门狗自动确认恢复）。
  - `2026-11-30` (v0.2.0)：完成 **Phase 2 全部 15 个高频创作原语（工具总数达 22 个）**、`npm test` 6/6 通过；并在 **AE 2027 (`27.0x78`)** 实机端到端验证通过（8 个 ES3 JSX 模块零错热重载、`ae_shape` 修饰器 + `explode_groups` 自动归锚点、`ae_keyframe` Cubic-Bezier 换算、`ae_text` 摆动/表达式选择器、`ae_layer` 现代 Track Matte + 错帧、`ae_3d` 镜头/灯光、`ae_expression`/`ae_marker`/`ae_batch`）。
  - `2026-11-30` (v0.3.0)：完成 **Phase 3 全部 4 组差异化工具（总计 26 工具 + 9 个 ES3 JSX 模块）+ `skills/ae-mcp-studio/` 工艺手册**、`npm test` 10/10 通过；并在 **AE 2027 (`27.0x78`)** 实机验收通过（`ae_3d` 混合渲染器隔离预合成 + 父级 Null 世界空间相机同步 `0.000px` 误差、`ae_render_visual` 洋葱皮/Alpha 分离/4 宫格参考对比/H.264 预览 MP4、`ae_audio` 120 BPM 卡点/包络/LRC 字幕、`ae_assets` 实库索引 20 个 Motion Bro 素材包 10,014 项及 `.mp4` 预览帧提取、`ae_preset` 679 项内置预设检索与应用、`ae_library` 表达式模板套用）；待后续在 macOS 真机复核 `platform/mac.mjs` 与 `install.sh`。
  - `2026-12-01` (v0.3.1)：第三方插件 GUI 渲染守卫与 aerender 自动绕行、Red Giant Universe 危险名单（可配置）、无界面 `AfterFX.com -noui -r` 插件工作流；详见 `CHANGELOG.md`。
