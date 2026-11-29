# object

object is a browser studio that uses photographs as raw material for sculpture. A bundled sandstone scene opens with precomputed depth. Open or drop a photo, or use the camera on a secure origin. Pick an engine and a material, and use the Texture control to switch between the fine photograph and the sampled Grain finish. Shape the result with Depth, Integrity, Density, and Structure. Mutate makes a new seeded variation and Undo restores the previous design. Drag to orbit, scroll or pinch to zoom, and use Reset View to return to the front. Photo saves the current view as a PNG with a 2048 or 4096 px long edge. Set PNG background to Transparent in Studio settings for an alpha-channel export.

## Run

Requires Node.js 20.19+ or 22.12+.

```sh
npm install
npm run dev
npm run build
npm run preview
```

## Engines

| Engine | Geometry |
| --- | --- |
| Residue | Variable grains follow depth, edges, textures, and areas of local loss. |
| Sediment | Uneven depth intervals form contoured, extruded strata with varying widths, seams, and offsets. |
| Fracture | Feature-guided cells split into beveled-looking shards across strong depth gradients. |
| Anatomy | Tapered fibers trace local luminance and depth tangents and separate across discontinuities. |
| Apparition | Layered translucent splats cluster by luminance, depth, and local contrast, leaving voids. |
| Displacement | A connected surface folds and partially inverts according to depth and seeded regional fields. |
| Cast | Rounded, closed relief with a photo-driven contour, thick sides, and a sculpted back. |
| Effigy | A continuous asymmetric form folds around an off-axis aperture, with the photo projected across the front. |

## Implementation

- `src/analysis/` decodes oriented images, aligns model depth with the source grid, clips depth percentiles, and caches shared image features.
- `src/workers/depth.ts` runs Transformers.js with ONNX Runtime Web and [Depth Anything V2 Small](https://huggingface.co/onnx-community/depth-anything-v2-small) at a pinned revision. It tries WebGPU, then single-threaded WASM. The initial model download uses Hugging Face. Photo pixels stay in browser memory.
- `src/engines/` builds engine-specific geometry from the features and explicit seed. Identical features, settings, and seeds generate identical geometry.
- `src/rendering/` handles Three.js/WebGL 2, material properties, camera controls, replacement and disposal of geometry, and PNG capture.
- `public/samples/` contains an original generated photograph and its precomputed AI depth.

Photo textures are sampled separately from the geometry grid, up to 3072 px on desktop and 2048 px on compact devices. The Original material preserves more of the source color and contrast on front-facing photo textures. Point-cloud engines use sampled color. Depth is relative, with nearer values larger. Approximate luminance-based depth is labeled while inference runs or after a failure. Studio settings accepts an aligned grayscale depth map (white is near) and offers an AI retry after failure.

## GitHub Pages

Push the source to the `main` branch of your GitHub repository. In **Settings → Pages → Build and deployment**, set **Source** to **GitHub Actions**. Run **Deploy object to GitHub Pages** in the Actions tab or push a new commit. Vite generates relative asset paths in `dist/`, so the same build works at a domain root or a repository subpath.

## Limits

WebGL 2 is required. WebGPU availability, device memory, and browser image decoding determine the usable inputs and inference path. The first AI run needs network access. Larger PNGs can exceed device limits. Translucent surfaces and splats use approximate compositing. Camera capture requires HTTPS or localhost and browser permission. Video and 3D export are future work.

## Credits

The bundled landscape was generated for this project. Inter and IBM Plex Mono are distributed under the SIL Open Font License. Bootstrap Icons is distributed under the MIT License. License texts are in `public/fonts/`.
