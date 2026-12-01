# AE MCP Studio — Production Field Notes

Confirmed studio workarounds and real-world compositing decisions captured during live projects.

---

## 2026-11-30 | Isolate C4D Extrusion Into Precomp While Keeping Classic 3D Master
- **Trigger**: Hero title or geometric shapes need 3D extrusion/bevels (`ADBE Calder` / C4D renderer), while the rest of the comp needs native Motion Blur, 2D/3D text blur animators, blend modes, or adjustment layers.
- **Why Naive Fails**: Setting the entire master comp to C4D disables Motion Blur globally, hides reflection/shadow options on Point lights, and breaks Text Animator `Blur` on 3D text layers.
- **Pattern**: Keep master comp in `Classic 3D` and run `ae_3d(action="hybrid_precomp", renderer="c4d", layers=[...])`. Keep `Collapse Transformations` **OFF** on the precomp layer and sync the master camera (even if parented to a Null rig) via `ae_3d(action="link_camera")`. Stack `CC Force Motion Blur` + Glow on the precomp layer in Classic 3D.
- **Boundary**: The C4D precomp returns as a flat 2D pass; if particles must wrap around it in depth, split particles into BG (behind) and FG (in front) layers sharing the master camera.

## 2026-11-30 | Heavy Third-Party Plugin Modal Dialog Watchdog (Trapcode Particular)
- **Trigger**: Setting sprites or textures > 500px on Trapcode Particular triggers a native C++ OS alert (`sprite exceeds 500...`) that ignores `app.beginSuppressDialogs()` and stalls ExtendScript indefinitely.
- **Why Naive Fails**: Bare `evalScript` hangs for 60s+ until timeout without telling the user why AE froze.
- **Pattern**: `ae-mcp-studio` runs an OS-level dialog watchdog at 4 seconds (`ae_dialog`) and fails fast with `BLOCKED_BY_DIALOG` + dialog title/text so the user or an explicit whitelist can clear it safely.
- **Boundary**: Default policy stays `"notify"` — never auto-click destructive prompts (`Save`, `Delete`, `Replace`) unconditionally.

## 2026-11-30 | Ultra-Wide Stage Comps Require Long PNG Flush Patience & Half/Full Res Awareness
- **Trigger**: Inspecting `11760x1100` LED stage comps with Particular or optical glow via `ae_render_visual`.
- **Why Naive Fails**: `comp.saveFrameToPng()` returns immediately while AE renders in the background (often taking 11–20s); inspecting too early finds 0-byte or missing PNGs.
- **Pattern**: Use `ae_render_visual(contact_sheet)` or pass higher `timeoutMs` (up to `180000ms`), and check `comp` resolution factor if frame reads softer than expected.
- **Boundary**: Verify visual frames once per major layout pass and stop once verified.

## 2026-12-01 | Red Giant Universe Hangs the AE GUI — Keep It Headless (Deep Glow / BCC / Sapphire Are Fine)
- **Trigger**: Adding or rendering Red Giant Universe effects (`Universe_*`, `RG_UNI_*`, `MX_UNI_*`, display names `uni.*`) inside the After Effects GUI — by script *or* manually — on Windows 11 / AE 27.0.
- **Why Naive Fails**: AE's main thread hangs permanently (Windows `Application Hang` event 1002, no crash dump, no visible dialog, bridge `ExtendScript timeout`). In the same session Deep Glow 2, BCC and Sapphire add and render fine from script (GUI `saveFrameToPng` ≈ 100 ms). On load Universe logs `asio async_connect error 10061`: its local licensing service connection is refused — the most plausible cause (unconfirmed). Lifting `app.beginSuppressDialogs()` does not reliably help. GPU mode is not the cause (reproduced with Mercury Software Only).
- **Pattern**: (1) Build in the GUI without Universe. (2) Apply Universe as a final, versioned headless pass with the GUI closed: `AfterFX.com -noui -r pass.jsx` (open → edit → `app.project.save(new File(v_next))` → `app.quit()`; note `AfterFX.exe -noui -r` silently does nothing). (3) Preview and export with `aerender` (out of process, renders Universe fine). Tooling: `ae_effect add` refuses hazard effects (`GUI_HAZARD_EFFECT`, override `allowHazard:true`), GUI `render_frame` blocks them (`GUI_HAZARD_RENDER_BLOCKED`), and `ae_render_visual` routes comps containing them to aerender automatically (project must be saved).
- **Boundary**: Machine/licensing specific. The hazard list is configurable in `<userData>/ae-mcp-studio/config.json` (`"guiHazardPatterns": []` disables it) — empty it once Universe licensing (Maxon App sign-in) works. Other third-party plugins are rendered in the GUI with dialog suppression lifted.
