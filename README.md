# object

object is a browser studio that uses photographs as raw material for sculpture. A bundled sandstone scene opens with precomputed depth. Open or drop a photo, or use the camera on a secure origin. Pick an engine and a material, and use the Texture control to switch between the fine photograph and the sampled Grain finish. Shape the result with Depth, Integrity, Density, and Structure. Mutate makes a new seeded variation and Undo restores the previous design. Drag to orbit, scroll or pinch to zoom, and use Reset View to return to the front. Photo saves the current view as a PNG with a 2048 or 4096 px long edge. Set PNG background to Transparent in Studio settings for an alpha-channel export.

## Run

Requires Node.js 20.19+ or 22.12+.

```sh
npm install
npm run dev
npm test
npm run build
npm run preview
```

## Morphology review

Select **Aggregate**, **Negative**, **Remains**, or **Reverse** under **Morphology**. Adjust **Mass**, **Memory**, **Cohesion**, and **Complexity**. Mutate changes the seeded composition, including the selection of masses, joins and openings. Cast and Effigy offer Regional and Classic forms in Studio settings. The same menu provides lighting presets and a **Region analysis** overlay with adjacency, timing and field resolution.

A review build is available as the **object-morphology-preview** artifact from the **Morphology review** workflow. Extract it and serve the directory over HTTP, for example with `python3 -m http.server`. The [review grid](docs/morphology-review.webp) shows the same sample from two views and after a seeded mutation. The production Pages workflow runs on `main`. The pre-development baseline is tagged `stable-before-morphology`.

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
- `src/morphology/` builds seeded compositions from the graph, combines implicit solids and explicit membranes and fibers, and assembles their surfaces and particles.
- `src/workers/morphology.ts` caches the decomposition per depth revision and transfers typed mesh buffers. The main thread coalesces rapid edits and caches the most recent form for appearance changes.
- `src/engines/` contains the classic generators. Identical analysis, device budget, settings and seed produce the same geometry.
- `src/rendering/` handles Three.js/WebGL 2, material properties, camera controls, replacement and disposal of geometry, and PNG capture.
- `public/samples/` contains an original generated photograph and its precomputed AI depth.

Photo textures are sampled separately from the geometry grid, up to 3072 px on desktop and 2048 px on compact devices. The Original material preserves more of the source color and contrast on front-facing photo textures. Point-cloud engines use sampled color. Depth is relative, with nearer values larger. Approximate luminance-based depth is labeled while inference runs or after a failure. Studio settings accepts an aligned grayscale depth map (white is near) and offers an AI retry after failure.

## GitHub Pages

Push the source to the `main` branch of your GitHub repository. In **Settings → Pages → Build and deployment**, set **Source** to **GitHub Actions**. Run **Deploy object to GitHub Pages** in the Actions tab or push a new commit. Vite generates relative asset paths in `dist/`, so the same build works at a domain root or a repository subpath.

## Limits

WebGL 2 is required. WebGPU availability, device memory, and browser image decoding determine the usable inputs and inference path. The first AI run needs network access. Larger PNGs can exceed device limits. Depth-derived gaps are artistic estimates. Small openings can close at low grid resolutions. Translucent surfaces and splats use approximate compositing. Camera capture requires HTTPS or localhost and browser permission. Video and 3D export are future work.

## Credits

The bundled landscape was generated for this project. Inter and IBM Plex Mono are distributed under the SIL Open Font License. Bootstrap Icons is distributed under the MIT License. License texts are in `public/fonts/`.
