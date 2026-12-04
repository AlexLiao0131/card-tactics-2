# Livia V14 | reference animation retarget (isolated test only)

## Upload
Merge these files into `livia-babylon-2d-lab-20261116/` in card-tactics-2 main. Do not replace other files. Existing V12 model/texture assets and V13 behavior are retained. No production JS, PVP, Worker, gameplay data changes.

- Default index: V14 (Quaternius). MAP -> 切回 V13 骨架 for previous motion.
- `index.html?motion=v13`: V13 exact original clips and original timing. `?legacy=1`: original sprite lab.
- New animation-only asset `native-assets/retarget-v14.json`. Does not change `model.json` or `model.bin`.

## Motion provenance
- Quaternius Universal Animation Library Standard, CC0 1.0. https://quaternius.com/packs/universalanimationlibrary.html
- Retargeted mirror of asset `public/models/animations/humanoid.glb`, GitHub `marginsystems/the-lost-storm`, blob SHA `df5899e6b28f427b3f08968ba33e68ef7a568f62`. Source project credits: https://github.com/marginsystems/the-lost-storm/blob/main/ASSETS.md
- `Jog_Fwd_Loop` (23 samples / 0.9166667 s) -> Walk; `Sword_Attack` (37 samples / 1.5 s) -> Slash. Extracted actual GLB channels and composed source world transforms. Rest bone directions calibrated to existing target segment axes, converted to target local rotation, int8 quaternion transport then normalized and saved as floats. No hand-authored limb movement. This is animation retargeting, not video mocap.
- Left-right reflection applied to attack once to match V13 bow/sword swap. Equipment geometry remains unchanged. Cape bones retain existing idle local pose; bow grip maintains existing relative wrist pose. Source has no matching cape/weapon tracks. Target boot sole geometry used to correct vertical offset while retaining original jog airborne phases. The jog is intentionally a run, not a slow walk. Non-root local joint offsets fixed to existing 19-joint rest lengths.
- Ground support median measured from six consecutive planted-foot ankle travel intervals: 4.97421053 model units/s. Movement playback rate .9; tile duration derived from grid size and model scale (~0.503 s). Attack rate 1.6, ~0.938 s. MAP speed setting multiplies both world travel and animation clock. Timing may need refinement in actual Safari play.

## Validation / limits
- Latest main V13 file SHA verified against original local ZIP before change (index a9546e6c..., native-demo c619d35f..., native-rig 1d86d9b1..., model.json 06d08668..., model.bin 5de3aed8...).
- 60 key samples checked for finite normalized quaternions, fixed bone lengths and boot clearance. Offline actual mesh skinned and rendered for V13/V14 comparison; this is not Babylon browser output. Node syntax and simulated Babylon API loader/sample/weapon visibility verified for both variants; no live Safari/Babylon test or full collision sweep was possible in this environment. Jog can look more airborne than ordinary walking because it uses the original jog clip. Bow carry and wrist calibration may still require visual tuning.
- Rollback: MAP toggle or `?motion=v13`; full rollback restore three original V13 JS/HTML files from previous ZIP. New JSON is unused by V13 and may be left in place.
