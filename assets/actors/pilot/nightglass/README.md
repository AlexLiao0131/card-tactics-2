# Imperial spearman thrust

Adapted from Needle Rain by Kevin Ngo, Copyright (c) 2026 Kevin Ngo.
https://github.com/kevintngo/nightglass-kestrel at ef3206a4ddedcd1707c52556d246a53dffc05e6f
See LICENSE (MIT), Three-LICENSE.txt and UPSTREAM_ASSETS.md. Keep the MIT notice with distributed variants.

From repository root with Python and NumPy 2.5.2 run
    python scripts/retarget_spear.py <upstream>/dist/glb/dummy/spear.glb
Add --write to regenerate from Git ecab166. The offline bake maps the first jab
(frames 0 through 48.5 at 60 fps) into shoulder space and eases back to start.
The shared two-arm solve uses the CT2 right-hand socket, 29 cm grip separation
and a fitted shaft axis. Recalibrate geometry before targeting other rigs.
Only six rotation channels in Melee_2H_Attack_Stab are redirected.

CPU receipt across all four variants, 201 phases each, normalized phase 0.50
for thrust. Forward peak changed from 0.47 to 0.50, one outward crossing at
1.25 m. Tip at contact changed from (-0.434,1.129,1.500) to (0.073,1.331,1.351) m.
Left middle proximal joint distance from axis at contact fell from 261.47 to
25.94 mm. Maximum mirrored grip center error fell from 425.31 to 2.03 mm.
These are skeleton proxies. Check finger mesh, shoulder twist, blending and
apparent range in rendered combat before release. No gameplay range edits.
Shared combat motion Node tests passed 12/12. No GPU or full regression run.
