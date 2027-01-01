# Palace stone trial

Base 472b18f0c916d283b19dbd61e50d1690bd4cb437. Only PalaceScenery changes.
BabylonRenderer.sync owns the static architecture. Floors are raised paving
boxes above TerrainRenderer.syncPalaceFinish. Keep its stone underlay and
procedural ashlar, map objects, gold, iron, jade, red carpet, banners,
lights, shadows and gameplay unchanged. Marble, cream and dark batches
share one neutral stone diffuse sampler. No additional material, draw
batch or geometry. Horizontal and axis-aligned box faces use world scale.
The original tapered shafts retain wrapped UVs. Check wall seams, small
inlays, floor shimmer and dark paving contrast in the night encounter.

Poly Haven Marble 01 https://polyhaven.com/a/marble_01
CC0 https://polyhaven.com/license
https://api.polyhaven.com/files/marble_01 Diffuse/1k/jpg
https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/marble_01/marble_01_diff_1k.jpg
305029 bytes, official MD5 04325ced5018eb8a2e598a4ef69cb176
SHA256 b10dabea976d68baa976a0d4e8dac58789df8d26a1b50697f320106f1b00a229
Save as source.jpg in checkout root and run qa-palace/pack.ps1 in Windows
PowerShell. Bicubic resize, neutral luminance contrast, JPEG.
High 512, 32363 bytes, RGBA8 mip estimate 1.33 MiB.
Performance 128, 2468 bytes, RGBA8 mip estimate 85.33 KiB.
Only one tier requested per palace. No normal/roughness/other downloads.

node --test qa-palace/check.mjs cloudflare-pvp/tests/campaign-original-contract.test.mjs
CPU mocks exercise actual map and batching. Primitive triangle counts are
estimates. The iPhone UA case only tests profile selection.
GPU follow-up only, not run. Use a complete checkout including assets.
From root run python -m http.server 8766 --bind 127.0.0.1 and separately
python qa-palace/compare.py with Playwright Chromium. Baseline routes only
the changed module to the original git blob. The campaign starts at night.
Compare four PNGs at native scale and actual triangle counts. Check daylight
separately in a lab snapshot before release. No iPhone validation.
