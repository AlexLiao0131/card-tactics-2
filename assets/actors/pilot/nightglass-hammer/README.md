# Imperial hammer horizontal smash

Grip spacing adapted from Anvil Break, Copyright (c) 2026 Kevin Ngo, MIT.
https://github.com/kevintngo/nightglass-kestrel at ef3206a4ddedcd1707c52556d246a53dffc05e6f
Keep LICENSE with distributed variants. See also Three-LICENSE.txt and UPSTREAM_ASSETS.md.

## Offline reproduction from repository root
    python scripts/retarget_hammer.py <upstream>/dist/glb/dummy/hammer.glb
    node scripts/hammer-fixture.mjs <output.json>
    node --test --test-concurrency=1 cloudflare-pvp/tests/shared-combat-motion.test.mjs cloudflare-pvp/tests/roster-mobile-rgba-fallback.test.mjs

Python with NumPy 2.5.2 reads base 8af39d0. Add --write to rebuild all four variants.
The source slam at frame 138 has a 217 mm hand span on a 318 mm upper arm.
Only its grip ratio is transferred (171.4 mm). Retain CT2 swing, contact hand
orientation and right wrist direction. Solve both arms with a shared reach
correction and animate the socket translation only on this clip. No bind pose,
skin, geometry, texture, compression, unrelated clip or gameplay edits.
The shaft runs along local Y from -625 to +625 mm with radius 24 mm.
Mirrored palm proxies are at (+/-30,90,0) mm in each hand. Source meshes
and all original buffer data remain in place. Added 17,468 to 17,560 bytes.

## CPU evidence
301 samples per GLB. Maximum L/R palm-axis distances fell from 36.421/44.524
to 0.503/0 mm. Minimum left pinky base Y changed from -718.8 to -593.4 mm.
Peak forward reach remains at phase .57 with a single outward crossing of 1.25 m.
All six arm quaternion tracks match their respective endpoints cyclically.

| Clip phase | Left error mm | Pinky Y mm | Head center XYZ m |
|---|---:|---:|---|
| 0 | 0 | -593.3 | -.800 1.544 .929 |
| .30 | .005 | -593.3 | -1.101 1.367 -.393 |
| .57 | .054 | -593.3 | -.006 1.334 1.408 |
| .80 | .015 | -593.3 | 1.187 1.403 .046 |
| 1 | 0 | -593.3 | -.800 1.544 .929 |

## Render QA pending
Use the same generated snapshot pair on base and candidate. Seed 1234,
flat map, imperial_hammer at (5,5) facing E against imperial_swordsman at
(6,5), DECLARE_ATTACK smash, accept reaction. Receipt 1, HP 240 to 183,
mana 68 unchanged. ATTACK progress .5 maps to Imperial_Hammer_TwoHandHorizontal
phase .57. Shared motion and mobile fallback tests passed 19/19.

Check high and mobile from both sides at windup, contact, follow-through
and the transitions into and out of idle. Inspect glove penetration, lower
hand above pommel, elbow twist, shoulder armor, and recovery socket reset.
At contact the head moved from (-.033,1.331,1.517) to (-.006,1.334,1.408) m.
Confirm visible target overlap. CPU proxies cannot establish mesh contact.
