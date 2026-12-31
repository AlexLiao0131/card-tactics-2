# Terrain art V3 — 2026-12-31 | approved visual direction, integration candidate
Base: d6932a0f498ab4cc5ee82e18653e117705708d39. Four existing renderer modules only; no independent runtime scripts or extra asset requests. No game rules, hydrology mass/transport or PVP state schema changes. Keep newer water synchronization optimizations out of this commit. Future rebases must apply the three alpha changes to the newer water renderer, not overwrite it.

## Provenance and licensing
All used external art: **Poly Haven CC0-1.0**, commercial adaptation permitted. Official license: https://polyhaven.com/license and https://creativecommons.org/publicdomain/zero/1.0/. Original material files obtained directly from Poly Haven APIs; provider MD5 verified before processing. Offline Blender 5.2.2 normalized the original 1K diffuse plates to the existing five neutral 128×128 RGBA mipmapped textures and two 16×16 CPU-only color LUTs, no texture/material slots added. Authored runtime gray samples use 4-bit quantization. Source records below preserve exact asset and checksum.

|Runtime use|Author source|Original MD5|Original SHA-256|
|---|---|---|---|
|grass|[leafy_grass](https://polyhaven.com/a/leafy_grass)|0dbc071e91d6905edfcfbe8eb785a1ab|cfa40bc9d9417d1852db8753a8d5917f110c40101179f63543c382e39bc05e4a|
|soil|[forrest_ground_01](https://polyhaven.com/a/forrest_ground_01)|236e7d928f5e357a194fd92de189cbe4|3dd6875cb3908e022a3c45ebbffa5e84c670ff2691fbbb6dc9ea4bff88523800|
|rock|[rock_ground_02](https://polyhaven.com/a/rock_ground_02)|3820a229d3cb7a625f8e31a5b41c26df|b3ea55a57b73f89de3ee43cc37f074b3a9fb8bca7301776139be0c5469564a11|
|sand|[sand_03](https://polyhaven.com/a/sand_03)|84bde2b8bea6351805f67a15682b36b2|e72144f9d7b81bdb7bbdb34222b53431738dcef79346dd89412d2abd541e4d30|
|cliff|[aerial_grass_rock](https://polyhaven.com/a/aerial_grass_rock)|e920ce36afd0abff000b8366d3d768d3|57b8041bfe0d0f01430e4dbaad45e7ddddf0a9fc97317f90dbc51f7b0d9e1b5d|
|bark|[tree_bark_03](https://polyhaven.com/a/tree_bark_03)|7f09750a7529c52977f79dae90f1d713|2b48c669a1787d708b1c10b3c726fddf9007099d5eb8873e316d388a8079a12b|


Rock scan: [rock_09](https://polyhaven.com/a/rock_09), Jenelle van Heerden. CC0. Blender import actual mesh 12,416 triangles; decimated and centered normalized bounding envelope to 20 flat triangles/60 vertices vs original CT2 36/60. Original PBR texture maps do not enter runtime. API https://api.polyhaven.com/files/rock_09; exact downloaded source:
- [rock_09_1k.gltf](https://dl.polyhaven.org/file/ph-assets/Models/gltf/1k/rock_09/rock_09_1k.gltf), MD5 d12ac6e8433fe1346fe6945154269f66, SHA-256 636e57eb0090889627da18edaec202ff9f65f83101b94f91b7da4d21dc080ab9
- [textures/rock_09_arm_1k.jpg](https://dl.polyhaven.org/file/ph-assets/Models/jpg/1k/rock_09/rock_09_arm_1k.jpg), MD5 323d7cca17cd87656e7f80230a372368, SHA-256 594e2cec49e6bb40bd9bab2649e37dcc261079456cf4d6f680f56770c19db5ea
- [textures/rock_09_nor_gl_1k.jpg](https://dl.polyhaven.org/file/ph-assets/Models/jpg/1k/rock_09/rock_09_nor_gl_1k.jpg), MD5 dc1a208133a23006582f792a309c2dcc, SHA-256 2195b5c7da3a23af2a5f93dbb20f38bc069028509b106397bc8d2aee0bc55729
- [textures/rock_09_diff_1k.jpg](https://dl.polyhaven.org/file/ph-assets/Models/jpg/1k/rock_09/rock_09_diff_1k.jpg), MD5 07f92b23d6e05fbd28cbabecdd98b321, SHA-256 afb7ae5ae82238d304aba589391ac6bc87f7cf1dbfe50980c21f762cfdd87efd
- [rock_09.bin](https://dl.polyhaven.org/file/ph-assets/Models/gltf/8k/rock_09/rock_09.bin), MD5 6f2f71c9ca594566c1a3b29da27293a1, SHA-256 780c37d6fc11ca3a01c3763535ef883908b6007271a46bd446d2289ded820751


Broadleaf tree: custom Blender geometry made by reference to [Quaternius Simple Nature Pack](https://quaternius.com/packs/simplenature.html), author's CC0 pack. Only the author's preview was consulted; downloadable meshes were unavailable because the provider's Google Drive quota was exhausted. No downloaded tree mesh is claimed or shipped. Original CT2 pine geometry is retained. Each tree chooses its species stably by object identity hash; no added object, material, draw slot or tile rule. Broadleaf canopy 60 triangles and trunk 28 vs pine 84 and 28. Old debris/dead-tree mechanism retained.
Offline source, editable Blender files, receipts and screenshots remain in private delivery archive, not deployed assets. No extra art binary is required at runtime because existing renderer consumes embedded normalized geometry/texture arrays.

## Invariants and acceptance scope
V3 alpha: clear .30–.74 based on existing water depth, murky +.06 capped at .80; unchanged shader, alpha blend, mesh ownership, flow and D/Q geometry. V2 original water was untouched. Existing shore/bed material color classification remains authoritative; dry bank and submerged silt use different visual palette values. No gameplay geometry changes.
- V3 true GPU A/B: GTX1070Ti ANGLE D3D11, Babylon 9.40, canonical BattleCamera, XL seed 20261221, 844×390 DPR1 performance profile. A/B, B/A, A/B: 12 warmup + 36 measured × four conditions × 2 arms ×3 pairs = 864 frame samples. Draws 155/89/155/182 unchanged, submitted indices 404313→399105 / 276795→271875 / 404313→399105 / 433629→428421. 8 textures/20 materials unchanged. Existing geometry attribute/index byte estimate initial 12,742,988→12,016,284 (−5.70%); not VRAM telemetry. Per-arm wall frame times had mixed fluctuations; no proven speedup.
- Rain dynamic GPU evidence: 30 water mesh owners, 3963 positive-flow and 346 zero-flow vertices, alpha .30~.74, three differing wave-time raster hashes with same vertex positions/index geometry. 0 GL/JS/context error.
- Isolation caveat: no full battle-entry/physical iPhone test; no mobile FPS guarantee. Current integration gate: existing 13 targeted test files, 86 pass, 0 fail; one existing optional CT2_BASE_JS comparison not configured (skip as normal). First integration run revealed VM context lacks browser atob in module initialization; replaced two base64 char lookup strings with exactly equivalent immutable numeric tables. Both 256-byte tables match original decoded SHA-256; no test code changed.
- User approval of art direction does not itself mean release executed. Final complete regression and production Pages/Worker checks belong to release owner.

## Runtime file receipts (checkout byte hashes)
Git retains original per-file end-of-line normalization policy; map-object-renderer and water-renderer repository blobs use LF while the Windows checkout uses CRLF. Normalized source content is exactly equal. Repository blob byte hashes follow:
- js/terrain-renderer.js: base SHA-256 5b28ec35574e0a51d3dc6940ba02c5272b4e9097e190e8ded288360822c63ca9; candidate SHA-256 25ee0ede79a9ca21eb4ffadbec29dd0f3f643f9091476309b28734410f2cc89e; gzip transfer delta +39,851 bytes.
- js/map-object-renderer.js: base SHA-256 1533559afdd827cc0a1ed02f3885c6c01b7f5dba3abd2c1cd28448c661ccb871; candidate SHA-256 7c3206278db56686ca09b93a9fb79250393168b30e8e47745b97edccade986f2; gzip transfer delta +2,909 bytes.
- js/visual-surface-resolver.js: base SHA-256 ce1ed7c4c7ffd364022d13a22c0d6abc55246857f72fd3908e4c577ce1d38986; candidate SHA-256 0b64f3626adb11af7f936f6329b5a616d332066991ab8106599eb6b2ebbea064; gzip transfer delta +235 bytes.
- js/water-renderer.js: base SHA-256 98a410635cd5177ee61facf5380de715aca92ed8a59de6303ae6e0d532310c9b; candidate SHA-256 1f52652c8dabc712e29ebe422ce745351041a99260f981237dfc5ca47e45c8b0; gzip transfer delta +0 bytes.

Integrated LUT byte digest (equivalence to measured V3): bark 457c944b70548e3c54d90a7e23290fa59fa753a6a170407b25d3b98d867e68d6, rock a937ad329d0a38f1c571e92c3d9a030d0aad0180253a351e7f3f39fb06d03065.

- js/terrain-renderer.js: Git base SHA-256 5b28ec35574e0a51d3dc6940ba02c5272b4e9097e190e8ded288360822c63ca9; Git candidate SHA-256 25ee0ede79a9ca21eb4ffadbec29dd0f3f643f9091476309b28734410f2cc89e.
- js/map-object-renderer.js: Git base SHA-256 906ba19191d65f3bcafccd1bcf9d554630e41802a603c1193184db12fa12856d; Git candidate SHA-256 60506b2ab29ed9a9de03cee75731a6a066633069c037755e571bf74950157386.
- js/visual-surface-resolver.js: Git base SHA-256 ce1ed7c4c7ffd364022d13a22c0d6abc55246857f72fd3908e4c577ce1d38986; Git candidate SHA-256 0b64f3626adb11af7f936f6329b5a616d332066991ab8106599eb6b2ebbea064.
- js/water-renderer.js: Git base SHA-256 31d561775be0bc0ab1795a2be2c50c9d36d7a0518b6556735c86e3cdfd908450; Git candidate SHA-256 e3ce9d281e286059bfd50ea4a8c7888aac1c85ebc37cb1e720309ad69ef7bea3.
