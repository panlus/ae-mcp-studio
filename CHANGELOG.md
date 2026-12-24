# Changelog

## 0.4.0

### Mac preview for Apple silicon

- Open the application from the disk image or the ZIP extracted in Finder. The user-level installer bundles Node.js 24.16.0 and arm64 image libraries for macOS 13.5 or later. [Mac component inventory](third-party/macOS-arm64.md).
- Copy the AI setup prompt, verify the installation, import personal snippets or uninstall from the installed app. Open the downloaded copy for repair or upgrade. Source deployment is still available.
- Testing with After Effects on Apple silicon is pending. No Developer ID signature or notarization is included.

### Windows x64 setup

- Run `AE-MCP-Studio-0.4.0-win-x64.exe` for a per-user installation with its own Node.js runtime. The installer and the AE panel can copy the setup prompt or the MCP configuration for your client.
- Uninstall any Windows build labelled `Internal` first. To move from a source setup, keep the old folder and opt in to switching the CEP and skill links. Import old snippets and asset settings from the Start menu.
- The installer checks the packaged server version and includes [third-party notices and source information](THIRD_PARTY_NOTICES.md). FFmpeg and ffprobe remain external.

### Long jobs and verified renders · 2026-12-25

- Added `ae_task` for session-local progress, targeted cancellation and retrieval of late results. Batches can stop between steps. Long jobs support `background` and `requestKey`.
- Added `ae_render_queue(start)` for a single checked item and `ae_render_queue(aerender)` for a saved, uniquely named comp. Failed template setup removes the new item. Check the installed templates and use a fresh output file.
- Video renders and MP4 previews require FFmpeg and ffprobe for verification. They check decoded frames, duration and dimensions and protect existing files. A late AE response never starts the next render.
- Cancelling during queue output verification stops the check and keeps the rendered file. A late completion is still verified after a transport timeout. Missing video frame rates now return `RENDER_OUTPUT_INVALID`.
- Windows AE detection and renderer version checks use the system PowerShell path even when the client has a minimal `PATH`.
- Reopen the updated panel and restart the MCP client for task support. Updated the Windows runtime check for 27 tools.

### Editable motion and timeline handoff · 2026-12-25

- `ae_layer(create)` applies explicit labels, including 0. Default guidance favors native keys, continuous motion through passing keys, layer markers and visible holds.
- `ae_keyframe(offset)` and `scale_timing` preserve key labels, interpolation, spatial tangents and roving. A positive duration multiplier divides temporal Bezier speeds by that multiplier. Separated Position uses one pivot across animated axes. Failed writes attempt to restore the affected tracks.
- Expression links resolve IDs before generating AE references and reject ambiguous names. The validator, composition check and panel scan include named property groups such as Transform and report errors that AE retains on disabled expressions.

### Position, effect parameters and script diagnostics · 2026-12-25

- `ae_keyframe(get)` reads separated Position by axis, preserving independent times, interpolation and available easing. A keyless axis reports its current value. Combined Position keeps the original response.
- `ae_effect(list)` isolates unreadable controls. Failed edits identify the requested key and offer a verified correction when possible. A setter exception in `ae_property(set)` or `ae_effect(set)` marks the outcome as unknown and stops later batch steps.
- Property errors identify the target and failed segment. The panel distinguishes effect parameter failures from custom JSX syntax and runtime errors, showing the user line when available.

### Connection diagnostics and project changes · 2026-12-25

- `ae_status` distinguishes panel reachability from a fresh AE project read. A busy panel, modal dialog or failed host query leaves the project unconfirmed. The bilingual panel shows the last project and active composition read.
- Each MCP session confirms its project using `ae_status` or `ae_project(info)` before editing. AE checks queued operations and custom scripts at dispatch. After switching projects, restoring a working copy, saving under a new path or reconnecting, inspect the new target before starting new work.
- Reopen the updated panel and restart the client's MCP server together. Older builds with the same version label may lack the project check.

### Windows installer, MCP setup and panel updates · 2026-12-25

- `npm run build:win-installer` builds the bilingual Windows x64 installer from the production lockfile. It bundles Node.js and supports in-place repair, upgrades, legacy data import and uninstall.
- Copy an AI setup prompt or MCP configuration from the installer or AE panel. Both use the actual installation paths and leave client settings unchanged.
- The panel checks stable GitHub releases and offers update steps for standalone, Git and source ZIP installations. Users run downloaded installers themselves. The original `v0.3.2` tag has no update notices.

### Windows x64 runtime and personal data · 2026-12-24

- `npm run build:win-runtime` creates a Windows x64 test ZIP with Node.js, sharp and libvips. Source installations require Node.js 20.9.0 or later.
- The CEP panel and MCP server share a per-user directory for snippets and asset folder settings. Imports preserve the original files. Repeat imports pick up new files without overwriting edits or restoring deleted snippets.
- All six standalone checks passed in an offline Windows Sandbox with no Git, npm or Node.js on the path before extraction. A separate test on the host verified the connection to After Effects 2027 (27.0x78) through the existing CEP panel.

### Project safeguards · 2026-12-24

- Keyframe, mask and audio envelope writes validate inputs first. If a write fails, the tool attempts to restore affected tracks and reports whether the original values and easing were verified. Replacing keys clears old interpolation, tangents and labels at matching times.
- Batches report failed parameters and skipped steps. They stop if recovery is uncertain. Run project saves, snapshots, restores, frame renders and restarts separately. Failed creation attempts clean up newly added objects where their identity is known.
- Snapshot restores open a separate working copy. Select an exact snapshot ID, filename or path. Snapshots support Chinese labels and distinct revisions created within the same second. Use Save As to edit a snapshot opened directly in AE.
- Composition edits support frame rates up to 999 fps and return the actual work area. Marker creation returns the time stored by AE, including negative times. Use that time or the marker index for deletion.
- On Windows, 97 offline tests passed and 3 were skipped. Separate checks covered ES3 parsing and AE 2027 (27.0x78), including rollback, snapshot recovery and a six-frame animation preview.

### Setup and diagnostics · 2026-12-08

- The panel uses the native CEP runtime supplied by After Effects. Source installations no longer require a separate download of `CSInterface.js`.
- Switch between Chinese and English in the panel. A warning now shows where to enable script file and network access in After Effects.
- `ae_status` reports scripting permissions, component versions, module load errors, blocking dialogs and the availability of FFmpeg and aerender. The new `diagnostics` field includes suggested fixes.
- Windows and macOS install scripts check the local environment, run `npm install` when `node_modules` is absent and print configuration examples for standard MCP clients and DeepSeek Harness. The [setup guide](docs/AGENT-SETUP.md) covers AI-assisted client configuration.
- Git checkouts can use `scripts/update.ps1` or `scripts/update.sh` for fast-forward updates. The scripts install dependencies again when a package manifest or the lockfile changes or `node_modules` is missing.

### Updating a source installation

Use Node.js 20.9.0 or later for the locked version of `sharp`. Reopen the panel after a UI update and restart the MCP client to load the updated server. For JSX-only changes, use **Reload JSX**.

## 0.3.2 — 2026-12-03

- Fix queue timeout/disconnect/late callback handling and explicit manual force release.
- Validate keyframe writes before clearing; preserve native key behavior, selected-segment easing, Bezier endpoint tangents and color ease dimensions/speed. Reject same-composition light synchronization before writes.
- Validate PNG completion, resolve frame positions consistently, preserve capped-preview duration, reject dirty disk-render projects, and restore temporary bypass state per request.
- Independently replace core property addressing under the existing tool schemas; add focused contract tests and align the ExtendScript Skill notes. No creative tools added.
- Restore the complete standard MIT grant for project code. Separate Adobe prerequisite acquisition/terms and preserve third-party notices.
- Keep performance assertions; use a 120s performance-only process deadline after a successful 61.8s standalone baseline (other layers remain 45s).
- Release validation used offline Node, VM, mock and synthetic media tests. The tagged installer required a separately obtained Adobe `CSInterface.js` file. The release archive excluded this file.

## 0.3.1 — 2026-12-01

### Added
- `ae_render_visual` `thirdPartyPolicy` (default `aerender`): comps containing GUI-hazard plugins are rendered out of process by `aerender` (≤3 frames per-frame, otherwise one range run) and frames are extracted by decoded frame index with ffmpeg; other comps render in the GUI.
- JSX ops `render_risk_scan` (recursive third-party / hazard scan incl. precomps) and `render_bypass_restore`.
- `render_frame` policies `auto` (default) / `block` / `bypass` / `unsuppressed` / `allow`.
- GUI hazard list (`AEMCP_STUDIO.guiHazardPatterns`, default Red Giant Universe) with per-user override in `<userData>/ae-mcp-studio/config.json`.
- `ae_effect add` refuses hazard effects (`GUI_HAZARD_EFFECT`, `allowHazard` override) and adds other third-party effects with dialog suppression lifted.
- `scripts/aerender-frames-smoke.mjs` — aerender frame path check without the AE GUI.
- Docs: `docs/GUIDE.zh-CN.md` usage guide, README rewrite, security notes, demo media, CI workflow.

### Fixed
- Scripted GUI renders of plugins that dead-lock After Effects now fail fast or are rerouted instead of hanging AE.
- CEP manifest version aligned with the package version.

## 0.3.0 — 2026-11-30
- Phase 3: audio beat analysis + subtitles, asset-pack indexing, presets, snippet library, visual loop extensions (onion skin, alpha view, reference compare, aerender previews), hybrid 3D camera sync, agent craft skill. 26 tools.

## 0.2.0 — 2026-11-30
- Phase 2: 15 authoring primitives (layers, properties, keyframes, expressions, shapes, text, masks, 3D, footage, items, markers, guides, render queue, app, batch).

## 0.1.0 — 2026-11-30
- Phase 1: bridge, panel, dialog watchdog, status/dialog/eval/project/comp/effect/render_visual.
