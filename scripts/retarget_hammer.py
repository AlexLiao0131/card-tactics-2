"""Offline CT2 retarget. Source and terms in assets/actors/pilot/nightglass-hammer/README.md."""
import numpy as np,struct,json
from pathlib import Path
def glb(p):
 b=Path(p).read_bytes();n=struct.unpack_from('<I',b,12)[0]
 d=json.loads(b[20:20+n]);blob=b[28+n:]
 def arr(i):
  a=d['accessors'][i];v=d['bufferViews'][a['bufferView']];off=v.get('byteOffset',0)+a.get('byteOffset',0)
  size={'VEC3':3,'VEC4':4,'SCALAR':1}[a['type']]
  assert a['componentType']==5126
  return np.ndarray((a['count'],size),dtype='<f4',buffer=blob,offset=off,strides=(v.get('byteStride',4*size),4)).astype(float)
 return d,arr
def rot(q):
 x,y,z,w=q/np.linalg.norm(q)
 return np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])
def sample(asset,clip,seq,names):
 d,arr=asset
 ns=d['nodes'];parent={j:i for i,o in enumerate(ns) for j in o.get('children',[])}
 ids={o['name']:i for i,o in enumerate(ns)}
 active=set()
 for name in names:
  i=ids[name]
  while i is not None:active.add(i);i=parent.get(i)
 ani=next(a for a in d['animations'] if a['name']==clip)
 tracks={};duration=0
 for c in ani['channels']:
  s=ani['samplers'][c['sampler']];ts=arr(s['input']).ravel();duration=max(duration,ts[-1])
  if c['target']['node'] in active:
   assert s.get('interpolation','LINEAR')=='LINEAR'
   tracks[c['target']['node'],c['target']['path']]=ts,arr(s['output'])
 for t in seq:
  world={}
  def val(i,k,default):
   if (i,k) not in tracks:return np.array(ns[i].get(k,default))
   ts,vs=tracks[i,k];x=t*duration
   j=np.searchsorted(ts,x)
   if not j:return vs[0]
   if j==len(ts):return vs[-1]
   a,b=vs[j-1],vs[j];f=(x-ts[j-1])/(ts[j]-ts[j-1])
   if k=='rotation':
    if a@b<0:b=-b
    angle=np.arccos(np.clip(a@b,-1,1))
    if angle>1e-5:return (a*np.sin((1-f)*angle)+b*np.sin(f*angle))/np.sin(angle)
   return (1-f)*a+f*b
  def fk(i):
   if i not in world:
    m=np.eye(4);m[:3,3]=val(i,'translation',[0]*3);m[:3,:3]=rot(val(i,'rotation',[0,0,0,1]))*val(i,'scale',[1]*3)
    world[i]=fk(parent[i])@m if i in parent else m
   return world[i]
  yield {name:fk(ids[name]) for name in names}

clip='Imperial_Hammer_TwoHandHorizontal'
unit=lambda v:v/np.linalg.norm(v)
pos=lambda m:m[:3,3]
def R(m):
 return m[:3,:3]/np.linalg.norm(m[:3,:3],axis=0)
def frame(x,y):
 z=unit(np.cross(x,y))
 return np.column_stack([unit(x),np.cross(z,unit(x)),z])
def align(a,b):
 a,b=unit(a),unit(b)
 x,y,z=np.cross(a,b)
 k=np.array([[0,-z,y],[z,0,-x],[-y,x,0]])
 return np.eye(3)+k+k@k/(1+a@b)
def quat(r):
 # Davenport symmetric eigenproblem, xyzw
 k=np.eye(4)*np.trace(r)
 k[:3,:3]=r+r.T-k[:3,:3]
 k[3,:3]=k[:3,3]=[r[2,1]-r[1,2],r[0,2]-r[2,0],r[1,0]-r[0,1]]
 q=np.linalg.eigh(k)[1][:,-1]
 assert np.allclose(rot(q),r,atol=1e-5)
 return q

names=[b+s for b in ['clavicle','upperarm','lowerarm','hand','middle_01','pinky_01'] for s in ['_l','_r']]+['war_maul']
grips={'l':np.array([.03,.09,0]),'r':np.array([-.03,.09,0])}
def bake(asset,src):
 keys={k:[] for k in names if k.startswith(('upperarm','lowerarm','hand'))}
 # Source contact, scaled by upper arm length. Keep the native horizontal swing.
 s=next(sample(src,'Anvil Break',[138/240],['hand_l','hand_r','upperarm_l','lowerarm_l']))
 distance=lambda a,b:np.linalg.norm(pos(a)-pos(b))
 ratio=distance(s['hand_l'],s['hand_r'])/distance(s['upperarm_l'],s['lowerarm_l'])
 contact=next(sample(asset,clip,[.57],names))
 support=R(contact["war_maul"]).T@R(contact["hand_l"])
 for m in sample(asset,clip,np.linspace(0,1,145),names):
  span=ratio*distance(m['upperarm_l'],m['lowerarm_l'])
  axis=R(m['war_maul'])[:,1]
  socket=grips['r']+(.55-span)*R(m['hand_r']).T@axis
  right=pos(m['hand_r'])
  orientation=R(m["war_maul"])@support
  left=right+R(m['hand_r'])@grips['r']-span*axis-orientation@grips['l']
  targets={'l':(left,orientation),'r':(right,R(m['hand_r']))}
  # Move both grips together to stay within reach.
  shift=np.zeros(3)
  for _ in range(12):
   for i,(p,h) in targets.items():
    v=p+shift-pos(m['upperarm_'+i])
    shift-=unit(v)*max(0,np.linalg.norm(v)-.48)
  for i,(p,h) in targets.items():
   a,b,c,d=['clavicle_'+i,'upperarm_'+i,'lowerarm_'+i,'hand_'+i]
   u=pos(m[c])-pos(m[b]);v=pos(m[d])-pos(m[c])
   dest=p+shift-pos(m[b]);length=np.linalg.norm(dest)
   along=(u@u-v@v+length**2)/(2*length)
   pole=np.array([.65 if i=='l' else -.65,-1,-.3])
   side=unit(pole-unit(dest)@pole*unit(dest))
   elbow=unit(dest)*along+side*np.sqrt(u@u-along**2)
   upper=align(u,elbow)@R(m[b]);lower=align(v,dest-elbow)@R(m[c])
   for k,r in [(b,R(m[a]).T@upper),(c,upper.T@lower),(d,lower.T@h)]:
    q=quat(r)
    if keys[k] and q@keys[k][-1]<0:q=-q
    keys[k].append(q)
 return keys,socket

def export(p,keys,socket):
 d,arr=glb(p)
 a=next(a for a in d['animations'] if a['name']==clip)
 duration=max(arr(s['input'])[-1,0] for s in a['samplers'])
 raw=p.read_bytes()
 data=bytearray(raw[28+struct.unpack_from('<I',raw,12)[0]:])
 def add(x,kind,**extra):
  block=np.array(x,dtype='<f4').tobytes()
  d['bufferViews'].append(dict(buffer=0,byteOffset=len(data),byteLength=len(block)))
  data.extend(block)
  d['accessors'].append(dict(bufferView=len(d['bufferViews'])-1,componentType=5126,count=len(x),type=kind,**extra))
  return len(d['accessors'])-1
 ts=add(np.linspace(0,duration,len(next(iter(keys.values())))),'SCALAR',min=[0],max=[float(duration)])
 seen=set()
 for c in a['channels']:
  k=d['nodes'][c['target']['node']]['name']
  if k in keys and c['target']['path']=='rotation':
   seen.add(k)
   c['sampler']=len(a['samplers'])
   a['samplers'].append(dict(input=ts,output=add(keys[k],'VEC4')))
 assert seen==set(keys)
 # Scope the new grip to this clip, keeping the bind pose and other clips intact.
 node=next(i for i,o in enumerate(d['nodes']) if o['name']=='war_maul')
 assert not any(c['target']['node']==node for c in a['channels'])
 a['channels'].append(dict(sampler=len(a['samplers']),target=dict(node=node,path='translation')))
 a['samplers'].append(dict(input=ts,output=add(np.tile(socket,(145,1)),'VEC3')))
 d['buffers'][0]['byteLength']=len(data)
 meta=json.dumps(d,separators=(',',':')).encode()
 meta+=b' '*(-len(meta)%4)
 return struct.pack('<4s4I',b'glTF',2,28+len(meta)+len(data),len(meta),0x4e4f534a)+meta+struct.pack('<I4s',len(data),b'BIN\0')+data

def measure(asset):
 rows=[]
 for m in sample(asset,clip,np.linspace(0,1,301),names):
  g=m['war_maul']
  inv=np.linalg.inv(g)
  points=[(inv@m['hand_'+i]@[*grips[i],1])[:3] for i in 'lr']
  rows.append([*[np.hypot(x[0],x[2])*1000 for x in points],points[0][1],points[1][1],(inv@m['pinky_01_l'])[1,3],*(g@[0,.58,0,1])[:3]])
 data=np.array(rows)
 print('max radial mm, min pinky Y, peak phase',data[:,:2].max(0).round(3),round(min(data[:,4]),4),data[:,-1].argmax()/300)
 print(data[[0,90,171,240,300]].round(4))
 return data

if __name__=='__main__':
 import tempfile,subprocess,sys
 base='8af39d089d1dd45daf215c278796586588d0fe3d'
 src=glb(sys.argv[1])
 outputs={}
 with tempfile.TemporaryDirectory(dir='.') as tmp:
  for p in sorted(Path('assets/actors/pilot').glob('imperial_hammer*.glb')):
   f=Path(tmp)/p.name
   f.write_bytes(subprocess.check_output(['git','show',base+':'+p.as_posix()]))
   asset=glb(f)
   print(p.name)
   old=measure(asset)
   keys,socket=bake(asset,src)
   f.write_bytes(export(f,keys,socket))
   candidate=glb(f)
   for k in ['nodes','meshes','skins','textures','materials','images']:
    assert asset[0].get(k)==candidate[0].get(k)
   other=lambda d:[a for a in d['animations'] if a['name']!=clip]
   assert other(asset[0])==other(candidate[0])
   data=measure(candidate)
   assert data[:,:2].max()<1 and data[:,4].min()>-.625
   assert data[:,-1].argmax()==old[:,-1].argmax()==171
   assert np.count_nonzero((data[:-1,-1]<1.25)&(data[1:,-1]>=1.25))==1
   outputs[p]=f.read_bytes()
 assert len(outputs)==4
 for p,b in outputs.items():
  if '--write' in sys.argv:p.write_bytes(b)
  assert p.read_bytes()==b

