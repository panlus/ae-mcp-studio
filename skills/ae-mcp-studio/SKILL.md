---
name: ae-mcp-studio
description: Professional After Effects craft guide for operating AE via AE MCP Studio (ae-studio). Use whenever designing, building, rigging, troubleshooting, or visually inspecting After Effects compositions, 3D hybrid renders, precomps, expressions, audio sync, or ExtendScript automation.
---

# AE MCP Studio — Motion & Compositing Craft Guide

Follow these core operational rules whenever driving After Effects via `ae-studio`. Load the targeted reference file under `references/` only when needed.

## Core Execution Guardrails

1. **Stateless Explicit Addressing (Stable IDs)**
   - Never assume the user has kept the same active composition or layer indices between calls.
   - Always pass explicit `comp` (name or `@id:<compId>`) and prefer `@id:<layerId>` after initial creation or listing — inserting, duplicating, or precomposing shifts 1-based layer indices.
   - Every creation/mutation step must track returned IDs (`id`, `layerId`, `precompLayer.id`).

2. **Bounded Reads First**
   - Inspect summary metadata first (`ae_status`, `ae_comp(info)`, `ae_shape(inspect)`, `ae_effect(list)`).
   - Never dump deep property trees (`maxDepth=4, maxNodes=400`) on heavy plugin layers unless targeting a specific effect or group. Use `ae_effect(probe_enum)` to discover unknown plugin dropdown values.

3. **Editability-First Motion**
   - **NEVER bake per-frame keyframes** unless explicitly asked (e.g., camera solve import).
   - Animate with sparse keyframes + `ae_keyframe` Cubic-Bezier curves/presets (`expoOut`, `quintOut`, `snappy`, custom `[x1, y1, x2, y2]`) or clean procedural expressions (`ae_library`).
   - Name layers semantically (`00_CAM_Main`, `01_LGT_Key`, `02_TXT_Hero`, `03_SHP_Accent`, `90_FX_Particles`), organize items in project bins (`ae_item`), and assign consistent color labels to layers & keyframes.

4. **Atomic Batching & Dialog Safety**
   - Group multi-property creation/animation sequences with `ae_batch` so the user gets a **single Ctrl+Z undo step**.
   - If any call fails with `BLOCKED_BY_DIALOG`, stop mutations immediately, inspect/handle with `ae_dialog` (or alert the user), and never force-save over an open user `.aep` without explicit permission.

5. **Visual Closed-Loop & Stop-on-Pass**
   - Verify non-trivial layouts and timing visually using `ae_render_visual` (`contact_sheet`, `onion_skin`, `alpha_view`, `compare_ref`, `crop`, `preview_video`).
   - Inspect the rendered PNG(s) directly, fix real issues (collisions, cropped bevels, flat contrast, dead timing), **then stop re-rendering once verified** — do not loop endlessly over invisible tweaks.
   - **Red Giant Universe hangs AE in the GUI** (adding or rendering, script or manual). `ae_effect add` refuses it and `ae_render_visual` renders Universe comps with aerender (save first); apply Universe headless (`AfterFX.com -noui -r script.jsx`). Deep Glow 2, BCC, Sapphire work normally in the GUI. See `references/field-notes.md` (2026-12-01).

## Progressive Reference Routing

Read only the relevant file(s) for the current task:
- **Precomp nesting, hybrid 3D renderers (Classic + C4D / Advanced 3D), render-order resets, particle sandwiches, multi-screen LEDs**: read `references/compositing-architecture.md`.
- **Writing raw ExtendScript (`ae_eval_jsx`) or hitting AE 2027 property/3D API quirks**: read `references/extendscript-gotchas.md` **before** writing JSX.
- **Real-world production workarounds & studio conventions captured during sessions**: check `references/field-notes.md`.

## Propose-on-Correction Collaboration Protocol

Experienced AE artists hold tacit workflow rules triggered by real edge cases. Whenever the user corrects your AE compositing structure, points out a software workaround, or states a studio habit during live work:
1. Apply the correction cleanly to the current composition first.
2. At the end of that reply, briefly ask in one line:
   > “这条经验要沉淀进 `references/field-notes.md` 吗？”
3. **Only write to `references/field-notes.md` after explicit confirmation** (e.g. "记" / "可以" / "好"), logging it under `## YYYY-MM-DD | <Title>` with `Trigger`, `Why Naive Fails`, `Pattern`, and `Boundary`. Never persist one-off project compromises unasked.
