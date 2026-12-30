"""Offline append-only retarget of existing CT2 clips; no geometry or texture edits."""
import json, struct, pathlib, math
P=pathlib.Path('assets/actors/pilot')
def read(p):
 b=p.read_bytes(); n=struct.unpack_from('<I',b,12)[0];j=json.loads(b[20:20+n]);return j,bytearray(b[28+n:])
def write(p,j,b):
 j['buffers'][0]['byteLength']=len(b); a=json.dumps(j,separators=(',',':'),ensure_ascii=False).encode();a+=b' '*(-len(a)%4); b+=bytes(-len(b)%4)
 p.write_bytes(struct.pack('<4sII I4s',b'glTF',2,28+len(a)+len(b),len(a),b'JSON')+a+struct.pack('<I4s',len(b),b'BIN\0')+b)
def mul(a,b):
 x,y,z,w=a;X,Y,Z,W=b
 return (w*X+x*W+y*Z-z*Y,w*Y-x*Z+y*W+z*X,w*Z+x*Y-y*X+z*W,w*W-x*X-y*Y-z*Z)
def inv(a): return (-a[0],-a[1],-a[2],a[3])
def norm(a):
 d=math.sqrt(sum(x*x for x in a));return tuple(x/d for x in a)
def vec(q,v): return mul(mul(q,(*v,0)),inv(q))[:3]
def get(j,b,i):
 a=j['accessors'][i];v=j['bufferViews'][a['bufferView']]; assert a['componentType']==5126 and 'sparse' not in a and 'extensions' not in v
 k={'SCALAR':1,'VEC3':3,'VEC4':4}[a['type']];off=v.get('byteOffset',0)+a.get('byteOffset',0)
 return [struct.unpack_from('<'+'f'*k,b,off+i*v.get('byteStride',4*k)) for i in range(a['count'])]
def append(j,b,values,typ,cache):
 k=len(values[0]);data=b''.join(struct.pack('<'+'f'*k,*v) for v in values)
 key=(typ,data)
 if key in cache:return cache[key]
 b+=bytes(-len(b)%4);i=len(j['bufferViews']);j['bufferViews'].append(dict(buffer=0,byteOffset=len(b),byteLength=len(data)));b+=data
 a=dict(bufferView=i,componentType=5126,count=len(values),type=typ)
 if typ=='SCALAR': a.update(min=[min(v[0] for v in values)],max=[max(v[0] for v in values)])
 out=len(j['accessors']);j['accessors'].append(a);cache[key]=out;return out
def basis(j):
 ns=j['nodes']; parents={c:i for i,n in enumerate(ns) for c in n.get('children',[])}; cache={}
 def q(i):
  if i not in cache:
   r=ns[i].get('rotation',[0,0,0,1]);cache[i]=norm(mul(q(parents[i]),r)) if i in parents else tuple(r)
  return cache[i]
 return q
def mirror_name(name):
 if name.endswith('_l'):return name[:-2]+'_r'
 if name.endswith('_r'):return name[:-2]+'_l'
 return name
def retarget(j,b,donor,clip,new,mirror=False):
 dj,db=read(P/(donor+'.glb'));a=next(x for x in dj['animations'] if x['name']==clip);src=dj['nodes'];dst=j['nodes'];names={n.get('name'):i for i,n in enumerate(dst)}
 joints=set(j['skins'][0]['joints']); dq=basis(dj);tq=basis(j);channels=[];samplers=[];cache={}
 for c in a['channels']:
  s=c['target']['node'];name=src[s].get('name'); ti=names.get(mirror_name(name) if mirror else name);path=c['target']['path']
  if ti not in joints or path not in ('rotation','translation') or (path=='translation' and name!='pelvis'):continue
  sm=a['samplers'][c['sampler']]; interpolation=sm.get('interpolation','LINEAR');assert interpolation in ('LINEAR','STEP')
  times=get(dj,db,sm['input']); vals=get(dj,db,sm['output'])
  if path=='rotation':
   sb=src[s].get('rotation',[0,0,0,1]);tb=dst[ti].get('rotation',[0,0,0,1])
   result=[]
   for v in vals:
    d=mul(inv(sb),v); w=mul(mul(dq(s),d),inv(dq(s)))
    if mirror:w=(w[0],-w[1],-w[2],w[3])
    x=norm(mul(tb,mul(mul(inv(tq(ti)),w),tq(ti))))
    if result and sum(u*z for u,z in zip(result[-1],x))<0:x=tuple(-z for z in x)
    result.append(x)
  else:
   sb=src[s].get('translation',[0,0,0]);tb=dst[ti].get('translation',[0,0,0]);result=[tuple(t+v0-s0 for t,v0,s0 in zip(tb,v,sb)) for v in vals]
  # Uniform decimation of redundant donor samples; retain timing and endpoints.
  # At most 25 samples/channel, enough for ~1 second animation.
  if len(times)>25 and interpolation=='LINEAR':
   keep=sorted(set(round(i*(len(times)-1)/24) for i in range(25)));times=[times[i] for i in keep];result=[result[i] for i in keep]
  ix=append(j,b,times,'SCALAR',cache);ox=append(j,b,result,'VEC4' if path=='rotation' else 'VEC3',cache)
  channels.append(dict(sampler=len(samplers),target=dict(node=ti,path=path)));samplers.append(dict(input=ix,output=ox,interpolation=interpolation))
 assert len(channels)>50,(new,len(channels))
 j['animations'].append(dict(name=new,channels=channels,samplers=samplers))
jobs={
 'sea_merfolk_spearman':[('beast_foxkin','CT2_Fox_JavelinThrow','CT2_Trident_Throw',False)],
 'nereia':[('sea_merfolk_spearman','Melee_2H_Attack_Stab','CT2_Trident_Thrust',True),('beast_foxkin','CT2_Fox_JavelinThrow','CT2_Trident_Throw',True)],
 'seraphina':[('nereia','Ranged_Magic_Spellcasting','CT2_BloodBurst_Cast',False),('nereia','Ranged_Magic_Raise','CT2_BloodRegen_Raise',False)]}
for actor,clips in jobs.items():
 for p in sorted(P.glob(actor+'*.glb')):
  j,b=read(p);before=p.stat().st_size
  for args in clips:
   if not any(a['name']==args[2] for a in j['animations']):retarget(j,b,*args)
  write(p,j,b);print(p.name,p.stat().st_size-before)

