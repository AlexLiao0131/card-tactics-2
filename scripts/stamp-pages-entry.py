#!/usr/bin/env python3
# Stamp the archived GitHub Pages entry, never the checked-in or local game.
import argparse
import re
from pathlib import Path

ENTRY = re.compile(rb'(<script type="module" src="\./js/main\.js)(?:\?release=[0-9a-f]{40})?("></script>)')

def stamp(entry, release):
    if not re.fullmatch(r"[0-9a-f]{40}", release):
        raise ValueError("Expected the full lowercase Git commit SHA")
    patched, count = ENTRY.subn(lambda m: m[1] + b"?release=" + release.encode("ascii") + m[2], entry)
    if count != 1:
        raise ValueError("Expected exactly one root game entry script")
    return patched

PUBLIC_ENTRIES = ("index.html", "index.zh.playtest.html", "index.en.playtest.html", "index.ja.playtest.html")

def stamp_public_entries(site, release):
    # Validate all entry contents first, so a missing or stale template cannot
    # quietly publish one updated entry next to an incompatible localized shell.
    entries = [(site / name, stamp((site / name).read_bytes(), release))
               for name in PUBLIC_ENTRIES]
    for path, content in entries:
        path.write_bytes(content)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--site", required=True, type=Path)
    parser.add_argument("--release", required=True)
    args = parser.parse_args()
    stamp_public_entries(args.site, args.release)
