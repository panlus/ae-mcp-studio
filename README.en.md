# After Effects MCP Studio

[简体中文](README.md) | English

**Let an AI agent drive Adobe After Effects — with eyes and ears.**
An MCP server + CEP panel for professional motion design: build comps, animate, wire expressions, sync to music, pull from your asset packs, and *look at the result* (contact sheets, onion skins, reference diffs, aerender previews) before calling it done.

![demo](docs/media/demo.gif)

> The promo above was assembled end-to-end by an AI agent through this tool (layout, kinetic type, beat sync, SFX, Deep Glow / BCC / Sapphire looks), then verified with its own contact sheets:
>
> ![contact sheet](docs/media/contact-sheet.jpg)

**Download v0.4.0**　[Windows x64 · EXE](https://github.com/panlus/ae-mcp-studio/releases/download/v0.4.0/AE-MCP-Studio-0.4.0-win-x64.exe)　|　[Mac preview · Apple silicon · DMG](https://github.com/panlus/ae-mcp-studio/releases/download/v0.4.0/AE-MCP-Studio-0.4.0-mac-arm64.dmg)

The Mac preview requires macOS 13.5 or later. Download the installer for your platform. Both include Node.js. See [Quick start](#quick-start) and the [release notes and checksums](https://github.com/panlus/ae-mcp-studio/releases/tag/v0.4.0).

`ae_keyframe(get)` returns separate timelines and static values for separated Position. List the effect instance before editing it. Check [property paths and error details](docs/PROPERTY-PATHS.md#reading-and-editing-properties) before retrying.

Tests on Windows 11 with AE 2027 (`27.0x78`) covered property lookup, keyframes, the panel’s permission indicator and contact sheets. AE 2024 (`24.2.1`) has been used in a project. The Mac preview passed automated install, repair and uninstall tests. Testing with After Effects and an AI client on Mac is pending.

[Chinese user guide](docs/GUIDE.zh-CN.md) · [AI-assisted setup and updates in Chinese](docs/AGENT-SETUP.md) · [Property paths](docs/PROPERTY-PATHS.md) · [MIT license](LICENSE)

---

## Features

| Feature | Purpose |
|---|---|
| **Editable motion** | Current source builds preserve key labels and spatial paths when shifting or stretching keys. Expression checks include errors AE still reports on disabled properties. |
| **Visual closed loop** | `ae_render_visual`: single frames, multi-time **contact sheets**, 1:1 crops, pixel sampling, **onion skin**, alpha view, **reference compare / diff**, H.264 previews via frames or `aerender`. Clients with image access can review the results. |
| **Music & sound** | `ae_audio`: multi-band beat / BPM detection → markers, sparse audio-envelope keyframes, SRT/LRC subtitle import. |
| **Your asset library** | `ae_assets`: indexes Motion Bro `pack.json`, AEViewer packs and local folders (`.aep/.ffx/.wav/.mp4`), preview strips, one-call import. `ae_preset` searches user + built-in `.ffx`. |
| **Project safeguards** | OS-level modal-dialog detection, non-hijacking `.aep` snapshots, single-undo batches, token-protected loopback bridge, coexists with other AE extensions. |
| **Third-party plugins** | Scans compositions and nested precomps for active effects on the hazard list before routing previews to `aerender`. |
| **Agent craft knowledge** | `skills/ae-mcp-studio/`: a progressive-disclosure skill (hybrid 3D precomps, ES3 / AE 2027 gotchas, field notes) with a *propose-on-correction* loop so studio know-how accumulates. |
| **Renders and jobs** | Start a checked queue item or render a saved comp through `aerender`. Track, cancel and retrieve jobs with `ae_task`. Video verification checks dimensions, timing and decoding through the last frame. |
| **Tool organization** | 27 tools grouped by task and object. Most tools use `action` to select an operation. |

## Tools (27)

`ae_status` `ae_dialog` `ae_task` `ae_eval_jsx` `ae_project` `ae_comp` `ae_effect` `ae_render_visual` · `ae_layer` `ae_property` `ae_keyframe` `ae_expression` `ae_shape` `ae_text` `ae_mask` `ae_3d` `ae_footage` `ae_item` `ae_marker` `ae_guide` `ae_render_queue` `ae_app` `ae_batch` · `ae_audio` `ae_assets` `ae_preset` `ae_library`

**Long jobs.** With `ae_render_queue`, `ae_render_visual`, `ae_eval_jsx` and `ae_batch`, set `background: true` to get a `taskId` immediately. Use `ae_task` with `list`, `status`, `cancel` or `result` in the same session. Reusing the same `requestKey` for the same retained request returns its status. Check late or unknown results before retrying. The session holds recent results in memory. Cancellation stops waiting work and later batch steps. A running AE queue render may finish before cancellation takes effect.

**Video output.** Install FFmpeg and ffprobe and use a fresh path. In `ae_render_queue`, use `add` to queue the comp, inspect local `templates` with an item in the queue, configure the item with `item_set`, check `list`, and call `start` with the sole checked item's `index`, `comp` and exact absolute `outputPath`. To render independently, save changes and use `aerender` with a uniquely named comp and compatible local templates. Both paths support one video file per job. Use the AE interface for image sequences and multiple outputs.

Highlights: Cubic-Bezier → AE speed/influence easing, all three text selectors + variable-font axes, `explode_groups` for shape layers, modern track mattes, Classic / Advanced 3D / Cinema 4D renderers with `hybrid_precomp` + world-space `link_camera`, stage-LED `slice_screens`, `probe_enum` for undocumented plugin dropdowns.

## Architecture

The AI client connects to a local Node server over stdio or Streamable HTTP. The server sends requests to the CEP panel over a token-protected loopback connection. The panel runs ExtendScript modules inside AE. The Node server also handles media processing, background renders and dialog detection.

## Quick start

> For AI-assisted source setup, copy the prompt for your platform from the [Chinese setup guide](docs/AGENT-SETUP.md). The assistant needs access to your local terminal and support for local MCP servers.

**Windows x64 installer**

1. Save your project and close AE and any AI client using the tool. If you have an `Internal` test build, uninstall it in Windows Settings → Apps → Installed apps first. Keep your old source folder and snippets.
2. Run the EXE. It includes Node.js and defaults to `%LOCALAPPDATA%\Programs\AE MCP Studio`. Leave the link switch unchecked for a fresh installation. Select it to switch the panel and skill from an existing source installation.
3. Choose **Copy AI setup prompt** and paste it into your AI client to update `ae-studio`. Restart and trust the service if prompted. The panel also offers **Copy MCP config**.
4. Restart AE, enable **Preferences → Scripting & Expressions → Allow Scripts to Write Files and Access Network** and keep **Window → Extensions → AE MCP Studio** open. Ask the assistant to run `ae_status` and confirm the project.

Choose **AE MCP Studio → Verify Installation** in the Start menu to check the installed files and runtime. Click the panel version for updates. The original v0.3.2 tag requires a manual first upgrade.

Before repair, upgrade or removal, save your project and close AE and any AI clients using this installation. If setup is interrupted or files are in use, close those apps and rerun the same installer in the original directory. To import older data, open **导入旧版数据** (Import legacy data) from the Start menu. Enter or drag in the old folder if prompted, review the preview and press Y to confirm.

**Mac preview · Apple silicon**

1. Save your work and quit After Effects and any clients using the server. Open `AE-MCP-Studio-0.4.0-mac-arm64.dmg` or extract the matching ZIP in Finder on the Mac. Open `AE MCP Studio.app` and install into `~/Applications`. Node.js is included. Setup needs neither Git nor npm.
2. Copy the setup prompt to your AI client. Restart After Effects, allow script file and network access, open **Window → Extensions → AE MCP Studio** and check the project with `ae_status`.
3. Open the installed app to verify the installation, import legacy data or uninstall. Reopen the downloaded copy to update or repair. The app has no Developer ID signature or Apple notarization. Testing with After Effects on Mac is pending.

**Manual setup from source** requires Git, Node.js 20.9.0 or later (22 or 24 recommended), npm and After Effects (2025 or newer recommended). In AE, enable **Preferences → Scripting & Expressions → Allow Scripts to Write Files and Access Network**.

You can render native shapes as single frames and contact sheets in the AE interface without FFmpeg. Audio decoding, MP4 previews and frame extraction via `aerender` require FFmpeg.

Clone the current source and enter the repository directory.

```bash
git clone https://github.com/panlus/ae-mcp-studio.git
cd ae-mcp-studio
```

| Platform | Install | Update later |
| --- | --- | --- |
| Windows PowerShell | `powershell -ExecutionPolicy Bypass -File .\scripts\install.ps1` | `powershell -ExecutionPolicy Bypass -File .\scripts\update.ps1` |
| macOS Terminal | `bash ./scripts/install.sh` | `bash ./scripts/update.sh` |

The script installs dependencies as needed, enables CEP `PlayerDebugMode` and links the CEP panel and agent craft guide. Keep the installation directory in place. The current source uses AE’s native CEP runtime directly, so you can skip the `CSInterface.js` download. Restart AE, open **Window → Extensions → AE MCP Studio** and keep the panel open.

**Source configuration example**　For either installer, use the configuration copied from the wizard or panel and retain the full path to the bundled Node.js runtime. In stdio mode, the client starts the server on demand. For JSON clients that use `mcpServers`, replace the example path with the actual absolute path and merge `ae-studio` into the existing server list.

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

To use Streamable HTTP, run `npm run start:http` and connect to `http://127.0.0.1:47930/mcp`.

**Single-instance connection check**　Run `ae_status`. `connected` confirms the CEP panel responded. `diagnostics.projectConfirmed` requires a fresh project read, including for an untitled project. Check `ready` and `diagnostics.issues` before editing. The panel shows the last read. Query again after switching projects.

- If the server cannot start, run the Windows Start menu installation check. Follow its runtime or MCP handshake advice and repair missing files. This check runs independently of AE.
- If AE is absent, start it. A missing standard user manifest warrants checking other installation locations or repairing the extension. Otherwise open **Window → Extensions → AE MCP Studio**. An unreachable panel alone cannot identify the cause.
- For a busy panel, wait. Handle detected dialogs in AE. A timeout alone leaves the cause unknown. Check panel logs and retry. Enable **Preferences → Scripting & Expressions → Allow Scripts to Write Files and Access Network** if disabled. Repair named modules and reload JSX. Update older panels and JSX together if project confirmation is unavailable.
- Compare server, panel and JSX versions. If the running server differs from its package on disk, restart the reported MCP client. Matching version labels cannot distinguish builds. Check `hostStatus.aeVersion`, `projectFile` and `activeComp`. No active comp is fine. Open one for composition operations.
- Share only the returned `record` (client, request, target, elapsed milliseconds and result). Redact sensitive filenames. Never share the bridge file or token.

**Project changes**　Before the first edit in each MCP session, confirm the project with `ae_status` or `ae_project(action="info")`. After Save As, restoring a snapshot, reopening the same file or reconnecting the panel, read the project again and identify the comp and layers before starting new work. Do not replay old requests. Saving in place, creating a snapshot and switching comps keep the current target. After a source upgrade, close and reopen the panel and restart the client's MCP server.

**First test**　Fully quit and reopen the AI client. With a composition open in AE and the panel showing **READY**, send this prompt.

> Call `ae_status` and report the active composition’s name, resolution, duration and layer count. Then create a separate five-second composition. Move a circle from left to right with two native Bezier position keyframes at 0 and 4 seconds, easing into and out of the motion. Use `ae_render_visual` to export a contact sheet at 0, 2 and 4 seconds. Give me the image path. Leave the original composition unchanged and keep the project unsaved.

## Third-party plugins

On the reference machine, adding or rendering Red Giant Universe sometimes left AE unresponsive. Deep Glow 2, BCC, Sapphire and Trapcode worked in that environment. By default, the tool handles plug-ins as follows.

- `ae_effect add` refuses listed effects (`GUI_HAZARD_EFFECT`, override with `allowHazard: true`).
- When `ae_render_visual` detects an active listed effect, it uses `aerender` and FFmpeg for frame extraction. Save the latest project changes to disk first.
- Other third-party effects can display dialogs while being added or rendered in the AE interface.

Configure the hazard list per user in `%APPDATA%\ae-mcp-studio\config.json` (macOS: `~/Library/Application Support/ae-mcp-studio/config.json`):

```json
{ "guiHazardPatterns": ["^Universe_", "^RG_UNI_", "^MX_UNI_", "^uni\\."] }
```

`[]` disables the guard. Apply hazard plugins headlessly with the GUI closed: `AfterFX.com -noui -r your_pass.jsx` (Windows). See the [Chinese guide](docs/GUIDE.zh-CN.md) for an example.

## Security

- `ae_eval_jsx` executes arbitrary ExtendScript with your user rights — only connect agents you trust.
- The CEP bridge listens on `127.0.0.1` only and requires a random per-session token written to `%TEMP%/ae-mcp-studio-bridge.json`.
- The Streamable HTTP transport binds to `127.0.0.1` by default. Do not expose it on a network interface.

## Development

```bash
npm test                     # unit + MCP handshake + JSX lexical checks
node scripts/aerender-frames-smoke.mjs <project.aep> <comp> 0 0.5   # aerender frame path, no AE GUI needed
```

To build the Windows x64 installer, use Git, Node.js 24, npm and Inno Setup 6 and run `npm run build:win-installer`. Maintainers can also build a standalone test ZIP with `npm run build:win-runtime`. See [third-party notices and source information](THIRD_PARTY_NOTICES.md).

JSX changes hot-reload from the panel (**Reload JSX**) or via `ae_project(action="reload_jsx")`. Server changes need an MCP client restart. Architecture and release history (Chinese): [docs/ROADMAP.md](docs/ROADMAP.md).

## Acknowledgements

Created by Panlus Jing with AI pair-programming. Architecture and agent-workflow design were informed by studying the open-source MCP and After Effects automation community, including [Dakkshin/after-effects-mcp](https://github.com/Dakkshin/after-effects-mcp), [kumoproductions/mcp-aftereffects](https://github.com/kumoproductions/mcp-aftereffects), [Engine-Room-Games/after-effects-mcp](https://github.com/Engine-Room-Games/after-effects-mcp), and [figma/mcp-server-guide](https://github.com/figma/mcp-server-guide).

### Third-party notices

- The CEP panel calls the native Adobe CEP runtime (`window.__adobe_cep__`) directly and does not bundle or require downloading Adobe `CSInterface.js` (see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)).
- [`cep/jsx/vendor/json2.js`](cep/jsx/vendor/json2.js) — Douglas Crockford (Public Domain).
- Core Node dependencies: `@modelcontextprotocol/sdk`, `zod`, `sharp`, `fft.js`, `music-tempo`, `srt-parser-2`.

## License

[MIT](LICENSE) © 2026 Panlus Jing for project-owned code. [Third-party terms](THIRD_PARTY_NOTICES.md) remain separate.
