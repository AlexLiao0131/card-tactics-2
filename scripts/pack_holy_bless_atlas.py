"""Offline rebuild of the one holy source atlas, retaining exact decoded RGB cells."""
from pathlib import Path
from PIL import Image
import hashlib,json
root=Path(__file__).resolve().parents[1]
src=root/'assets/vfx/source'
receipt={}
for quality,cell in [('high',256),('performance',128)]:
    inputs=[(src/f'holy-{quality}.webp',38),(src/f'bless-{quality}.webp',26)]
    sheet=Image.new('RGB',(8*cell,8*cell))
    frames=[]
    for path,count in inputs:
        image=Image.open(path).convert('RGB')
        cols=image.width//cell
        for i in range(count):
            x,y=(i%cols)*cell,(i//cols)*cell
            frame=image.crop((x,y,x+cell,y+cell))
            j=len(frames)
            sheet.paste(frame,((j%8)*cell,(j//8)*cell))
            frames.append(hashlib.sha256(frame.tobytes()).hexdigest())
    dest=src/f'holy-bless-v1-{quality}.webp'
    sheet.save(dest,lossless=True,method=6)
    decoded=Image.open(dest).convert('RGB')
    assert decoded.size==sheet.size
    for j,sha in enumerate(frames):
        x,y=j%8*cell,j//8*cell
        assert hashlib.sha256(decoded.crop((x,y,x+cell,y+cell)).tobytes()).hexdigest()==sha
    receipt[quality]={'size':sheet.size,'bytes':dest.stat().st_size,'sha256':hashlib.sha256(dest.read_bytes()).hexdigest(),'frames':frames,'oldBytes':[p.stat().st_size for p,_ in inputs]}
(root/'scripts/holy-bless-pack-receipt.json').write_text(json.dumps(receipt,indent=2)+'\n',encoding='utf-8')
print({k:{x:y for x,y in v.items() if x!='frames'} for k,v in receipt.items()})
