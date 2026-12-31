# XL actor ownership and allocation audit

Base 260892533d7d3ed5ba452b91626e64c43097973b. Offline Node 24.22.3. No gameplay, model files, texture choices, quality, clip or cache policy changes.

## Evidence and scope

The earlier 1ea28fa XL receipt showed 11 templates / 21 skeletons / 168 groups at the R22 sampled heap peak, then 7 / 9 / 65 at MATCH_ENDED. The earlier R16 adjacent 717986824-byte heap drop had unchanged template, skeleton, group and texture counts. Those observations motivate independent lifetime accounting. They provide neither a leak diagnosis nor an A/B comparison to this build. See the prior 7f29221 report. The V8 handoff and existing tests cover marker references, mobile recovery, texture identity, and native resource release.

In js/unit-renderer.js, retireInvisibleEntries keeps pending deaths. disposeEntry removes animation tickets then calls RosterRenderPilot.drop. That path releases the import, slot and instance rig references and decrements a template lease. A settled unused performance template leaves on fog retirement. Desktop can keep the template for reveal. A committed final death requests immediate retirement. A remaining user or explicit warm owner protects the template. The tests invoke these methods using controlled instances. They simulate life events across 30 cycles without advancing actual game rounds.

## Demonstrated allocation

In js/roster-render-pilot.js drop, after import disposal, the previous code mapped all scene meshes, mapped each remaining animation group's tracks and flattened all targets into one array to build a Set. This happened on every retirement with instance-owned morph managers. With 8985 channel records reconstructed from the shipped reina-integrated-mobile512-rgba.glb and one surviving track targeting a shared morph, 30 drops materialized 269580 entries in the flattened arrays alone. The failing regression measured 278565 including the final cleanup drop. The fix scans existing collections and tracks only the departing managers and their targets. New scratch cardinality depends on those managers and their targets. The full track scan can still take linear time. In the fixture flatMap output fell to zero. This counts array entries. Smoke timings varied across runs. No speedup or retained heap reduction is inferred.

The test protects managers still bound to a mesh, two managers sharing a target, a target after the first slot, and an unrelated manager. It also checks disposal once the references leave. Animation groups with no tracks remain supported. No unconditional scene-wide disposal.

## Reproduction

    $files = Get-ChildItem cloudflare-pvp/tests/roster-*.test.mjs
    node --test --test-concurrency=1 $files.FullName
    node --test cloudflare-pvp/tests/roster-long-match-resources.test.mjs cloudflare-pvp/tests/roster-identical-texture-cache.test.mjs

239 passed, 0 failed. The targeted tests use the real pilot, renderer disposal and image pool code. The loader, Babylon instances, texture internals and observers are stand-ins. Actor template lease acquisition mirrors the increment in the production attach path. One archetype is deployed twice, one instance leaves and returns, both hide, one returns, then expires after a pending death. Each profile retires 120 instances and stops 120 clips. Template generations created/released are 60/60 on mobile and 30/30 on desktop, with at most one cached at once and zero after each completed death. Repeated mobile loads here follow the existing immediate-release policy. No change to that tradeoff.

The texture fixture takes an 18262-byte embedded JPEG view from the 2274964-byte mobile demon_imp GLB, checks compact backing size and byte equality, shares one internal record between two owners, alternates release order, and verifies zero remaining loaded records after every pair. Thirty iterations. This does not measure decoded textures or actual GPU backing stores.

## Scheduled follow-up

Record matching build, device, map, camera, revision, weather, visible actor IDs and exact action sequence. Include a live morph-enabled actor leaving while another animated rig stays visible, paired summons, partial and full fog loss, reveal, committed death and next-turn idle. At each settled boundary after load queues and animation queues drain, capture template keys/users/warm owner, instance groups, skeletons, morph managers, texture internals and observer counts. Compare baseline and candidate with identical assets and events, checking facial animation, clips, hand attachments and textures after reveal. Keep any allocation profiling separate from timing. No Chrome, GPU, physical device, real loader timing or battle simulation was run here.
