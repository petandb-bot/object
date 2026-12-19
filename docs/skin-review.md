# Phase 7 · Photographic Skin

The baseline is [the reviewed Phase 6 tree](https://github.com/petandb-bot/object/tree/stable-before-photographic-skin) at `c946b30136c4ef47181c899d4e418d177528a6f7`. It includes the previous cleanup on top of main at `4b5c83cf017c8836e863f63488ede15430e72310`.

## Four expressions

Each row uses one live sculpture, seed 639202, default form parameters, Original, Auto light, Photo, Presence 100%, Transfer Coverage 50% and Reset View. Only the expression changes. Canvas captures are scaled equally within a row.

![Source and matched views of Material, Projection, Transfer and Skin](skin-expressions.webp)

The astronaut's collar curves up the neck and the badge widens across a ridge. The cat's eye moves onto the upper lobe and its whiskers run down the stem. The cup rim bends around an opening. On the mesa, rock strata extend across the lower mass while the sky occupies a separate cap.

## Turning the sculpture

![Skin at front, 32, 60, 92, 133 and 179 degrees, then Reset View](skin-orbit.webp)

Each right arrow step rotates by 0.08 radians. The suit gives way to equipment and a strip of flag on the back. A second eye emerges in profile on the cat. The mesa shows the main compromise of a single wrap. The two edges of the photograph can meet visibly on the rear, particularly where a cavity exposes the axis. Reset View restored identical front pixels on all five orbit runs, including the page and bus below.

## Deformation

![Face, printed page and bus at front, six zoom steps and in profile](skin-detail.webp)

The page follows the ridge and breaks at the hole. Letters compress into the deep side fold. The bus logo bends over the front and different lettering comes into view on the side. The material stays visible at the narrow join. A thin surface seen from both sides can show the same detail from opposite directions. Deep folds can revisit a small patch or stretch it strongly. Very wide and tall photographs change proportions as they fit the sculpture.

Sources shown are the bundled mesa, [scikit-image astronaut, Chelsea, coffee and page](https://github.com/scikit-image/scikit-image/tree/v0.25.2/skimage/data) and [the Ultralytics street scene](https://github.com/ultralytics/ultralytics/blob/main/ultralytics/assets/bus.jpg) with iPhone XS metadata. Imported images used the pinned depth model through WASM.

## Mapping and cost

A uniform cylindrical trial stretched the suit horizontally and cut down the middle of the back. The final wrap uses a single elliptical frame for every mesh and particle in the assembly. A smooth angular correction gives the front more image width. Depth and distance to the axis bend the vertical coordinate. The axis sits behind the center and the join curves toward one side of the back. A minimum dimension limits amplification on thin forms. Pigment shows through locally at the axis and at the two photo edges.

Sampling the existing high-resolution map once in object space keeps the image attached through orbit, zoom and export. This avoids separate charts for disconnected parts and blending several copies of a face. Skin shares the lit mesh color response with Projection and Transfer. It skips their depth pass and masks. Presence at zero removes the photographic layer.

The frame adds two shared vector uniforms per sculpture. There is no extra UV buffer, image decode or CPU unwrap. In Chromium with software WebGL, switching from Material to Skin left worker message, buffer upload, program, texture and framebuffer counts unchanged. Projection and Transfer still share their own depth target.

## Regression checks
- Switched repeatedly through all four expressions on each of the 16 engines. Checked ten sources, including architecture, a room, a low-contrast grass image and a plant. The building grid bends over the mass. On sparse forms, parts of a small subject can fall entirely between components, leaving mostly background.

- Compared Material, Projection, Transfer and Grain on the four subjects in the first sheet against the baseline. Thirteen of sixteen captures matched exactly. The three mesa differences were at most two levels per 8-bit channel.
- Aggregate, mesa, 9 orbit steps and Presence 80%. Undo after Mutate and a round trip through a different viewport restored identical preview pixels.
- Chromium PNGs measured 2048 × 1774 and 4096 × 3549. Mean absolute RGB differences from the preview after resizing were 0.70 and 0.73 levels out of 255. Scene alpha was 255 throughout. Transparent files spanned 0–255 and matched the scene exactly at fully opaque pixels.
- WebKit touch emulation covered widths 320, 360, 375, 390, 393, 414, 430 and landscape 844. Buttons measured at least 44 CSS pixels high. Skin hid Coverage and retained Presence. Transparent exports measured 2015 × 2048 and 4030 × 4096. Physical iPhone GPU, memory pressure and Safari performance remain unverified.
