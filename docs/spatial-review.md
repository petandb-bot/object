# Spatial Composition review

The baseline is the merged Mobile Studio build at `5c1bf2d`, tagged `stable-mobile-studio`. Both builds use the same photograph, seed, surface controls, and device budget within each comparison.

- [Regional forms and source comparison](spatial-composition-review.webp)
- [Age, seed, Matter, and view comparison](spatial-formation-review.webp)

## What changed

| Engine | Change |
| --- | --- |
| Regional Cast | Tilts photo-aligned sections and sets neighboring sections at different depths. |
| Regional Effigy | Spaces lobes around a dominant mass and bends their attachment spans. |
| Aggregate | Adds a hierarchy of body sizes and offsets. Photo boundaries rank attachments and the bridges start inside their supporting bodies. |
| Negative | Cuts tilted openings using connected void outlines. The depth of the main opening and the secondary recesses can differ. |
| Remains | Uses local depth slopes to orient fractures. Nearby material can recede into a recess or survive as a thinner companion fragment. |
| Reverse | Offsets rear struts using gaps between source regions and carves recessed openings into the backing. |
| Accretion | Starts with staggered seed volumes. Their size, direction, and depth affect the deposit strata. |
| Excavation | Follows local depth changes as erosion cuts into the original deposits. |
| Negotiation | Uses the relationship between photo regions to keep a narrow corridor available between competing fronts. |
| Differentiation | Changes the packing of the outer layer near the reserved corridor and emphasizes dense cores around photo detail. |

Area and depth control relative mass. Boundary depth changes steer placement and direction. Connected gaps inform voids as well as the reach of individual attachments. The existing six Matter choices modulate spacing, thickness, or curvature. Classic forms continue to use their existing engine paths.

On phones, the Light tab opens with the rig selector and the existing Light settings disclosure. Exposure, Reflection, and Direction retain their values while the disclosure is closed.

## Reproduce the review

Serve the `stable-mobile-studio` build and the Phase 4 build on separate ports. The bundled sandstone is used as the natural source. The other sources are `astronaut.png`, `brick.png`, `rocket.jpg`, and `grass.png` from the [scikit-image samples](https://github.com/scikit-image/scikit-image/tree/v0.25.2/skimage/data). Use Pillow's `ImageEnhance.Contrast` at `0.22` on `grass.png` to reproduce `grass-low.png`. Both builds use the same depth model for imported photos. The app's first seed is `639202`, and Seed B is the first Mutate from that state.

```sh
node scripts/capture-spatial-review.mjs http://localhost:4173/ http://localhost:4174/ /tmp/object-spatial astronaut.png brick.png rocket.jpg grass.png grass-low.png
python3 scripts/make-spatial-sheets.py /tmp/object-spatial .
```

Set `OBJECT_SPATIAL_BENCHMARK=1` on the same capture command to run the timing trials and write `metrics.json`. The script takes three runs per engine and tier, alternating the build order. The elapsed value comes from the morphology worker after image analysis. The face count is the full geometry reported by the studio. On each Negotiation run the standard initial Age of 100 is followed by Mutate, Undo, and a return to Age 65. Age 65 uses the checkpoint at step 16 with zero new simulation steps and builds the mesh for that state. The review uses headless Chromium with software rendering and WebKit for layout checks.

## Visual observations

- At Age 100, sandstone Accretion now opens a gap between the upper and lower deposits. The sandstone Excavation pass also exposes a larger channel through the core.
- The rear of sandstone Reverse has a lower diagonal connection. In the portrait, Regional Effigy retains recognizable photographic traces around the thinner joint.
- Sandstone Negative still reads as a slab from the side. On the brick wall source, the round opening seen on the right of the baseline gives way to a flatter lobe. The degree of change depends on how the source decomposes into regions.
- In sandstone Aggregate, Fiber spans the gap from the main block to the small lobe where Wax stays compact. Auto Matter still leaves a separate side fragment in the rocket Aggregate. On the low-contrast source, areas of Negative remain visually similar across some seeds. The sheets retain these cases alongside the stronger results.

## Worker timings and mesh sizes

Median of three paired Chromium runs on the bundled sandstone, using default shape controls and Auto Matter. Times exclude image analysis, WebGL rendering, and PNG export. Mesh faces are the display counts. Grid resolution is listed as reported by the worker.

| Tier | Engine | Operation | Time (ms) | Faces | Grid |
| --- | --- | --- | ---: | ---: | ---: |
| Standard | Aggregate | First generation | 181 → 169 | 5,332 → 5,356 | 54 |
| Standard | Aggregate | Mutate | 124 → 118 | 6,036 → 6,252 | 54 |
| Standard | Negotiation | First generation | 309 → 214 | 10,228 → 10,108 | 49 |
| Standard | Negotiation | Mutate | 160 → 141 | 10,408 → 10,792 | 49 |
| Standard | Negotiation | Cached Age 65 | 47 → 28 | 10,088 → 9,228 | 49 |
| Compact | Aggregate | First generation | 82 → 105 | 2,692 → 2,920 | 39 |
| Compact | Aggregate | Mutate | 57 → 56 | 3,248 → 3,412 | 39 |
| Compact | Negotiation | First generation | 204 → 118 | 7,176 → 6,160 | 39 |
| Compact | Negotiation | Mutate | 98 → 95 | 5,708 → 5,896 | 39 |
| Compact | Negotiation | Cached Age 65 | 11 → 10 | 6,232 → 5,704 | 39 |

Values compare Mobile Studio → Phase 4. This measurement reflects one source and a Linux test environment. Mobile layout coverage uses browser emulation. Physical iPhone timing and export remain unmeasured.

Compact Aggregate added 23 ms on the first generation in this run. The largest face increase in the table is 384 faces for Standard Negotiation after Mutate. Standard and Compact retained their respective grid resolutions.

## Verification

The unit suite covers deterministic replay, six Matter choices, mask outlines, attachment depth, finite geometry, and both worker budgets. The browser review checked the 16 selectable engines and both Classic variants of Cast and Effigy, stale worker responses, Undo, cached Age, and Finish and Light reuse. Chromium exported both 2048 and 4096 px PNGs with transparent, translucent, and opaque pixels. The mobile review ran on Chromium and WebKit at widths from 320 to 440 px, with portrait, short, landscape, and desktop-breakpoint cases.
