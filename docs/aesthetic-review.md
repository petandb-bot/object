# Phase 5 · Aesthetic Refinement

[Phase 4.1](https://github.com/petandb-bot/object/tree/stable-photographic-intelligence) is the merged main commit `99219cc`. The image analysis, source depth model, Mobile Studio, six Matter choices, Finish and Light controls are unchanged. The changes are in how matter occupies the available space and how a surface records that process.

## Visual review

- [Source, Original and Pale with Grain](aesthetic-forms.webp)
- [Additional results from the same run](aesthetic-variations.webp)
- [Three angles, three seeds and all six materials](aesthetic-space.webp)
- [Four growth histories at Ages 0, 50 and 100](aesthetic-formation.webp)
- [Negative extraction failures and recovered fragments](aesthetic-thin-wall.webp)

Each pair uses the same photo, view, Archive lighting, seed and settings. The initial seed is 639202. The next two are 548392615 and 209651553, reached by pressing Mutate twice. The form controls are at their defaults. Matter is Auto except in the six-material comparison. Grain disables the photo overlay. Pale also reduces colour cues. The studio fits the form to the viewport, so apparent size in separate views is not a volume measurement.

### What to look for

- With the sandstone, the lip above the main Cast opens out. Reverse has a longer reach behind the face and a different support visible from the back. Negative keeps a sparse arch across all three seeds. The changes in the opening and broken tips are easier to see from the side. Its overall silhouette remains similar.
- The portrait in Effigy has an offset mass projecting to the right above the lower form. The gap stays visible in Pale with Grain. Cast retains more of the broad head shape.
- On the sandstone, the mature Excavation joins small openings into a wider horizontal channel. Accretion builds into that interval, leaving only a narrow split near the upper body. Negotiation stretches the lower branch and thins the upright junction. The two clusters in Differentiation still resemble one another at Ages 50 and 100, with more change inside the shell.
- Aggregate viewed head-on can look nearly unchanged in Chalk or Wax. With Skin the rigid inserts remain conspicuous, and with Fiber the thin span pulls away from the mass. The photographic pigment in Inclusion can leave the interior paler than the old wax centre.
- In the cup study, Remains loses a patch of the rim and exposes long fibres against open space. Negative keeps the rim with a small central opening, while the hole in the older Cast fills in. The latter loses some of the recognizable cup shape. The brick and grass studies can still look like plates. Low-contrast Negative resolves into two isolated fragments in both versions.

## What changes

The regional field finds a stretch of boundary with support from the local depth range, occlusion, edges and texture. The seed favours a direction along that boundary. A smooth falloff scaled to the region concentrates wear, pores and changes of thickness there. The quiet side still carries the original depth. Material roughness and pigment depend on the local section and its exposure. An Inclusion takes its interior pigment from the deformed host's own source mapping.

| Engine | Structural change |
| --- | --- |
| Regional Cast | The face follows source relief while backing and local thickness accumulate toward an off-centre edge. |
| Effigy | Secondary masses pull across the principal axis. The folded endpoints carry the tension of a membrane or fibre bundle. |
| Aggregate | Relative weight, the local edge and seed change the size and reach of secondary pieces. Strong neighbouring contacts can brace a suspended connection. |
| Negative | Mouths follow the displaced pocket. Their position, size and penetration vary. A weak local wall can stop a cut. |
| Remains | The fracture advances toward a selected boundary. Depth and material resistance change how much survives along the break. |
| Reverse | A plate projects forward while a separate rear support reaches toward an occluded boundary. |
| Accretion | A bank grows unevenly across the relief. Supply, elevation and barriers govern when each deposit arrives and where growth stops. |
| Excavation | Erosion propagates from exposed neighbours. Deep, resistant cells can interrupt the channel. |
| Negotiation | Narrow fronts turn as they extend. Contacts compact, some crossings are blocked and growth can turn along a seam. |
| Differentiation | An uneven cap stops locally above older cells, allowing the mineral interior to approach the surface. |

Formation reads neighbouring birth times, ownership, pressure and erosion at the actual section to vary roughness and pigment. It retains the original seed basis for source UVs. All four engines keep the 24-step history, checkpoint interval and existing compact and standard lattices. Surfaces and interiors beyond the visible photo are sculptural completions.

## Negative at the sampling limit

The normal review set includes deliberately sparse shapes. A separate regression fixture isolates a different problem. An 11-cell strip just one cell wide was placed between sampling planes, with Skin, Compact, grid 35, zero mass, cohesion and complexity, and full memory. The former sampler missed the entire surface for 11 of 16 seeds. The other five had 12–32 faces. Phase 5 generated 64–76 faces in all 16 cases. Some strips still split into fragments. These numbers describe a constructed stress case and cannot estimate a failure rate on everyday photos.

The pocket's deepest mask point is transformed with its offset, rotation, section and fold. When the local wall is weak, the cut can stop around this point and the extraction grid is phased to sample it. The operation only retains material within the original field. There is no minimum volume, extra grid resolution, retry with a different seed or selection among generated works.

## Worker measurements

The bundled sandstone was processed in headless Chromium on Linux with software graphics. After one warm-up per engine, the benchmark replays three seeds three times each. Every row reports the median of nine runs, in order from Phase 4.1 to Phase 5. The overall row uses all 90 runs per version and tier. Auto Matter and default parameters are held fixed, with Age 100 for Formation. The time covers generation in the worker after analysis. It excludes the depth model, rendering, export and time spent on UI events.

| Engine | Standard ms | Standard triangles | Compact ms | Compact triangles |
| --- | ---: | ---: | ---: | ---: |
| Cast | 235 → 111 | 7,144 → 7,580 | 65 → 97 | 3,496 → 3,692 |
| Effigy | 180 → 86 | 6,144 → 5,700 | 42 → 80 | 2,972 → 2,776 |
| Aggregate | 282 → 135 | 6,488 → 6,688 | 80 → 84 | 3,320 → 3,384 |
| Negative | 128 → 67 | 2,460 → 2,460 | 28 → 17 | 1,208 → 1,224 |
| Remains | 354 → 175 | 4,080 → 4,024 | 107 → 78 | 3,068 → 3,076 |
| Reverse | 691 → 460 | 7,652 → 7,564 | 216 → 204 | 4,636 → 4,444 |
| Accretion | 194 → 126 | 11,728 → 11,008 | 45 → 109 | 5,428 → 5,204 |
| Excavation | 151 → 257 | 13,840 → 13,448 | 95 → 166 | 6,744 → 6,604 |
| Negotiation | 109 → 88 | 10,244 → 9,400 | 110 → 126 | 5,604 → 5,256 |
| Differentiation | 129 → 222 | 22,408 → 23,064 | 146 → 212 | 10,940 → 11,624 |
| Overall | 204 → 144 | 7,472 → 7,572 | 94 → 113 | 4,222 → 4,082 |

Timings varied considerably between runs. Standard improved overall in this sample. Excavation and Differentiation took longer on both tiers, and Compact increased by 19 ms overall. Several Compact engines slowed even with fewer triangles. These are measurements from one cloud machine and one bundled image. They do not predict phone performance.

The extractor reuses a mask section along a column. Formation skips sites outside every seed's permitted domain and keeps the history order. The new site index costs four bytes per eligible cell in the cached field. Mesh grids and checkpoint counts stay unchanged.

The captures and interactive browser checks preceded this final performance pass. A separate check on a synthetic building scene compared the compiled workers before and after optimization. All 21 designs on each tier had identical volume, positions, indices, UVs, colour and material attributes. All triangle counts also matched the earlier sandstone benchmark. The final production build passed the unit tests and the browser worker benchmark.

## Reproduction

Serve separate production builds for the tag and this branch. Install Playwright and Chromium as described in the README. The paired review uses the bundled landscape plus the [scikit-image samples](https://github.com/scikit-image/scikit-image/tree/v0.25.2/skimage/data) used in the [photographic review](photographic-review.md), including the same grass at original contrast and at 0.22 contrast. The front, side and back are four, 19 and 38 orbit steps from Reset View.

```sh
OBJECT_AESTHETIC=1 node scripts/capture-photographic-review.mjs http://localhost:4195 http://localhost:4196 /tmp/object-art astronaut.png brick.png rocket.jpg coffee.png grass-low.png grass.png
python3 scripts/make-photographic-sheets.py /tmp/object-art . astronaut.png brick.png rocket.jpg coffee.png grass-low.png grass.png
node scripts/benchmark-aesthetic.mjs http://localhost:4195 http://localhost:4196 /tmp/object-art/worker.json
```

## Browser checks

- Chromium exercises all 16 engines, both optional Classic paths and all four Formation engines in Compact mode at grid 39.
- Playwright WebKit passes nine phone widths from 320 to 440 CSS pixels, simulated safe area insets, a short viewport, portrait and landscape layouts, tab switching, Mutate, Undo and the desktop breakpoint. This is Linux browser emulation. Physical iPhone GPU memory, latency and Safari export remain unverified.
- The local build and 34 tests pass, including named regressions for the narrow Negative pocket, boundary concentration, geometry differences with one shared Matter and temporal replay.
- Chromium reuses the mesh when changing Finish or Light. Stale replies, a rapid sequence of Age edits, Undo, and worker recovery return to the expected render.
- The Chromium export check uses Differentiation, Inclusion and Age 65. It decodes each PNG and counts alpha values, including transparent corners.

| Light | Dimensions | Bytes | Transparent | Partially transparent | Opaque |
| --- | --- | ---: | ---: | ---: | ---: |
| Archive | 2048 × 1889 | 1,286,236 | 2,851,299 | 267,305 | 750,068 |
| Raw | 4096 × 3779 | 2,886,360 | 11,412,363 | 1,061,164 | 3,005,257 |
