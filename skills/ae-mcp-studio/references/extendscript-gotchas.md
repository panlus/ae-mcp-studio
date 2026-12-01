# ExtendScript (ES3) & AE 2027 Runtime Gotchas

Read this **before** writing raw ES3 code for `ae_eval_jsx` or extending `cep/jsx/*.jsx`.

## 1. Strict Adobe ExtendScript ES3 Rules
- **Forbidden**: `const`, `let`, `=>`, template literals `` `...` ``, `Object.keys`, `Array.isArray`, `.forEach`, `.map`, `.filter`, `.reduce`, trailing commas `{ a: 1, }`. Use `var`, `function`, `AEMCP_STUDIO.objKeys(o)`, `AEMCP_STUDIO.isArray(a)`, classic `for` loops.
- **CRITICAL — Left-Associative Chained Ternaries**:
  Adobe's ES3 parser parses `a ? b : c ? d : e` left-associatively as `(a ? b : c) ? d : e`! Always use `if / else if` helper functions or explicit parentheses.

## 2. Property & Effect Addressing Pitfalls
- **`Property.canSetValue` DOES NOT EXIST** in AE ExtendScript (always returns `undefined`!). Check:
  `prop.propertyType === PropertyType.PROPERTY && prop.propertyValueType !== PropertyValueType.NO_VALUE && prop.propertyValueType !== PropertyValueType.CUSTOM_VALUE`.
- **No Global `AVItem` Constructor**: ExtendScript does not expose `AVItem` as a global constructor (`item instanceof AVItem` throws `AVItem is undefined`). Check `AEMCP_STUDIO.isAVItem(item)` (`item instanceof FootageItem || item instanceof CompItem`).
- **Never Enumerate `app.fonts.allFonts` on Windows**: Iterating `app.fonts.allFonts` forces AE to load every system font and blocks ExtendScript >30s. Always query targeted families with `app.fonts.getFontsByFamilyNameAndStyleName(family, style)`.
- **Single-Level vs Dotted `ADBE` Paths**: Never bypass segment traversal if an `ADBE` string contains `.` (e.g. `Effects.ADBE Box Blur2.Blur Radius`); `layer.property(str)` only resolves single-level direct children.
- **Layer Indexing**: `ae_layer` interprets bare numbers as 1-based layer indices. Always prefix native `Layer.id` with `"@id:"` (e.g. `"@id:42"`).

## 3. AE 2027 3D Renderer Differences (`Advanced 3D` vs `C4D / ADBE Calder`)
- AE internal renderer `matchName`s in `comp.renderers`: `"ADBE Ernst"` = **Classic 3D**, `"ADBE Advanced 3d"` = **Advanced 3D**, `"ADBE Calder"` = **Cinema 4D**. Always use friendly aliases (`classic`, `advanced`, `c4d`) via `ae_3d`.
- `ADBE Advanced 3d` hides `ADBE Extrsn Options Group` (`Extrusion Depth`, `Bevel Style`) on Shape & Text layers — switch to Cinema 4D (`ADBE Calder` / `renderer: "c4d"`) for procedural extrusions.
- Under `ADBE Calder` (C4D):
  - `comp.motionBlur` / `layer.motionBlur = true` **throws an error** (not supported).
  - `Material Options` hides `Reflection Intensity/Sharpness/Rolloff` and `Transparency`; writable coefficients are `Ambient`, `Diffuse`, `Specular`, `Shininess`, `Metal`.
  - Point Lights hide shadow properties (`Intensity`, `Color`, `Falloff` work; `castsShadows` / `shadowDarkness` throw).
  - Text Animator `Blur` does not render on 3D Text layers — keep blurred subtitle text in a 2D bin above 3D layers (or precompose C4D hero text via `ae_3d(hybrid_precomp)`).

## 4. `saveFrameToPng`, `applyPreset`, Expressions, and Snapshots
- **Expression Camera/Light Option Indexing**: In AE Expressions, sub-properties inside `ADBE Camera Options Group` (`Depth of Field`, `Focus Distance`, `Aperture`) or `ADBE Light Options Group` fail if accessed via camelCase (`cameraOption.depthOfField`) or unmapped matchNames in certain locales/renderers. Always index by numeric `propertyIndex` (`c("ADBE Camera Options Group")(2)`) so expressions stay 100% locale-independent.
- **Localized Built-in Preset Filenames**: Localized AE installs (e.g. Simplified Chinese AE) store built-in `.ffx` presets with localized filenames (`淡入.ffx` under English category folders like `Adobe Express/In`). If English name search returns 0, query by `category` or empty `query` with `ae_preset`.
- `comp.saveFrameToPng(t, file)` returns asynchronously (~8ms) and flushes at the comp's current `resolutionFactor`; heavy comps take 10s+ to finish writing. Always wait for stable file size (`waitForFileStable`).
- `layer.applyPreset(file)` applies effects at `comp.time` and often requires `comp.openInViewer()` + exclusively selecting only the target layer. Always restore `comp.time` and prior selection afterward.
- `app.project.save(otherFile)` **hijacks** AE's active file path; use `ae_project(snapshot)` which saves in place and copies via Node.
- `ae_layer(center_anchor)` shifts all position keyframes automatically if `Position` is animated, preserving spatial motion.
- **Parented 3D Camera Local Origin**: When parenting a Camera to a 3D orbit Null placed at `[cx, cy, 0]`, set the camera's local `Position` to `[0, 0, -Z]` and `Point of Interest` (`ADBE Anchor Point`) to `[0, 0, 0]` — otherwise `toWorld([0,0,0])` doubles `[cx, cy]` and throws the subject off-frame.
