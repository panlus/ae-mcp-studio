# Compositing Architecture & Precomp Isolation Patterns

Use precompositions deliberately to work around After Effects per-comp / per-layer constraints while keeping the timeline clean and editable.

## 1. Hybrid 3D Renderer Precomp (Classic 3D Master + C4D / Advanced 3D Child)
- **Trigger**: A scene needs extruded/beveled 3D text or shape geometry (**Cinema 4D / `ADBE Calder`**) or GLB/IBL (**Advanced 3D**), while the overall comp also needs **Classic 3D features**: Motion Blur, blending modes, layer styles, track mattes, Adjustment Layers, or 3D Text per-character Blur animators.
- **Anti-Pattern**: Flipping the entire master comp to `C4D` loses Motion Blur, text Blur animators, blend modes, and adjustment layer compositing across all other elements.
- **Standard Pattern**:
  1. Keep the master comp on `classic`.
  2. Call `ae_3d(action="hybrid_precomp", layers=[...], name="PRE_3D_Hero", renderer="c4d", syncLights=true)`.
  3. **CRITICAL**: Leave `collapseTransformation` **OFF** on `PRE_3D_Hero` inside the master comp — enabling Collapse Transformations inherits the parent Classic 3D renderer and wipes out C4D extrusions!
  4. Camera sync: `ae_3d(link_camera)` handles both unparented cameras (`valueAtTime`) and Null-rigged parented cameras (`toWorld` + exact roll recovery + `startTime` offset).
  5. Restore motion blur on the flat 3D precomp pass by adding `CC Force Motion Blur` or `Pixel Motion Blur` in the master comp, plus `Glow` / `Deep Glow` safely in Classic 3D.

## 2. Single-Layer Pipeline Order Reset (`Masks -> Effects -> Transform`)
- **Trigger**: AE strictly evaluates every single layer in fixed order: **Masks → Effects → Transform (Scale / Rotation / Position)** (except Shape/Text specifics). When you need to **animate position/scale/rotation first** and *then* apply a global screen-space mask, displacement map, warp, or pixel-level trail (`Echo`, `CC Wide Time`), single-layer evaluation applies the effect *before* transform.
- **Pattern**: Precompose with `moveAllAttributes=true` (`ae_layer(precompose)`) — animating transforms inside the child comp and placing the global Mask / Distortion / Echo on the precomp layer in the master comp.

## 3. Particle / Fog Depth Sandwich Around 3D Precomps
- **Trigger**: `PRE_3D_Hero` (C4D/Advanced 3D precomp) sits as a 2D pixel layer inside Classic 3D, so 2D generators like `CC Particle World` / Trapcode Particular / Optical Flares won't automatically Z-intersect it.
- **Pattern**: Stack **BG Atmosphere (Far) → `PRE_3D_Hero` → FG Atmosphere (Near)**, sharing the master comp camera. Use Particular Far/Near Vanish Z-Planes or `CC Particle World` Depth Cue/producer Z-offsets so foreground dust passes across the hero title without breaking 3D integration.

## 4. 3D Bin Isolation (Preventing 2D Layers from Breaking 3D Z-Sort)
- **Rule**: Any non-3D layer (including a 2D Solid/Shape/Text or Adjustment Layer) sandwiched between two 3D layers in Classic 3D splits the 3D render bin and breaks Z-depth sorting.
- **Pattern**: Stack cleanly:
  - `00_CTRL / Cameras / Lights / 2D Overlays & Vignettes & Color Grade` (Top)
  - `3D Bin` (contiguous 3D layers)
  - `Background / 2D Solids` (Bottom)

## 5. Time & Master-Loop Isolation
- **Trigger**: You want to speed-ramp, freeze, ping-pong, or stagger multiple instances of a multi-layer animated asset.
- **Pattern**: Build the clean animation at 1x speed inside a subcomp (`leave` transforms/timing clean), then apply `ae_layer(time_remap)` or `expr-loop-out` on the precomp layer in the parent edit comp.

## 6. Stage / Ultra-Wide LED Multi-Screen Slicing
- **Trigger**: Large commercial LED stages (e.g., `11760x1100` split into irregular cabinets/screens).
- **Pattern**: Design everything in one unified `Master` comp, then slice via `ae_comp(action="slice_screens")` which pins each slice's anchor to `[0, 0]` top-left and offsets `[-x, -y]` so odd dimensions never shift by `.5px` subpixel blur.
