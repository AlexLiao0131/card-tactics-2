"""Build a stable catalog of shipped audio files. No network or transcoding."""
import argparse, json, re
from pathlib import Path
PATTERN = re.compile(r'^([a-z][a-z0-9_]*?)_([0-9]{2,})\.(mp3|ogg|wav|m4a)$')
def build(site: Path):
    root=site/'assets'/'audio'; root.mkdir(parents=True,exist_ok=True)
    categories={}
    for p in sorted(root.rglob('*')):
        if not p.is_file(): continue
        match=PATTERN.fullmatch(p.name)
        if match:
            categories.setdefault(match.group(1),[]).append(p.relative_to(root).as_posix())
    (root/'catalog.json').write_text(json.dumps({'version':1,'categories':categories},ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--site',type=Path,required=True);build(p.parse_args().site)
