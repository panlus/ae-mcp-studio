# Changelog

## 0.3.2 — 2026-12-03

- Fix queue timeout/disconnect/late callback handling and explicit manual force release.
- Validate keyframe writes before clearing; preserve native key behavior, selected-segment easing, Bezier endpoint tangents and color ease dimensions/speed. Reject same-composition light synchronization before writes.
- Validate PNG completion, resolve frame positions consistently, preserve capped-preview duration, reject dirty disk-render projects, and restore temporary bypass state per request.
- Independently replace core property addressing under the existing tool schemas; add focused contract tests and align the ExtendScript Skill notes. No creative tools added.
- Restore the complete standard MIT grant for project code. Separate Adobe prerequisite acquisition/terms and preserve third-party notices.
- Keep performance assertions; use a 120s performance-only process deadline after a successful 61.8s standalone baseline (other layers remain 45s).
- Validation evidence is offline Node/VM/mock/synthetic media testing. Historical AE 27 results are not a new host verification. Adobe CSInterface was excluded from the original release tree. The current source tree uses the native AE CEP runtime directly and no longer requires downloading `CSInterface.js` (see THIRD_PARTY_NOTICES.md); historical releases are unchanged.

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
