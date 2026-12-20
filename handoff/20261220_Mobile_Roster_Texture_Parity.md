# CT2 mobile roster texture parity

Base: b3e87e70cd65a244b8b85600aad949af0b302806. Pairs the exact mobile preview/DOT handoff with roster texture work. No rules, weather/water, desktop GLBs, or integrated models changed.

- Adds same-model PNG fallback for all 37 standard mobile GLBs, before the legacy fallback. Tests check routing, retired loads, and all texture URLs.
- Converted 125 unique fallback texture sources to shared PNGs, at most 512 pixels per edge. Checked unchanged geometry, skin, animation and material data against the preceding mobile GLBs.
- Preserves 1024-pixel resolution for two shared normal maps used across 30 mobile assets. Offline ASTC transcode passed; decoded UASTC RGB PSNR 45.59 and 44.68 dB, absolute-error p99 5 and 6 out of 255, unchanged alpha. GPU block savings are not total Safari memory.
- The normal maps add about 1.82 MB versus the two encoded source images; they are shared by URL. Fallback assets are fetched only by the fallback path.
- Rollback: revert this release commit. For a roster-only rollback, restore the changed roster JS and standard mobile GLBs from the base and remove this release's 37 standard RGBA files, two new shared asset folders and roster fallback test. The earlier integrated-six release is not part of this rollback.
- iPhone Safari long-match verification is still required; WebGL interruption and iOS process termination are not the same.
