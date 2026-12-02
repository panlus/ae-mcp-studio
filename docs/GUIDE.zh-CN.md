# After Effects MCP Studio 使用指南

[简体中文 README](../README.md) | [English README](../README.en.md)

> 适用版本 v0.3.2｜实测环境：Windows 11 + After Effects 2025–2027（v0.3.2 已在 AE 2027 隔离无界面环境复测属性解析与关键帧核心链路）｜macOS 尚未实机验证

这个工具让 AI 助手（Claude、Gemini、Codex 或任何支持 MCP 的客户端）直接操作你正在使用的 After Effects：建合成、做动画、写表达式、按音乐卡点、调用本地素材包，并且**自己出图检查结果**。

> [!IMPORTANT]
> **首次使用必做：开启 AE 脚本文件写入权限**
>
> - **Windows**：`编辑 → 首选项 → 脚本和表达式`（英文版：`Edit → Preferences → Scripting & Expressions`）
> - **macOS**：`After Effects → 设置/首选项 → 脚本和表达式`（英文版：`After Effects → Settings / Preferences → Scripting & Expressions`）
>
> 务必勾选 **「允许脚本写入文件和访问网络」**（`Allow Scripts to Write Files and Access Network`），点「确定」（必要时重启 AE）。
>
> 不勾选这项时，`ae_status` 看起来仍能连接，但一到出图检查（`ae_render_visual`）、保存/另存工程或添加渲染队列输出就会报错或弹出权限拦截窗口。

---

## 1. 安装

### 1.1 准备
- Node.js 18 以上（推荐 22/24）
- After Effects 2025 以上
- `ffmpeg` 在 PATH 里（音频分析、预览视频需要；Windows 可用 `winget install Gyan.FFmpeg`）
- 按上方提示在 AE 中开启 **「允许脚本写入文件和访问网络」**

### 1.2 安装面板与服务
```powershell
git clone https://github.com/panlus/ae-mcp-studio.git
cd ae-mcp-studio
npm install
# 请先按 ../THIRD_PARTY_NOTICES.md 从 Adobe 官方获取并校验 cep/lib/CSInterface.js：
powershell -ExecutionPolicy Bypass -File .\scripts\install.ps1
```
安装脚本会做三件事：
1. 打开 CEP 调试模式（`PlayerDebugMode`）。面板没有签名，必须开这个模式才能加载；
2. 把 `cep/` 以目录联接（Junction）的方式链接到 `%APPDATA%\Adobe\CEP\extensions\com.aemcp.studio`；
3. 把 AI 工艺手册 `skills/ae-mcp-studio/` 链接到 `~/.agents/skills/`。

重启 AE，打开 **窗口 → 扩展 → AE MCP Studio**。面板显示已连接，就说明桥接起来了，**这个面板要一直开着**。

卸载：`scripts\uninstall.ps1`（macOS 用 `uninstall.sh`）。

### 1.3 接入 AI 客户端
在客户端的 MCP 配置里加上（路径换成你的实际路径）：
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
也可以用 HTTP 模式：`npm run start:http`，地址是 `http://127.0.0.1:47930/mcp`。

### 1.4 验证
对 AI 说：「调用 ae_status 看看连接状态」。返回 `connected: true` 和 AE 版本号就说明一切正常。

---

## 2. 工具一览（26 个）

| 类别 | 工具 | 常用操作 |
|---|---|---|
| 连接与安全 | `ae_status` `ae_dialog` `ae_project` | 状态检查、弹窗检测、保存、快照、回滚、热重载 JSX |
| 合成与时间 | `ae_comp` `ae_marker` `ae_guide` `ae_render_queue` | 新建/修改合成、体检、标记、参考线、渲染队列、LED 拼屏切片 |
| 图层与动画 | `ae_layer` `ae_property` `ae_keyframe` `ae_expression` `ae_text` `ae_shape` `ae_mask` `ae_3d` | 建层、属性读写、贝塞尔缓动、表达式（含验错）、文字动画器、形状、蒙版、三维/摄像机 |
| 插件与素材 | `ae_effect` `ae_preset` `ae_assets` `ae_footage` `ae_item` `ae_library` | 加特效与调参、探测下拉选项、预设、素材包检索导入、素材替换、项目分箱、片段库 |
| 视觉与音频 | `ae_render_visual` `ae_audio` | 单帧、联系表、局部放大、像素采样、洋葱皮、和参考图对比、预览视频；节拍分析、音频包络、字幕导入 |
| 兜底 | `ae_eval_jsx` `ae_batch` `ae_app` | 执行任意 ES3 脚本、批量合成一步撤销、清缓存、菜单命令 |

---

## 3. 推荐工作流

### 3.1 和 AI 协作的基本节奏
1. **先看现状**：让 AI 先调 `ae_status` 和 `ae_comp(info)`，不要让它凭空猜。
2. **重要操作前快照**：`ae_project(action="snapshot")`，在原地保存后另复制一份带时间戳的 `.aep`，不会改动你当前打开的工程路径。
3. **分步搭建，每步出图**：`ae_render_visual(action="contact_sheet", times=[...])`，AI 看图后再改。
4. **表达式零报错**：收尾时跑 `ae_expression(action="validate")`。
5. **稳定后再存版本**：例如另存为 `xxx_v2.aep`，不要覆盖原工程。

### 3.2 让 AI 帮你做一条节奏快剪（示例提示词）
> 「先分析 `music.wav` 的节拍（`ae_audio analyze_beats`），然后在 `MAIN` 合成里按每 2 拍一个镜头做大字快剪，中英双语，主色紫色。做完给我出一张 24 格联系表，并验证表达式。」

### 3.3 卡点
- `ae_audio(action="analyze_beats", applyMarkers=true)`：在合成上打节拍标记；
- 表达式可以读 `thisComp.marker` 做节拍冲击缩放；
- 音效素材（比如 Motion Bro）往往在文件开头有 0.1–1 秒空白，**要按音效最响的那一刻对齐节拍，不能按文件开头**。

### 3.4 素材包
`ae_assets(action="roots")` 会自动发现 Motion Bro / AEViewer 等目录；`search` 按关键词检索，`preview` 出预览条，`import` 一键导入到合成里。

---

## 4. 第三方插件须知（重要）

- **Deep Glow、BCC、Sapphire、Trapcode** 等可以正常用：添加时工具会自动解除对话框屏蔽，渲染检查也在 AE 界面里完成。
- **Red Giant Universe** 在参考机器上，无论手动还是脚本，添加或渲染都会让 AE 界面永久卡死（它连接本机授权服务失败）。所以默认：
  - `ae_effect add` 会拒绝添加 Universe（报 `GUI_HAZARD_EFFECT`）；
  - `ae_render_visual` 遇到含 Universe 的合成，会**自动改用 aerender** 在独立进程里出帧（需要先存盘）。
- 名单可以按用户配置：`%APPDATA%\ae-mcp-studio\config.json`
  ```json
  { "guiHazardPatterns": ["^Universe_", "^RG_UNI_", "^MX_UNI_", "^uni\\."] }
  ```
  写成 `[]` 就关闭这道防护（比如你的 Universe 授权正常时）。

### 4.1 用无界面 AE 加危险插件
关掉 AE 界面后执行：
```powershell
& "C:\Program Files\Adobe\Adobe After Effects 2027\Support Files\AfterFX.com" -noui -r "D:\path\pass.jsx"
```
注意必须用 `AfterFX.com`，用 `AfterFX.exe -noui -r` 不会执行脚本。`pass.jsx` 的骨架：
```javascript
(function () {
    app.open(new File("D:/proj/promo_v1.aep"));
    // ... 找到图层，addProperty("Universe_Stylize_VHS") 并调参 ...
    app.project.save(new File("D:/proj/promo_v2.aep"));   // 另存新版本
    app.quit();
})();
```
然后用 aerender 出片：
```powershell
& "C:\Program Files\Adobe\Adobe After Effects 2027\Support Files\aerender.exe" -project "D:\proj\promo_v2.aep" -comp "MAIN" -output "D:\proj\render\promo_v2.mp4"
```

---

## 5. 常见问题

| 现象 | 处理 |
|---|---|
| `BRIDGE_NOT_RUNNING` | AE 里没打开 **AE MCP Studio** 面板，或面板被关掉了 |
| `ae_status` 已连接，但一出图（`ae_render_visual`）或保存工程就报错/弹窗 | 检查 AE 是否已勾选 **「允许脚本写入文件和访问网络」**（见顶部必做提示） |
| 运行 `install.ps1` / `install.sh` 报错缺少 `CSInterface.js` 或哈希不匹配 | 按 [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md) 从 Adobe 官方下载固定版本放到 `cep/lib/CSInterface.js` 后重跑安装器 |
| `ExtendScript timeout … blocked by a modal dialog` | 看 AE 有没有弹窗；用 `ae_dialog(action="detect")` 读取弹窗标题；如果看不到窗口、AE 也不响应，就是卡死了，强制结束 AE 后重开（重要操作前先存盘或快照） |
| `GUI_HAZARD_RENDER_BLOCKED` / `GUI_HAZARD_EFFECT` | 合成里有危险名单中的插件，见第 4 节 |
| `AERENDER_NEEDS_SAVE` | aerender 读的是磁盘上的 `.aep`，先 `ae_project(action="save")` |
| 改了 `cep/jsx/*.jsx` 没生效 | 面板点 **Reload JSX**，或 `ae_project(action="reload_jsx")` |
| 改了 `server/*.mjs` 没生效 | 重启 AI 客户端的 MCP 连接 |
| 中文 AE 搜不到内置预设 | `ae_preset` 同时索引本地化文件名，可以用中文或分类搜索 |

---

## 6. 安全提醒
- `ae_eval_jsx` 能以你的权限执行任意脚本，只接入你信任的 AI 客户端。
- 桥接只监听 `127.0.0.1`，每次启动都会生成随机令牌；HTTP 模式不要绑定到局域网地址。

## 7. 给 AI 的工艺手册
`skills/ae-mcp-studio/SKILL.md` 和 `references/` 记录了混合三维预合成、ES3/AE 2027 的坑、实战经验。AI 被你纠正后，会**提议**把经验写进 `references/field-notes.md`，经你确认后才会写入。

安装前请按 [第三方说明](../THIRD_PARTY_NOTICES.md) 从 Adobe 官方获取并校验 CSInterface v11；安装器不会自动下载或代为接受条款。
