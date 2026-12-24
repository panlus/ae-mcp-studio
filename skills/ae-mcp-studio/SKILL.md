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
   - Use a few native temporal Bezier keys for ordinary transforms, opacity and effect animation. Respect requested sampling and per-frame data. Use expressions for dependencies, procedural motion, bounce or organic variation.
   - Plan pass-throughs and stops separately. A blanket `easeInOut` on every segment brings every intermediate key to rest. For continuous travel use `ae_keyframe(ease)` with the middle `keyIndices` and matching nonzero `inEase` and `outEase`. For example, on a straight horizontal pass at 240 px/s use `[240, 33]` on both sides. Match the actual segment lengths and timing, use signed speeds for scalar properties, and check spatial tangents separately.
   - For timing changes use `offset` with `delta` in seconds or `scale_timing` with a positive duration `factor`. Use the same explicit `pivotTime` across related tracks. A separated `position` retimes all keyed axes together. A specific follower targets one axis. Check layer markers, layer bounds and dependent expressions separately after retiming.
   - Give layers meaningful names, group label colors by role, and place concise layer markers at major action boundaries. Keep holds, trail decay, controller lifetimes and precomp handles when trimming. For a five-second move ending at 4 s with a one-second hold, mark 0 and 4 s and keep the layer visible to 5 s.
   - Resolve expression links with explicit IDs and unique source names. Inspect the generated expression and evaluated value. Run `ae_expression(validate)` after changing names, indices or dependencies. Read the reported error independently of the enabled flag.
   - Act on clear direction. Where adding new motion and adjusting an existing shot would lead to visibly different results, clarify the intent or preview a short variation first. Compare the same crop and playback interval before and after the edit.

4. **Atomic Batching & Dialog Safety**
   - Group multi-property creation/animation sequences with `ae_batch` so the user gets a **single Ctrl+Z undo step**.
   - If any call fails with `BLOCKED_BY_DIALOG`, stop mutations immediately, inspect/handle with `ae_dialog` (or alert the user), and never force-save over an open user `.aep` without explicit permission.

5. **Visual Closed-Loop & Stop-on-Pass**
   - Verify non-trivial layouts and timing visually using `ae_render_visual` (`contact_sheet`, `onion_skin`, `alpha_view`, `compare_ref`, `crop`, `preview_video`).
   - Inspect the rendered PNG(s) directly, fix real issues (collisions, cropped bevels, flat contrast, dead timing), **then stop re-rendering once verified** — do not loop endlessly over invisible tweaks.
   - **Red Giant Universe hangs AE in the GUI** (adding or rendering, script or manual). `ae_effect add` refuses it and `ae_render_visual` renders Universe comps with aerender (save first); apply Universe headless (`AfterFX.com -noui -r script.jsx`). Deep Glow 2, BCC, Sapphire work normally in the GUI. See `references/field-notes.md` (2026-12-01).

6. **Long jobs and video delivery**
   - For long batches, previews and renders use `background:true` and a unique `requestKey`. Poll `ae_task(status)` and `ae_task(result)` by task ID in the same session. Use targeted cancellation. Check completed, pending and unexecuted steps before making new edits.
   - Inspect local templates. For one checked queue item pass its index, comp ID and exact new path to `ae_render_queue(start)`. For a saved project with a unique comp name, `aerender` runs independently. Confirm dimensions, timing, Solo, pixel format and last-frame verification before delivery.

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
