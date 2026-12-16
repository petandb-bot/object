# Photographic Intelligence review

The baseline is Phase 4 at `6693250`. The matched captures use the same source, seed, form and surface controls, orbit angle, and lighting. The studio fits each sculpture to the viewport. A second pass uses Pale and Grain to suppress the photo overlay and make shape differences easier to see.

- [Input photos, depth maps, and region analysis](photographic-depth-review.webp)
- [Regional engine results in Original and Pale with Grain](photographic-forms-review.webp)
- [Formation Ages, Matter, seed, and view comparisons](photographic-material-review.webp)

## Where the photo was lost

- The Depth Anything V2 pipeline interpolated the estimated tensor back to the input photo dimensions. The application interpolated again and normalized the result for its feature grid. Region analysis then averaged it into a 51 or 68 cell grid, and most field operations used those averages.
- The region graph had symmetric depth gaps and colour differences. It recorded proximity and affinity, with no boundary-based near-to-far order in Phase 4.
- Morphology used world coordinates to look up photo colours after parts moved or changed scale. Formation had per-cell ownership, but could still project UVs outside the owner's source region near growing edges.
- The Classic tools continue to read the legacy feature raster. Regional and Formation tools use the native tensor and photo guide for their geometry. The worker retains a separate detail field at up to 320 pixels on Standard and 224 on Compact. Both use their existing region limits and meshing policies. The seven Float32 detail arrays alone occupy at most 1.34 MiB on Compact and 2.73 MiB on Standard for a square source. Those figures exclude image buffers, the model, and GPU resources.

## What the geometry uses

The global field influences the forward and backward placement of volumes. The graph keeps regional depth, boundary ordering, and a shared edge score. Locally, gradient and curvature guide contour profiles and drape. A narrow depth edge can change the outline of a mass or the route of an erosion channel. Colour can steer which side contributes to interpolation at an existing depth step. An isolated colour edge cannot generate a depth step.

Cast and Reverse retain more of the source relief. Aggregate uses depth ordering to limit the blend between disconnected depth layers. Negative uses occluded depth to weight its cavities. Effigy and Remains retain selective edges while preserving their own deformation and surface loss. In Formation, Accretion follows the source relief, Excavation exposes inferred depth boundaries, Negotiation uses the spacing and affinity of photo regions, and Differentiation retains colour through its owner-linked pigment. Rear supports and interiors are sculptural completions inferred from one view.

The texture lookup is local to the supporting mask before it was scaled, translated, or folded. New material outside a photo patch takes pigment from its supporting region. Formation uses the depositing region and the original seed basis. These changes use the existing Memory, Matter, engine, and seed controls.

## Reproduce

Serve the baseline and current builds on different ports. Use the bundled sandstone and `astronaut.png`, `brick.png`, `rocket.jpg`, `coffee.png`, and `grass.png` from the [scikit-image samples](https://github.com/scikit-image/scikit-image/tree/v0.25.2/skimage/data). The low-contrast variant uses Pillow's `ImageEnhance.Contrast` at 0.22 on `grass.png`. The front view uses four orbit steps from the reset camera. Side and rear use 19 and 38 steps. The mutation is the first Mutate from seed 639202.

```sh
node scripts/capture-photographic-review.mjs http://localhost:4193/ http://localhost:4194/ /tmp/object-photo astronaut.png brick.png rocket.jpg coffee.png grass-low.png
python3 scripts/make-photographic-sheets.py /tmp/object-photo . astronaut.png brick.png rocket.jpg coffee.png grass-low.png
```

Run the same capture command with `OBJECT_PHOTO_BENCHMARK=1` for metrics without screenshots. The geometry timings come from the worker and exclude image inference and WebGL rendering. The model time includes preprocessing, inference and per-context setup on the first uploaded photo. Region analysis time includes depth refinement in Phase 4.1. Physical iPhone memory and latency require device measurement.

## Visual findings

- On the coffee photograph, the cup rim now guides a layered cavity in Negative. A related opening remains visible in Regional Cast with Pale and Grain applied. In Remains the same rim survives as incomplete wall-like fragments.
- On the sandstone, small ledges remain visible with the photograph overlay off. Reverse still has a separate branching structure behind the photo-facing surface.
- The brick wall produces a broad depth ramp in both builds. Its repeating mortar lines remain evident as surface texture in Reverse. They do not appear as repeated steps in the depth map.
- The portrait resolves the head, torso, and helmet into separate regions. The Regional Cast keeps the head profile and changes the apparent proportions of the helmet.
- The rocket yields narrower vertical masses with a few detached fragments. The refinement pass initially marked 83 regions on this source. The final speckle merging pass reduced that to 24, compared with 15 in Phase 4. On the low-contrast grass source, Negative still produces a similar pair of masses. On sandstone, Negative can leave a narrow rim as most of the cast is removed. Weak or ambiguous monocular depth, the finite region grid, and the mesh budget continue to constrain the thinnest details.

## Depth analysis and worker costs

Times are wall-clock measurements from software Chromium in one Linux environment. Each analysis row compares the same source, seed, and device budget. The model column shows the complete request to the depth worker, including setup on the first upload and preprocessing and inference. The separately reported analysis is the timed phase inside the morphology worker.

| Tier | Source | Depth worker raster | Refined or feature detail | Region grid | Regions | Morphology analysis (ms) | Model request (ms) |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Standard | Sandstone | Bundled depth | 212×141 → 320×213 | 68×45 | 5 → 5 | 161 → 204 | — |
| Standard | Overlap | 518×345 → 518×350 | 212×141 → 320×213 | 68×45 | 5 → 5 | 133 → 213 | 17587 → 12778 |
| Standard | Architecture | 518×518 → 518×518 | 212×212 → 320×320 | 68×68 | 5 → 5 | 78 → 138 | 8962 → 7808 |
| Compact | Sandstone | Bundled depth | 154×103 → 224×149 | 51×34 | 6 → 7 | 55 → 102 | — |
| Compact | Overlap | 518×345 → 518×350 | 154×103 → 224×149 | 51×34 | 6 → 5 | 5 → 203 | 9966 → 11871 |
| Compact | Architecture | 518×518 → 518×518 | 154×154 → 224×224 | 51×51 | 5 → 5 | 6 → 80 | 4804 → 4690 |

The baseline returns the photo-aligned interpolated dimensions. Phase 4.1 returns the native tensor dimensions. Letterboxing was disabled in this model configuration. Both rasters refer to the same full photo UV space, including after rounding to the model patch dimensions.

Geometry timings and face counts below are medians across the three matched sources. Selection times are measured after photo analysis. Negotiation can reuse the history built while opening the next photo because it was still the active engine. Mutate uses the next seed. The parameter change sets Memory from 65 to 82 after Undo restores the initial seed.

| Tier | Engine | Selection (ms) | Mutate (ms) | Memory (ms) | Selection faces | Mutated faces | Memory faces |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Standard | Cast | 266 → 223 | 122 → 160 | 117 → 101 | 8,264 → 9,228 | 8,756 → 9,240 | 8,284 → 9,256 |
| Standard | Aggregate | 221 → 151 | 115 → 126 | 188 → 127 | 6,792 → 7,216 | 8,556 → 8,544 | 6,852 → 7,348 |
| Standard | Negotiation | 24 → 33 | 163 → 100 | 100 → 89 | 10,180 → 10,604 | 10,792 → 10,244 | 10,284 → 10,032 |
| Compact | Cast | 70 → 92 | 65 → 92 | 29 → 36 | 4,208 → 4,688 | 4,416 → 4,712 | 4,224 → 4,700 |
| Compact | Aggregate | 54 → 51 | 47 → 49 | 48 → 46 | 3,616 → 3,800 | 4,408 → 4,540 | 3,648 → 3,856 |
| Compact | Negotiation | 15 → 13 | 69 → 78 | 34 → 73 | 6,204 → 5,864 | 6,104 → 5,804 | 6,180 → 5,836 |

The extra work is concentrated in photo analysis. The same depth field is reused for later geometry changes. Across these three photos, Compact Cast adds 22 ms on selection and 27 ms on Mutate. Compact Negotiation adds 39 ms for the Memory change. Worker grid bounds are unchanged. These timings exclude real-device rendering and PNG encoding.

## Verification

`npm test` passed 31 tests and `npm run build` produced the review build. Chromium exercised all 16 engines, both Classic variants, Mutate, Undo, Age, stale worker replies, Finish and Light reuse, and 2048 and 4096 px alpha PNG exports. Playwright WebKit covered mobile widths from 320 to 440 px, short and landscape viewports, and switching between mobile and desktop controls. The model used WASM during the comparison captures. An induced WebGPU model-load failure recovered through WASM. The full-size WebGPU inference did not finish within the software adapter’s 135-second smoke-test window.
