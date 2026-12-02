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

## 5. Value Dimensions vs Temporal Ease (AE 2027 Host Readback)
- Gemini's local AE 2027 **27.0x78** regression passed in an isolated composition via `AfterFX.com -noui`; these observations are host evidence, not assumptions for every property type or AE version.
- **Value component count is not Temporal Ease array length.** Inspect existing `property.keyInTemporalEase(k)` / `keyOutTemporalEase(k)` and value readback before inferring dimensions from `PropertyValueType`.
- On 2D layers, Transform Position / Anchor Point may report `ThreeD_SPATIAL`, and Scale may report `ThreeD`, while native writes accept 2 or 3 components.
  Do not reject these legal inputs solely from the enum; `keyframe_set` passes them through without padding and leaves native defaults to AE.
- `COLOR` accepts RGB or RGBA values and can read back RGBA, but its in/out `KeyframeEase` arrays each contain **one element**.
- Current `bezierToEaseArrays` converts color Euclidean distance / duration to a single speed, multiplying by **255** before applying the Bezier endpoint slope, based on this local AE 2027 readback.
  This is the **Temporal Ease speed** scale (0–255 color units per second, not a speed clamp); keep color value writes in their normalized RGB/RGBA form.
- Real Shape Fill Color readback: RGB `[1, 0.2, 0.1]` → `[0.1, 0.8, 1.0]` succeeded with `easeInOut` / `expoOut` and subsequent `snappy`; values read back as RGBA and in/out ease lengths were 1.
  No numeric speed is recorded here without its segment duration. The related `bezier.test.mjs` assertions check implementation behavior in Node, not an independent host run.

## 6. Host LiveObject Equality
- Resolving the same native property twice in real AE can yield `a === b` as `false` while `a == b` is `true`: ExtendScript wrappers need not share JS identity.
- `keyframe_copy` uses `srcProp == dstProp && shift === 0` to short-circuit a same-track copy with zero effective time shift, preserving `keyLabel` and spatial tangents by avoiding rewrites.
  A Node VM fixture returning the same JS reference cannot establish this host equality behavior.

## 7. Headless JSX Output Paths
- For headless JSX readback, prefer an explicit absolute output path with forward slashes; `Folder.temp` and Windows `TEMP` need not resolve to the same directory.
  This was Gemini's troubleshooting suggestion, **not a confirmed cause** of the failure investigated in this run.
