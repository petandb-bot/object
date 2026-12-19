# object

object is a browser studio that uses photographs as raw material for sculpture. A bundled sandstone scene opens with precomputed depth. Open or drop a photo, or use the camera on a secure origin. Pick an engine and a Finish, and use the Texture control to switch between the fine photograph and the sampled Grain finish. Shape the result with Depth, Integrity, Density, and Structure. Mutate makes a new seeded variation and Undo restores the previous design. Drag to orbit, scroll or pinch to zoom, and use Reset View to return to the front. Photo saves the current view as a PNG with a 2048 or 4096 px long edge. Set PNG background to Transparent in Studio settings for an alpha-channel export.

## Photographic Presence

Choose **Photo** under Texture to explore four expressions on the same sculpture. Switching keeps the form, light and viewpoint in place.

- **Material** is the default. The image becomes pigment, grain and fragments carried by the form.
- **Projection** places one photograph across the surfaces facing the front. Use **Reset View** to see the fragments line up, then orbit to reveal the gaps between them.
- **Transfer** lets parts of the image survive on the surface. Some areas keep fine detail while others hold only a stain or reveal bare material.
- **Skin** wraps one photograph around the sculpture. Lines bend across ridges and faces stretch over folds. Turn the sculpture to discover parts of the image along its sides and back. [Compare the four expressions](docs/skin-review.md).

**Photo Presence** adjusts image strength in Projection, Transfer and Skin. In Transfer, **Transfer Coverage** changes how much of the surface holds the image.

[View the matched sculptures and orbit comparison](docs/presence-review.md)

## Development direction

**Keep the interface simple and the generated objects unpredictable.**

Development focuses on the generation algorithms and the aesthetic quality of the resulting sculptures. Use the existing controls for new formation principles wherever possible. Preserve Mutate, Undo, Age, Matter, Finish, Light, and still PNG export. Keep generation times close to the current baseline. See the [roadmap](ROADMAP.md) for priorities and scope.

## Run

Requires Node.js 20.19+ or 22.12+.

```sh
npm install
npm run dev
npm test
npm run build
npm run preview
```

## Mobile studio

The mobile studio keeps the sculpture, grouped **Engine** selector, **Mutate**, and **Undo** visible while the controls scroll beneath them. **Form** holds shape controls and Formation Age, **Surface** holds Matter, Finish, and Texture, and **Light** holds the lighting preset. Expand **Light settings** for Exposure, Reflection, and Direction. Open **Settings** for the source thumbnail, background, PNG options, and depth tools. A short or landscape viewport can scroll as a page.

[Mobile controls](docs/mobile-review.webp) · [Width comparison](docs/mobile-width-review.webp)

## Material Intelligence

Select **Aggregate**, **Negative**, **Remains**, or **Reverse** under **Morphology**. Regional Cast and Effigy share the same materials. Their Classic forms are still available in Studio settings.

**Matter** shapes mass, folds, cavities, and supporting structures. **Finish** changes color and reflectance and reuses the current geometry. Auto chooses Matter from the engine and the source. Mutate advances the structural seed and its independently derived material seed. Undo restores the previous design. Studio settings offers a **Region analysis** overlay with adjacency, generation time, and field resolution.

| Matter | Structure |
| --- | --- |
| Chalk | Cohesive, matte fragments with erosion and pores concentrated near image edges. |
| Wax | Thick, sagging casts with smoother joins, buried color, and a hard core in Aggregate. |
| Skin | Thin folds and torn membranes held between solid supports. |
| Alloy | Hard folds and compressed sections with directional sheen and local oxidation. |
| Fiber | Tapered bundles with shared junctions that bridge masses or emerge from a fracture. |
| Inclusion | A translucent enclosure with recessed pigment geometry and varying optical thickness. |

The [Matter comparison](docs/material-review.webp) keeps the photo, engine, seed, and lighting fixed through six materials and three views. The [Morphology comparison](docs/morphology-phase2-review.webp) shows the effect of the four engines, three views, and a seeded mutation on different sources. The previous version is tagged [stable-morphology](https://github.com/petandb-bot/object/tree/stable-morphology).

## Light and Surface

Use **Light** to switch rigs while keeping the current sculpture and view. **Diffuse** softens highlights, **Archive** uses balanced neutral lights, **Single** emphasizes cavities, and **Underlight** lights thin surfaces from below. **Strip** loads a rectangular area light on demand. **Raw** displays the surface colors and transparency through an unlit shader output.

Expand **Light settings** to set **Exposure** in EV, **Reflection**, and **Direction**. Reflection adjusts direct specular light, environment reflections, and clearcoat. Low settings recover diffuse color in metals. Direction rotates the key light around the sculpture. **Reset Light** restores Auto and the original exposure. PNG exports use the current rig.

- [Lighting comparison](docs/lighting-review.webp)
- [Reflection comparison](docs/reflection-review.webp)

The Phase 2 baseline is tagged [stable-material-intelligence](https://github.com/petandb-bot/object/tree/stable-material-intelligence).

## Artificial Morphogenesis

The **Formation** selector adds four time-based processes alongside the existing engines.

| Formation | Process |
| --- | --- |
| Accretion | Deposits advance from photo regions in differently timed strata. |
| Excavation | An eroding front follows depth boundaries and exposes channels, pigment, and supporting fibers. |
| Negotiation | Neighboring fronts compete for space and can join along shared seams. |
| Differentiation | Mature deposits form enclosed pigment and a translucent outer layer. |

**Age** selects one of 25 states from the first deposits to the mature object. It works with Mutate, Undo, and PNG export. The worker uses checkpoints every four iterations and reuses the analyzed image. **Matter** changes directional growth, packing, and erosion resistance. **Finish** and **Light** reuse the mesh. Cell provenance and deposition age control pigment and surface photo traces.

- [Input and seed comparison](docs/formation-review.webp)
- [Age and view comparison](docs/formation-age-review.webp)
- [Matter comparison](docs/formation-material-review.webp)

The Phase 2.1 baseline is tagged [stable-light-surface](https://github.com/petandb-bot/object/tree/stable-light-surface).

## Spatial Composition

Photographic region boundaries, depth changes, and visual texture guide the spacing, orientation, and weight of each part. Regional Cast and Effigy offset their volumes in depth. Aggregate anchors spans in the bodies they connect. Negative shapes its openings from connected areas of the source. Remains exposes localized breaks, and Reverse places supports and recesses behind its photographic surface.

Formation applies the same regional evidence to the placement and direction of early deposits. Accretion builds unequal strata, Excavation cuts across depth bands, Negotiation keeps selected gaps open between advancing fronts, and Differentiation varies the density and shelter around its inclusions. Matter alters the spacing, thickness, or flexibility of these structures.

- [Morphology and source comparison](docs/spatial-composition-review.webp)
- [Age, seed, Matter, and view comparison](docs/spatial-formation-review.webp)
- [Review notes and performance measurements](docs/spatial-review.md)

The mobile baseline is tagged [stable-mobile-studio](https://github.com/petandb-bot/object/tree/stable-mobile-studio).

## Photographic Intelligence

Regional and Formation engines use a detailed depth field alongside the smaller region grid. Colour guides interpolation at supported depth boundaries. Ordered occlusions influence separation and erosion, while some depth and curvature survive inside individual masses. Transformed surfaces sample their own source regions, and generated backing and growth carry material pigment. **Memory** still controls the influence of the photograph.

Open **Region analysis** in Studio settings to see the depth map and region diagram. The [review notes](docs/photographic-review.md) describe the matched builds, photographs, and worker measurements.

## Aesthetic Refinement

A seeded area along a photographic boundary concentrates folds, wear and changes in thickness. Other surfaces can stay quiet. Negative can sample a narrow supporting wall between grid planes. Formation uses uneven deposits, connected erosion, compressed contacts and openings in the shell. The original photo region supplies pigment at exposed sections and inside inclusions. The same controls and resolution budgets apply.

[Phase 4.1 baseline](https://github.com/petandb-bot/object/tree/stable-photographic-intelligence) · [Phase 5 comparison](docs/aesthetic-review.md)

### Review build

Download **object-aesthetic-preview** from the **Morphology review** workflow, extract it, and serve the folder over HTTP, for example with `python3 -m http.server`.

To regenerate the browser captures, start `npm run preview` after building. Install Playwright with `npm install --no-save --package-lock=false playwright` and `npx playwright install chromium`. The capture script takes the app URL, an output directory, and at least two local photos. It always includes the bundled sandstone sample.

```sh
node scripts/capture-material-review.mjs http://localhost:4173/ /tmp/object-review astronaut.png rocket.jpg coffee.png
python3 scripts/make-review-sheets.py /tmp/object-review .
```

To reproduce the lighting review and the WebGL, export, and layout checks, use the bundled source with the same preview server.

```sh
node scripts/capture-lighting-review.mjs http://localhost:4173/ /tmp/object-light-review
python3 scripts/make-lighting-sheets.py /tmp/object-light-review
```

To reproduce the Formation review, use the sandstone sample and the five photos in the command below.

```sh
node scripts/capture-formation-review.mjs http://localhost:4173/ /tmp/object-formation astronaut.png brick.png grass.png coffee.png rocket.jpg
python3 scripts/make-formation-sheets.py /tmp/object-formation .
```

To check the mobile layout and regenerate the phone screenshots, run the mobile review against the preview server. Add a local photo to include the file-picker, virtual camera, and AI depth checks. Set `OBJECT_MOBILE_BROWSER=webkit` to use Playwright WebKit after installing it with `npx playwright install webkit`.

```sh
node scripts/capture-mobile-review.mjs http://localhost:4173/ /tmp/object-mobile
```

The sheet scripts require Pillow 10.1 or newer. The review photos are available from the [scikit-image sample directory](https://github.com/scikit-image/scikit-image/tree/v0.25.2/skimage/data).

## Engines

| Engine | Geometry |
| --- | --- |
| Residue | Variable grains follow depth, edges, textures, and areas of local loss. |
| Sediment | Uneven depth intervals and regional directions form contoured, extruded strata. |
| Fracture | Feature-guided cells split into beveled-looking shards across strong depth gradients. |
| Anatomy | Tapered fibers trace local luminance and depth tangents and separate across discontinuities. |
| Apparition | Layered translucent splats cluster by luminance, depth, and local contrast, leaving voids. |
| Displacement | A connected surface folds and partially inverts according to depth and seeded regional fields. |
| Cast | Regional masses fuse into a thick cast with sculpted sides and recesses. Classic retains the radial closed relief. |
| Effigy | Connected or suspended bodies follow the region graph and the position of recesses. Classic retains the folded aperture form. |
| Aggregate | Neighboring regions determine solid masses, joins, thin membranes and sparse dust. |
| Negative | Connected recesses and gaps form closed casts with carved cavities. |
| Remains | Broad selective erosion leaves a solid fragment, surviving photographic skin and exposed fiber bundles. |
| Reverse | A photo-related front is backed by cavities, branches, membranes and occasional inclusions. |

## Implementation

- `src/analysis/` decodes oriented images, aligns model depth with the source grid, clips depth percentiles, and caches shared image features.
- `src/workers/depth.ts` runs Transformers.js with ONNX Runtime Web and [Depth Anything V2 Small](https://huggingface.co/onnx-community/depth-anything-v2-small) at a pinned revision. It tries WebGPU, then single-threaded WASM. The initial model download uses Hugging Face. Photo pixels stay in browser memory.
- `src/analysis/regions.ts` clusters the depth and color grid and measures boundaries, orientations, voids, and adjacency.
- `src/formation/` derives seeds from region masks and simulates bounded growth, contact, and erosion on a typed-array lattice. Surface extraction reuses the Morphology assembler.
- `src/morphology/` caches signed distances from connected region and void masks. Local depth varies the thickness of the extruded contours. Surface Nets expands a sampled axis when the solid touches the lattice boundary. The same composition combines these fields with anchored membranes and fiber bundles.
- `src/workers/morphology.ts` caches the decomposition per depth revision and transfers typed mesh buffers. The main thread coalesces rapid edits and caches the most recent form for appearance changes.
- `src/engines/` contains the classic generators. Identical analysis, device budget, settings and seed produce the same geometry.
- `src/rendering/` handles Three.js/WebGL 2, material properties, camera controls, replacement and disposal of geometry, and PNG capture.
- `public/samples/` contains an original generated photograph and its precomputed AI depth.

Photo textures are sampled separately from the geometry grid, up to 3072 px on desktop and 2048 px on compact devices. Original Finish preserves more of the source color and contrast. Regional forms keep sparse photo traces, embed pigment from the source, and reveal color along eroded layers. In Material, point clouds use sampled color. Depth is relative, with nearer values larger. Approximate luminance-based depth is labeled while inference runs or after a failure. Studio settings accepts an aligned grayscale depth map (white is near) and offers an AI retry after failure.

## GitHub Pages

Push the source to the `main` branch of your GitHub repository. In **Settings → Pages → Build and deployment**, set **Source** to **GitHub Actions**. Run **Deploy object to GitHub Pages** in the Actions tab or push a new commit. Vite generates relative asset paths in `dist/`, so the same build works at a domain root or a repository subpath.

## Limits

WebGL 2 is required. WebGPU availability, device memory, and browser image decoding determine the usable inputs and inference path. The first AI run needs network access. Larger PNGs can exceed device limits. Depth-derived gaps are artistic estimates. The compact grid can close narrow openings. Formation uses 24 discrete iterations and keeps one checkpoint history per worker. It exports still states. Translucent Matter uses alpha compositing, front-face shells, and attenuation estimated from interpolated mesh thickness. Intersections can still show sort artifacts. Strip uses Three.js rectangular area lighting without area-light shadows. Camera capture requires HTTPS or localhost and browser permission.

## Credits

The bundled landscape was generated for this project. The review also uses the NASA Eileen Collins portrait, the SpaceX Falcon 9 launch, Rachel Michetti’s CC0 coffee photo, ambientCG’s CC0 brick wall, and linolafett’s CC0 grass photo, distributed in [scikit-image’s sample data](https://github.com/scikit-image/scikit-image/blob/v0.25.2/skimage/data/_fetchers.py). Inter and IBM Plex Mono are distributed under the SIL Open Font License. Bootstrap Icons is distributed under the MIT License. License texts are in `public/fonts/`.
