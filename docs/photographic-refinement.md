# Phase 7.1 — Photographic Refinement

Baseline `80f7ba7`. Bundled mesa, Accretion, default seed 639202, 10,448 faces, Photo Presence 100%, Transfer Coverage 50%. Chromium with SwiftShader, 1024 × 690 viewport. Both builds used the same settings and camera sequence.

![Top row is Phase 7, bottom row is Phase 7.1. Left to right are Projection, Transfer and Skin.](refinement.webp)

**Top row** is Phase 7. **Bottom row** is Phase 7.1. Crops are from the initial oblique view for Projection and Transfer, then 39 right-arrow steps for Skin.

- **Projection** softens the upper sky boundary on the recessed mass. The two axes fade independently at corners. The fixed projection and depth test are unchanged.
- **Transfer** brings detail back sooner on continuous surfaces. At 50% the upper rock fragment is more legible. The pigment threshold and adhesion field stay fixed. Tested at 0, 25, 50, 75 and 100% coverage.
- **Skin** corrects the horizontal sampling gradient across the angular wrap and widens the material transition near the axis. The change is subtle. The exposed axis and the contrasting image edges can still be seen. The stretch of the strata remains intentional.
- **Material** matched the baseline pixel for pixel. No global sharpening, exposure, aspect ratio, geometry or UI adjustments were made.

## Checks

A separate run starting from Reset View returned identical Skin pixels after 39 orbit steps and another reset. The initial oblique camera and Reset View are intentionally different.

The scene PNG was 2048 × 1817 and fully opaque. The transparent PNG was 4096 × 3634 with alpha spanning 0–255. After resizing the larger export, mean absolute RGB differences on fully opaque pixels were 0.55, 0.55 and 0.49 levels out of 255. Document width matched viewport width at 320, 375, 390, 430 and 844 CSS pixels.

The existing 38 tests and production build passed. This pass covered one bundled image and one engine visually. Other photographs, extreme aspect ratios, the full engine matrix, physical iPhone Safari and GPU timing remain unverified.
