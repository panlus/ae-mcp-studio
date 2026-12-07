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

## 2026-12-05 | Probe Only What You Need — Third-Party Plugins and Asset Libraries Are Fine, Bulk Adds Are Not
- **Trigger**: You need to know which AE effects or third-party plugins are available, or you want to use Deep Glow 2 / BCC / Sapphire, or pull backgrounds / character animation / decorative elements into a build.
- **Why Naive Fails**: A "discover everything at once" probe — adding 130+ effects (third-party included) to a scratch layer in one `ae_eval_jsx` call — killed AE outright (process exited, bridge unreachable, manual restart needed). `ae_eval_jsx` defaults to `suppressDialogs: true`, and the 2026-12-01 note records that first-time third-party plugin loads under suppressed dialogs hang AE's main thread. The hazard is the bulk add, not the plugin: the same session later added individual third-party effects with no trouble.
- **Pattern**: (1) Read effect matchNames straight from the plugin `.aex` binaries (Latin-1 string scan) — no AE needed, zero risk. (2) Probe only the handful of effects the task actually needs, one at a time, via `ae_effect(action="add")`, which lifts dialog suppression. (3) Use third-party plugins normally: Deep Glow 2, BCC and Sapphire add and render in the GUI — add them individually, never in a bulk loop. (4) Don't hand-write a script for every effect: pull backgrounds, text/character animation and decorative elements from the installed asset libraries (Motion Bro, AtomX) through `ae_assets(search / preview / import)`.
- **Boundary**: Machine specific. Binary license-check strings alone do not reliably predict whether a third-party plugin will render with a watermark on a given host — confirm with one test frame instead of assuming from strings alone. Red Giant Universe stays the documented hazard (keep it headless). The bulk-add hazard applies to any third-party plugin set, not only Universe.

## 2026-12-05 | Never Conclude "Not Installed" From a Truncated Listing — Check the Shared MediaCore Folder
- **Trigger**: You need to know whether a third-party plugin or effect is installed (BCC, Sapphire, Red Giant, Magic Bullet, Trapcode ...), or you want its matchName.
- **Why Naive Fails**: Two mistakes in one session. (1) I searched only the app folder `...\After Effects 2027\Support Files\Plug-ins\` and concluded BCC/Sapphire were missing — but they live in the **shared** folder `C:\Program Files\Adobe\Common\Plug-ins\7.0\MediaCore\` (`BorisFX\Continuum` 496 effects, `Sapphire Plug-ins` ~292, `Red Giant Universe` 106, `Red Giant VFX` 14, Magic Bullet 8, Trapcode 3). (2) I then re-searched with `Select-Object -First 25`, the output filled with 25 BCC files, Sapphire's hits were cut off, and I asserted "Sapphire is not installed" from the truncated list. The user had both plugins in the Effects & Presets panel the whole time.
- **Pattern**: (1) Search the shared MediaCore folder, not just the app's Plug-ins folder. (2) Never conclude "not installed" from a truncated listing: list per directory with counts, or glob with an explicit extension. (3) Confirm definitively by adding the effect to a scratch layer with `ae_effect(action="add")` — `S_Glow`, `S_TVDamage` and `BCC Blobs Wipe` all added first try. (4) On Windows `glob` returns backslash paths (`BorisFX\Continuum\BCCBlobsWipe.aex`); split on `\\`, not `/`.
- **Boundary**: About discovery method, not any specific plugin. Re-confirmed by the user on 2026-12-05: **Red Giant Universe still hangs the AE GUI — keep it excluded** (see the 2026-12-01 entry); BCC, Sapphire, Deep Glow 2, Trapcode, Magic Bullet and Video Copilot are fine.
