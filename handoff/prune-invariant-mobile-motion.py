"""Exact cross-clip bind track elimination, mobile integrated GLBs only.
Never touches skin, node, primitive, morph or binary data. No runtime script.
"""
import pathlib,json,struct,collections,re,hashlib,subprocess
P=pathlib.Path('assets/actors/pilot')
IDS=('livia','reina','ophi','kahn','colin','leon')
# Explicitly retain all runtime-edited water joints, external sockets, weapon/
# hair/cape/cloth, and root/container transforms. Colin integrated support has
# unique external overrides; its existing compacted channels remain intact.
PROTECT=re.compile(r'(^|[-_ ])(root|armature|head|spine_03|upperarm_[lr]|thigh_[lr])($|[-_ ])|bow|sword|weapon|quiver|sheath|cape|lining|braid|hair|pony|hand|palm|hilt|grip|socket|anchor|staff|arrow|blade|knife|dagger|hammer|shield|buckler|cloth|chainmail|pendant|brooch|calibration|eye|brow|hood|foot|ball_[lr]',re.I)
DEFAULTS={'translation':(0,0,0),'rotation':(0,0,0,1),'scale':(1,1,1)}
def parse(b):
 n=struct.unpack_from('<I',b,12)[0];assert b[:4]==b'glTF' and b[16:20]==b'JSON' and b[24+n:28+n]==b'BIN\0'
 return json.loads(b[20:20+n]),b[28+n:]
def pack(j,b):
 t=json.dumps(j,separators=(',',':'),ensure_ascii=False).encode();t+=b' '*(-len(t)%4)
 return struct.pack('<4sIII4s',b'glTF',2,28+len(t)+len(b),len(t),b'JSON')+t+struct.pack('<I4s',len(b),b'BIN\0')+b
def values(j,b,i):
 a=j['accessors'][i];v=j['bufferViews'][a['bufferView']]
 assert a['componentType']==5126 and not a.get('sparse') and not v.get('extensions')
 k={'SCALAR':1,'VEC3':3,'VEC4':4}[a['type']];off=v.get('byteOffset',0)+a.get('byteOffset',0);fmt='<'+('f'*k)
 return tuple(struct.unpack_from(fmt,b,off+x*v.get('byteStride',4*k)) for x in range(a['count']))
def times(j,b,a):
 v=[z[0] for c in a['channels'] for z in values(j,b,a['samplers'][c['sampler']]['input'])]
 return min(v),max(v)
def identity(node):
 return re.sub(r'^ct2-[a-z]+-\d+-','',node.get('name',''),flags=re.I)
def run(path):
 old=subprocess.check_output(['git','-c','safe.directory=D:/ct2-mobile-static-motion-46d648c','show','46d648c7f995625086396268e1499ba0b2b1cff5:'+path.as_posix()]);j,b=parse(old);groups=collections.defaultdict(list);memo={};before=sum(len(a['channels']) for a in j['animations'])
 # Do not use approximate or quaternion sign matching. Every stored sample
 # must be exactly the node's authored local bind tuple; all clip values must
 # agree. STEP/LINEAR then cannot change this property at any time.
 for a in j['animations']:
  for c in a['channels']:
   t=c['target'];i=t.get('node');kind=t.get('path');sm=a['samplers'][c['sampler']]
   groups[i,kind].append(sm)
 removable=set()
 if not path.name.startswith('colin-'):
  for (i,kind),ss in groups.items():
   if i is None or kind not in DEFAULTS:continue
   node=j['nodes'][i]
   if 'matrix' in node or PROTECT.search(identity(node)):continue
   # Keep rotation on nodes without an explicit rotation property: the
   # loader otherwise changes representation from Quaternion to Euler.
   if kind=='rotation' and 'rotation' not in node:continue
   # Retain all actual skeletal rotation channels; external skin consumers
   # can address them independent of name. Exact bind translations/scales
   # remain read-only for normal rigs; skeleton/skin data itself untouched.
   if kind=='rotation' and any(i in skin['joints'] for skin in j['skins']):continue
   bind=tuple(node.get(kind,DEFAULTS[kind]))
   if any(s.get('interpolation','LINEAR') not in ('STEP','LINEAR') for s in ss):continue
   valid=True
   for s in ss:
    idx=s['output']
    if idx not in memo:memo[idx]=values(j,b,idx)
    if not all(key==bind for key in memo[idx]):valid=False;break
   if valid:removable.add((i,kind))
 removed=[];durations={}
 for a in j['animations']:
  original=a['channels'];original_samplers=a['samplers'];start,end=times(j,b,a)
  kept=[];dropped=[]
  for c in original:
   key=(c['target'].get('node'),c['target'].get('path'))
   if key in removable:dropped.append(c)
   else:kept.append(c)
  if not kept:
   kept.append(dropped.pop(0))
  # Preserve timing range exactly even when only a constant channel defines
  # the earliest/latest input. Preserve one original such channel.
  def bounds(ch):
   v=values(j,b,original_samplers[ch['sampler']]['input']);return v[0][0],v[-1][0]
  for target,is_min in [(start,True),(end,False)]:
   v=[bounds(c)[0 if is_min else 1] for c in kept]
   if (min(v) if is_min else max(v))!=target:
    pick=next(c for c in dropped if bounds(c)[0 if is_min else 1]==target)
    dropped.remove(pick);kept.append(pick)
  drop_ids={id(c) for c in dropped};kept=[c for c in original if id(c) not in drop_ids]
  used=sorted({c['sampler'] for c in kept});remap={i:k for k,i in enumerate(used)}
  a['channels']=[{**c,'sampler':remap[c['sampler']]} for c in kept];a['samplers']=[original_samplers[i] for i in used]
  assert times(j,b,a)==(start,end)
  durations[a['name']]=[start,end]
  removed.append({'clip':a['name'],'channelsBefore':len(original),'channelsAfter':len(kept),'samplersBefore':len(original_samplers),'samplersAfter':len(a['samplers']),'removed':len(dropped),'prunedTracks':[[c['target']['node'],c['target']['path'],original_samplers[c['sampler']]['input'],original_samplers[c['sampler']]['output'],original_samplers[c['sampler']].get('interpolation','LINEAR')] for c in dropped]})
 after=sum(len(a['channels']) for a in j['animations'])
 path.write_bytes(pack(j,b) if before!=after else old)
 new=path.read_bytes();nj,nb=parse(new);oj,ob=parse(old)
 assert nb==ob and all(nj.get(k)==oj.get(k) for k in set(nj)|set(oj) if k!='animations')
 return {'file':path.name,'beforeBytes':len(old),'afterBytes':len(new),'channelsBefore':before,'channelsAfter':after,
         'gitBlobBefore':hashlib.sha1(b'blob '+str(len(old)).encode()+b'\0'+old).hexdigest(),'gitBlobAfter':hashlib.sha1(b'blob '+str(len(new)).encode()+b'\0'+new).hexdigest(),'sha256Before':hashlib.sha256(old).hexdigest(),'sha256After':hashlib.sha256(new).hexdigest(),'clipDetails':removed,'durations':durations,'binarySHA256':hashlib.sha256(nb).hexdigest(),'allNonAnimationJsonAndBinaryIdentical':True}
rows=[]
for actor in IDS:
 for suffix in ('mobile512-rgba','mobile512'):
  p=P/(actor+'-integrated-'+suffix+'.glb')
  row=run(p);rows.append(row);print(row['file'],row['channelsBefore'],row['channelsAfter'],row['beforeBytes']-row['afterBytes'],flush=True)
pathlib.Path('handoff/mobile-static-motion-assets.json').write_text(json.dumps(rows,separators=(',',':')))
