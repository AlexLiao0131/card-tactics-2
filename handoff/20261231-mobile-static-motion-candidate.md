# Mobile bind-track-only candidate, formal 46d648c

Exact source 46d648c7f995625086396268e1499ba0b2b1cff5; isolated D: worktree. Assets regenerated from `git show` of this exact revision, not copied from the previous candidate. No runtime JS, gameplay, rendering quality, desktop GLB changes. 12 variants checked / 10 changed; Colin unchanged. Removed only all-clip exact local bind TRS tracks with protective node filters, joint-rotation exclusion and timing-boundary preservation; 87,716 to 53,680 (34,036 removed), 2,080,428 bytes saved in both paths combined. Binary bytes and non-animation JSON identical for every asset. Explicit external weapon/hand, cape/hair/cloth, water/upperarm/thigh/head, skin joint rotations and implicit quaternion safeguards remain. Every clip duration and name unchanged. Receipt gives exact source/candidate hash, accessor and per-clip counts.

Babylon NullEngine clone parity over all named clips and ordered transitions: 1,921 sampled poses, 656,805 local and world node pairs, zero local TRS/world matrix/morph difference. Includes weapon/socket nodes and all actual clips, not a direct active gameplay water/weapon-attachment test; no separate bone matrices sampled. Existing historical asset hash/geometry/animation attachment tests extended by mathematically verified receipt: 44 passed, 0 failed. Full suite pending root acceptance.

## Reverse order B then A, newest official runtime

Same deterministic XL seed, same loaded 12 heroes + neutral treant, exact same seven mobile RGBA paths, 390x844 CSS DPR3 at .75 (292x633) throughout both arms. Same ISO2 zoom1, 1933 geometries, 663 visible potential primitives, 17 skeletons/882 bones, 204 textures/64,895,772 estimated RGBA8 bytes, 118 groups. 90,028 -> 55,992 actual targeted animation objects (-37.8%). Same GTX1070Ti ANGLE D3D11 WebGL2. Two 30s phases (6 observations per arm); root noted lightweight network SHA retrieval concurrent, no other heavy CPU/GPU; no failed requests, renderer errors or context loss, one generic localhost 404 console each. Both loaded same actual GLB paths with HTTP200. No visual-quality downshift; equal geometry, material, animated pose and frame resolution.

| Metric | CLEAR A | CLEAR B | HEAVY_RAIN A | HEAVY_RAIN B |
|---|---:|---:|---:|---:|
| Median window FPS |30.14|38.62|30.94|34.14|
| Median window p95 draw gap ms |55.20|45.40|53.40|51.40|
| Mean per-frame CPU delta ms |35.85|27.95|32.46|29.32|
| Mean scene CPU delta ms |32.67|25.93|28.31|26.27|
| Draw calls/frame median |236.795|236.8|263.685|263.83|
| CDP heap end MB (no forced GC) |302.79|286.48|372.88|343.36|

Candidate settles 7.04s vs 8.05s. CLEAR FPS +28.1% / frame CPU -22.0%, rain FPS +10.3% / frame CPU -9.7%. Prior A then B on 60b0e80 same asset policy at .65 also showed directionally favorable FPS and CPU, but different runtime and resolution: do not combine as same-revision ABBA. GPU timer includes startup outliers, does not demonstrate consistent GPU gain; improvement is measured CPU-side. Heap promising but not controlled GC. No physical iPhone, no proof 30-round stability, no complete active rendered skill/water acceptance on candidate. Recommend full regression and separate active fixture or retained acceptance if root elects to proceed, do not claim universal FPS guarantee.
