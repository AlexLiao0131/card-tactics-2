# CT2 — Mobile preview / DOT presentation lifecycle
Base: b3e87e70cd65a244b8b85600aad949af0b302806 (originally audited b49667384ca74633322d33db9e52160f04a42e37; all 3 source blobs matched again at final HEAD).
## Confirmed code findings
- Card preview used the full hand render path for local UI-only open/close/info actions, even though independent DOM regions existed. Portrait and frame each used two drop-shadow filters; the battle detail overlay used backdrop blur.
- Every snapshot created detailed HUD DOM for every visible unit; HP/status ticks rebuilt equipment, resource and status children even if the detail inspector was not open. DOT damage math itself is not changed; reviewed canonical tick/death route and blood aura prune path, no duplicate damage or persistent bleed aura leak established.
- Float cap 40 was applied only after attaching every new span. DOM was positioned using translate3d and CSS will-change. This can contribute to mobile compositing pressure; it is not proof of the OS crash root cause.
## Changes
1. Existing CardHandUI owns one shared preview renderer. On mobile, UI-only preview actions update only preview and details; state publications, invalid/stale state, mulligan, deployment and desktop preserve full canonical render. Existing recovery checks and card confirmation remain.
2. Existing hero-card CSS uses the existing mobile device policy class only on the live battle hand: disable decorative per-image drop shadows, redundant frame clip, sheen, detail backdrop blur. Artwork, card geometry, labels, desktop/collection/shop styling unchanged.
3. Existing UnitHudOverlay: create actual inspector HUD only on open; release DOM and image sources on close/switch/death/map change; update resource/equipment/status regions independently; keep all existing official float outcomes, timing, contact and visibility semantics. Stage up to existing limit of 40 descriptors before DOM attachment; mobile uses 2D translation and no forced will-change. No skill rules, meshes, damage, effects, 3D rendering or model assets edited.
4. Diagnostics: cardPreview.uiSync / CARD_PREVIEW_UI_SYNC; hud.floatBatch / HUD_DOT_FLOAT_BATCH and lastFloatBatch in HUD diagnostics.
## Deployment
Check manifest beforeBlob SHA against current main. Copy 3 complete replacement files and new test at their relative repository paths. Commit as one change. The handoff metadata is optional; it is not runtime code. No dependency install, no generator, no binary asset conversion. Keep all previous recovery and GLB changes.
## Validation
Node 22 syntax check both JS files; 22 isolated tests executed on the actual source with DOM/Babylon mocks: 20 uninspected units, status-only update, switching/release/death, map reset, 100 DOT -> exactly 40 attached, mobile vs desktop float, after-death, contact timing, preview-only render, canonical fallback, CSS scope. Full browser/Worker suite and iPhone GPU tests not executed.
## Acceptance on iPhone
Repeat XL map on same device through at least round 20, ordinary/hero/spell preview + cancel/confirm, repeated bleed including lethal DOT, multi-hit and PVP. Collect diagnostics immediately if context loss; compare first loss before recovery, HUD_DOT_FLOAT_BATCH, CARD_PREVIEW_UI_SYNC, scene sync, time. New CSS changes card shadows in mobile battles only. Cannot certify Safari GPU memory or OS termination cause from counters.
## Rollback
Use exact rollback ZIP for 3 source files only and delete cloudflare-pvp/tests/mobile-preview-dot-lifecycle.test.mjs. Do not revert prior GLB/recovery updates.
