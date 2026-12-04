# V22 — stable attachments and quiver visibility (isolated lab)

## Baseline and scope
Latest main verified by GitHub fetch, then local V21 ZIP Git blob hashes matched: index.html `4dd8dc12581172ffa2f8948257dc4c84a47c8890`, native-demo.js `4a8206631d6e0b3a860ae32e45f0386ba5206f45`, reference-model.js `25090a95bb8274fbbc14a2f6e35eb1cbca59786f`.
Only the three existing lab files change. Copy the directory over `livia-babylon-2d-lab-20261116/`. No production/PVP, character topology, palette, original motion, remote asset version or textures changed. Rollback: restore those three files from V21.

## Causes and changes
- Sheath: V21 discrete per-frame collision candidate selection could jump rotation. Lock first solved pelvis-local quaternion; recompute exact belt contact each pose. Diagnostics still report shaft collision; no claim of collision-free movement. This intentionally prioritizes a stable hard attachment.
- Braid: V21 beam search switched candidate directions each frame. Preserve root and measured segment lengths; apply real-delta-time exponential directional interpolation and angular rate limit of 180 degrees/sec, response time 0.16 s (presentation tuning defaults, not fitted measurements). Recompute collision/occlusion on the actual filtered chain. Scan uses explicit 1/30 s step. Remaining collisions may persist while smoothing.
- Quiver: V21 only displaced intersecting cape vertices, so entirely separate rearward cloth could hide it. Use the whole transformed quiver mesh bounding projection in chest anatomical frame, tuck cape vertices in front of it with padding from actual maximum triangle edge. Taper outside projection; keep original quiver placement. This conservative tuck can intersect torso or compress cloth; diagnostic still reports overlaps. No render-depth override.

## Verification
Node syntax and previous fixture regression; new 180-frame sheath test with actual original sheath vertices plus synthetic poses/obstacles, 240-frame alternating braid direction test, cape triangle silhouette projection fixture. Synthetic sheath collision remains in 90 deliberately obstructed frames. Actual GLB/browser execution, Safari visual appearance and device performance not verified because this runtime cannot access external GLB/CDN or Safari. The validation log is not a render acceptance test. Use MAP scan and visually check stationary/walk/slash, especially back view. If cape or sheath clips, preserve the contact and report the relevant pose rather than teleporting the accessory.
