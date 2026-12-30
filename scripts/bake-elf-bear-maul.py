"""Author a planted three-leg maul on the existing Quaternius bear rig (offline)."""
import copy, hashlib, json, math, struct
from pathlib import Path
import numpy as np
ROOT=Path(__file__).resolve().parent.parent
PILOT=ROOT/'assets'/'actors'/'pilot'
CLIP='CT2_Bear_Maul'
def sha(b):return hashlib.sha256(b).hexdigest()
def unit(x):return np.asarray(x)/np.linalg.norm(x)
def mul(a,b):
 x,y,z,w=a;X,Y,Z,W=b
 return np.array([w*X+x*W+y*Z-z*Y,w*Y+y*W+z*X-x*Z,w*Z+z*W+x*Y-y*X,w*W-x*X-y*Y-z*Z])
def inv(q):return q*np.array([-1,-1,-1,1])
def rot(q,v):return mul(mul(q,[*v,0]),inv(q))[:3]
def axis(v,angle):return np.r_[unit(v)*math.sin(angle/2),math.cos(angle/2)]
def align(a,b):
 a,b=unit(a),unit(b);d=float(np.dot(a,b))
 if d<-.99999:return axis(np.cross(a,[1,0,0] if abs(a[0])<.9 else [0,1,0]),math.pi)
 return unit(np.r_[np.cross(a,b),1+d])
def read(p):
 b=p.read_bytes();n=struct.unpack_from('<I',b,12)[0];j=json.loads(b[20:20+n]);return b,j,bytearray(b[28+n:])
def emit(p,j,d):
 j['buffers'][0]['byteLength']=len(d);js=json.dumps(j,ensure_ascii=False,separators=(',',':')).encode();js+=b' '*((-len(js))%4);d+=b'\0'*((-len(d))%4)
 b=struct.pack('<5I',0x46546c67,2,len(js)+len(d)+28,len(js),0x4e4f534a)+js+struct.pack('<2I',len(d),0x004e4942)+d;p.write_bytes(b);return b
def smooth(x):return x*x*(3-2*x)
def sample(keys,t):
 for (ta,a),(tb,b) in zip(keys,keys[1:]):
  if t<=tb+1e-9:
   u=smooth(np.clip((t-ta)/(tb-ta),0,1));return np.asarray(a)*(1-u)+np.asarray(b)*u
 return np.asarray(keys[-1][1])
def install(path):
 old,j,d=read(path);before=copy.deepcopy(j);prefix=bytes(d);ns=j['nodes'];names={n['name']:i for i,n in enumerate(ns)};parents={c:i for i,n in enumerate(ns) for c in n.get('children',[])}
 assert len(j['skins'][0]['joints'])==29 and not any(a['name']==CLIP for a in j['animations'])
 def acc(i):
  a=j['accessors'][i];v=j['bufferViews'][a['bufferView']];w={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}[a['type']];dtype=np.dtype({5121:'u1',5123:'<u2',5125:'<u4',5126:'<f4'}[a['componentType']]);width=dtype.itemsize*w
  ar=np.ndarray((a['count'],w),dtype=dtype,buffer=bytes(d),offset=v.get('byteOffset',0)+a.get('byteOffset',0),strides=(v.get('byteStride',width),dtype.itemsize)).astype(float)
  if a.get('normalized'): ar/=np.iinfo(dtype).max
  return ar
 idle=next(a for a in j['animations'] if a['name']=='Idle')
 base={(c['target']['node'],c['target']['path']):acc(idle['samplers'][c['sampler']]['output'])[0] for c in idle['channels']}
 pose=copy.deepcopy(base)
 def world(i):
  if i is None:return np.zeros(3),np.array([0,0,0,1]),np.ones(3)
  p,q,s=world(parents.get(i));n=ns[i];g=lambda k,v:np.asarray(pose.get((i,k),n.get(k,v)))
  return p+rot(q,s*g('translation',[0,0,0])),unit(mul(q,g('rotation',[0,0,0,1]))),s*g('scale',[1,1,1])
 def wrot(i,q):
  parent=world(parents.get(i))[1];pose[i,'rotation']=unit(mul(inv(parent),q))
 def rotate_world(i,q):wrot(i,mul(q,world(i)[1]))
 def aim(i,child,target):rotate_world(i,align(world(child)[0]-world(i)[0],target-world(i)[0]))
 u,l,w,paw=map(names.get,['Front_Upper_R','Front_Lower_R','Front_Pastern_R','Front_Paw_R'])
 planted=[names[k] for k in ('Front_Paw_L','Hind_Paw_L','Hind_Paw_R')]
 rest={i:world(i)[0] for i in [u,l,w,paw,*planted]};wq=world(w)[1]
 A=np.linalg.norm(rest[l]-rest[u]);B=np.linalg.norm(rest[w]-rest[l]);assert .62<A+B<.65
 # Three legs remain planted while the free paw reaches forward then sweeps inward.
 # Contact t=.55 is the maximum forward reach; the existing gameplay contact midpoint maps here.
 keys=[(0,rest[w]),(.14,[-.27,.35,.43]),(.34,[-.43,.74,.66]),(.55,[-.10,.67,1.10]),(.72,[.18,.48,.82]),(.88,[-.23,.29,.52]),(1,rest[w])]
 tilt=[(0,[0,0]),(.14,[-12,0]),(.34,[-45,-25]),(.55,[-70,2]),(.72,[-50,28]),(.88,[-10,5]),(1,[0,0])]
 bend_rest=rest[l]-rest[u];rest_axis=unit(rest[w]-rest[u]);bend_rest=unit(bend_rest-rest_axis*np.dot(bend_rest,rest_axis))
 duration=1.25;count=50;phases=np.linspace(0,1,count+1)
 tracked=set(base)|{(i,'rotation') for i in [u,l,w,names['Neck2'],names['Head']]}
 frames={k:[] for k in tracked};metrics=[];contact_tip=None
 # Vertex subset of skinned paw, proving the actual weighted mesh extends with the joint.
 skin=j['skins'][0];ibm=acc(skin['inverseBindMatrices']);tipsets=[]
 for node in ns:
  if node.get('skin')!=0:continue
  for prim in j['meshes'][node['mesh']]['primitives']:
   at=prim['attributes'];verts=acc(at['POSITION']);joint=acc(at['JOINTS_0']).astype(int);wt=acc(at['WEIGHTS_0'])
   mask=np.sum(wt*np.isin(joint,[skin['joints'].index(paw),skin['joints'].index(w)]),axis=1)>.7
   if np.any(mask):tipsets.append((verts[mask],joint[mask],wt[mask]))
 assert tipsets,'actual forepaw vertex subset missing'
 def mat(i):
  p,q,s=world(i);m=np.eye(4);m[:3,:3]=np.column_stack([rot(q,np.eye(3)[k])*s[k] for k in range(3)]);m[:3,3]=p;return m
 def paw_mesh():
  ms=np.array([mat(k)@ibm[i].reshape(4,4).T for i,k in enumerate(skin['joints'])]);out=[]
  for v,idx,wt in tipsets:
   hv=np.c_[v,np.ones(len(v))];out.extend(np.sum(np.einsum('nvij,nj->nvi',ms[idx],hv)*wt[:,:,None],axis=1)[:,:3])
  return np.asarray(out)
 for phase in phases:
  pose=copy.deepcopy(base);target=sample(keys,phase)
  if 0<phase<1:
   shoulder=world(u)[0];direction=unit(target-shoulder);dist=np.linalg.norm(target-shoulder)
   assert abs(A-B)+.01<dist<A+B-.01,(phase,dist,A+B)
   # Stable elbow pole transitions from actual rest bend to outward support.
   pole=unit(bend_rest+np.array([-.45,0,-.15])*math.sin(math.pi*phase))
   pole=unit(pole-direction*np.dot(pole,direction));proj=(A*A-B*B+dist*dist)/(2*dist)
   elbow=shoulder+direction*proj+pole*math.sqrt(max(0,A*A-proj*proj))
   aim(u,l,elbow);aim(l,w,target)
   rx,ry=sample(tilt,phase)
   wrot(w,mul(mul(axis([0,1,0],math.radians(ry)),axis([1,0,0],math.radians(rx))),wq))
   rotate_world(names['Neck2'],axis([0,1,0],math.radians(8)*math.sin(math.pi*phase)))
   rotate_world(names['Head'],axis([1,0,0],math.radians(9)*math.sin(math.pi*phase)))
  for k in tracked:
   i,kind=k;fallback={'rotation':[0,0,0,1],'translation':[0,0,0],'scale':[1,1,1]}[kind]
   v=np.asarray(pose.get(k,ns[i].get(kind,fallback)));frames[k].append(v)
  wp=world(paw)[0];mesh=paw_mesh();metrics.append(dict(phase=float(phase),paw=wp.tolist(),tip=mesh[np.argmax(mesh[:,2])].tolist(),groundY=float(mesh[:,1].min()),supportDrift=max(float(np.linalg.norm(world(i)[0]-rest[i])) for i in planted),wristError=float(np.linalg.norm(world(w)[0]-target))))
 assert max(m['supportDrift'] for m in metrics)<1e-6
 assert max(m['wristError'] for m in metrics)<1e-5
 assert max(m['paw'][2] for m in metrics)>.99
 assert metrics[-1]['paw']==metrics[0]['paw'] and abs(metrics[-1]['groundY']-metrics[0]['groundY'])<1e-7
 assert min(m['groundY'] for m in metrics)>=metrics[0]['groundY']-.025
 def add(ar,kind):
  a=np.asarray(ar,dtype='<f4');d.extend(b'\0'*((-len(d))%4));i=len(j['bufferViews']);raw=a.tobytes();j['bufferViews'].append({'buffer':0,'byteOffset':len(d),'byteLength':len(raw)});d.extend(raw)
  ac={'bufferView':i,'componentType':5126,'count':len(a),'type':kind}
  if kind=='SCALAR':ac.update(min=[float(a.min())],max=[float(a.max())])
  j['accessors'].append(ac);return len(j['accessors'])-1
 full=add(phases*duration,'SCALAR');constant=add([0,duration],'SCALAR')
 clip={'name':CLIP,'channels':[],'samplers':[]}
 for (idx,kind),seq in sorted(frames.items()):
  arr=np.asarray(seq,dtype=float)
  if kind=='rotation':
   arr=np.array([unit(q) for q in arr])
   for i in range(1,len(arr)):
    if np.dot(arr[i],arr[i-1])<0:arr[i]*=-1
  is_const=np.max(abs(arr-arr[0]))<1e-7
  ai=add(arr[[0,-1]] if is_const else arr,'VEC4' if kind=='rotation' else 'VEC3')
  si=len(clip['samplers']);clip['samplers'].append({'input':constant if is_const else full,'output':ai,'interpolation':'LINEAR'})
  clip['channels'].append({'sampler':si,'target':{'node':idx,'path':kind}})
 j['animations'].append(clip)
 for key in ('nodes','meshes','skins','materials','textures','images','scenes'):assert j.get(key)==before.get(key),key
 assert bytes(d[:len(prefix)])==prefix
 result=emit(path,j,d)
 contact=max(metrics,key=lambda m:m['tip'][2]);return dict(file=path.name,oldBytes=len(old),newBytes=len(result),delta=len(result)-len(old),oldSHA256=sha(old),newSHA256=sha(result),joints=29,channels=len(clip['channels']),duration=duration,frames=count+1,rest=metrics[0],contact=contact,maxSupportDrift=max(m['supportDrift'] for m in metrics),maxWristError=max(m['wristError'] for m in metrics),minimumPawY=min(m['groundY'] for m in metrics),samples=metrics)
if __name__=='__main__':
 rows=[install(p) for p in sorted(PILOT.glob('elf_shapeshifter_bear*.glb'))]
 (ROOT/'handoff'/'elf_bear_maul_asset_report.json').write_text(json.dumps(rows,indent=2))
 print(json.dumps([{k:v for k,v in r.items() if k!='samples'} for r in rows],indent=2))
