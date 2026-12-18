# Phase 6 · Photographic Presence

The reference is Phase 5 at `5094803`. At the time of this review main was still at Phase 4.1 (`99219cc`). All three columns in a row use one live sculpture. Seed 639202, default form parameters, Original, Auto light, Photo, Presence 100%, Coverage 50%. The camera stays fixed while the expression changes.

## Matched expressions

![Four sculptures in Material, Projection and Transfer](presence-expressions.webp)

The portrait holds together across the torso in Projection. In Transfer the patch on the suit remains distinct while the helmet loses part of the image. On the cat, the opening under the eyes removes a large part of the face. The two sides of the cup still line up across a void in Excavation. The mesa leaves separate streaks along the raised surfaces in Accretion.

The inputs are [astronaut.png, chelsea.png and coffee.png from scikit-image](https://github.com/scikit-image/scikit-image/tree/v0.25.2/skimage/data) and the bundled landscape. Imported photos used the pinned depth model through WASM. The layout uses unretouched canvas captures scaled equally across each row.

## Orbit

![Aggregate rotated from front to back and returned to the front](presence-rotation.webp)

Start at Reset View. Each right arrow step is 0.08 radians. The small amount of photo visible in profile stays on the forward ridges. The back shows the base pigment. All three front captures were pixel-identical after Reset View. Resizing the window and returning to its original size also restored the same Transfer image.

## Rendering

- **Material.** The existing pipeline stores source UVs, vertex color and photo weight on meshes. Regional and Formation parts also carry material data. Material keeps the original sample, tint, weight, light and tone response. Points retain their sampled color. Existing designs need no migration.
- **Projection.** A fixed perspective camera faces the sculpture from positive Z. Its distance uses the square Reset View fit. Its off-axis frustum keeps the origin and span of the source plane with the image aspect intact. Each part gets its transform relative to the root. There is one image across the composition, sampled from the existing sRGB texture. The new layer uses diffuse shading and a partial source-color contribution after tone mapping. Raw uses the diffuse color directly.
- **Visibility.** The first projected expression renders the sculpture to a shared depth texture. Four depth comparisons use a bounded slope bias. The facing term attenuates grazing surfaces and the reverse side of thin sheets. Points use depth-tested discs and fade when viewed from behind. The outer image edge fades into the base material. Transparent objects still occlude the projector at their first surface.
- **Transfer.** Depth variation across two distances estimates surface continuity. Front relief, orientation, photographic weight and available wear, grain and thickness or density guide adhesion. Formation already encodes exposure, contact and growth in these attributes. A small contrast term compares broad levels of the photo mip chain. There is no subject recognition. Coverage moves the threshold through the same field. Lower adhesion first loses detail, then pigment. Presence scales the surviving layer.
- **Lifetime.** The controls update shared uniforms outside design history. No generation, analysis or camera adjustment runs on expression changes. Geometry replacement releases the old depth target. Context restoration rebuilds it when needed. A framebuffer failure restores Material with a message. The extra R8 and depth attachments are at most about 5 MiB at 1024² or 2 MiB at 640² in Compact, assuming four bytes per depth sample, excluding driver overhead. The image keeps the existing 3072 or 2048 px limit.

## Checks

- Chromium with software WebGL, Linux. After region analysis settled, the default Sediment screenshot matched the Phase 5 build pixel for pixel. The bundled sample rendered in all 16 engines. After the first projection, toggling modes left the mesh or particle count and WebGL allocation counters unchanged for each engine. No shader errors were observed.
- On Aggregate, navigation, mode changes and resizing required no new GL textures, framebuffers, programs or buffers. Mutate changed the image and Undo restored it pixel for pixel. On Accretion, activating Projection before or after orbit gave identical images. A forced incomplete framebuffer selected Material. A simulated WebGL loss and restore recovered the same projection.
- The upload sweep included buildings, a portrait, an animal, a room, coffee, a plant, a dark launch scene, low-contrast grass and printed text. The settled counts stayed at nine live textures and five framebuffers during nine Sediment uploads. Process memory was not measured. The initial sweep informed the final edge fade and stronger separation between Transfer and Projection. Further comparisons included a vertical street scene with lettering, architecture and the examples above.
- Chromium exported Projection and Transfer at 2048 × 1774 and 4096 × 3549. Downsampling to preview size gave a mean absolute RGB difference below 1.6 levels out of 255 for each capture. WebKit exported transparent Transfer PNGs at 2015 × 2048 and 4030 × 4096 with alpha spanning 0–255.
- Linux WebKit with simulated touch at widths 320, 360, 375, 390, 393, 414, 430 and landscape 844. The three choices and conditional sliders were reachable without horizontal overflow. The added controls measured 44 CSS pixels high. Grain hid the controls and Photo restored them.
- The new tests cover non-square sources, off-center framing, nested transforms, cache reuse, failure cleanup and disposal. Run `npm test` and `npm run build` from the repository root.

## Limits

Missing surfaces can remove a whole subject. Point clouds can retain only the detail supported by their samples. Very thin gaps near the depth-map resolution may soften or leak at silhouettes. Reset View and the projector share their direction. Their distances can differ on narrow screens because the viewing camera fits the viewport while the projector stays fixed. Physical iPhone Safari, native GPU memory pressure, camera capture on a phone and sustained mobile frame rates were not tested.

## Files

The UI is in `index.html`, `src/main.ts` and `src/style.css`. Rendering changes are in `src/rendering/studio.ts`, `photograph.ts`, `projection.ts` and `projection-shader.ts`. Tests are in `tests/photographic-presence.test.mjs`. The README and this review with its two image sheets document the change. The analysis, formation, geometry, lighting and PNG encoders are unchanged.
